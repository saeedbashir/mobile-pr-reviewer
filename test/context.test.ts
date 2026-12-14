import { describe, expect, it } from "vitest";
import { blockEnd, declares, gatherContext, gitSource, ownerOf, parseGrep, renderExcerpts, symbolsOf, type CodeSource, type Hit } from "../src/context.js";
import type { ModelFinding } from "../src/schema.js";

/** A repository in memory, searched the way git grep -w -F would. */
function fakeSource(files: Record<string, string>): CodeSource {
  return {
    async grep(word) {
      const hits: Hit[] = [];
      const re = new RegExp(`(^|[^A-Za-z0-9_])${word}([^A-Za-z0-9_]|$)`);
      for (const [path, text] of Object.entries(files)) text.split("\n").forEach((l, i) => re.test(l) && hits.push({ path, line: i + 1, text: l }));
      return hits;
    },
    async read(path) {
      return files[path] ?? null;
    },
  };
}

const finding = (over: Partial<ModelFinding>): ModelFinding => ({
  rule_id: "ERR-SWALLOWED",
  rule_detail: null,
  severity: "medium",
  file: "app/Resend.tsx",
  line_start: 1,
  line_end: 1,
  detected_pattern: "x",
  evidence: "",
  explanation: "",
  suggested_fix: "",
  ...over,
});

describe("declarations", () => {
  it("recognises Swift and TypeScript declarations, not calls", () => {
    expect(declares("a.swift", "    func sendMessage(_ m: String) async throws {", "sendMessage")).toBe(true);
    expect(declares("a.swift", "final class AppViewModel: ObservableObject {", "AppViewModel")).toBe(true);
    expect(declares("a.swift", "        try? await sendMessage(m)", "sendMessage")).toBe(false);
    expect(declares("a.ts", "export async function sendCommand(cmd: Command) {", "sendCommand")).toBe(true);
    expect(declares("a.ts", "export const sendCommand = async (cmd: Command) => {", "sendCommand")).toBe(true);
    expect(declares("a.ts", "  async sendCommand(cmd: Command): Promise<void> {", "sendCommand")).toBe(true);
    expect(declares("a.ts", "  sendCommand: (cmd) => bus.send(cmd),", "sendCommand")).toBe(true);
    expect(declares("a.ts", "    void sendCommand(cmd).catch(() => {});", "sendCommand")).toBe(false);
  });
});

describe("blocks and owners", () => {
  const swift = ["final class Model {", "  var x = 1", "  func a() {", '    let s = "}"', "  }", "}", "struct Other {}"];
  it("counts braces, ignoring braces in strings", () => {
    expect(blockEnd(swift, 0, 50)).toBe(5);
    expect(blockEnd(swift, 2, 50)).toBe(4);
  });
  it("takes a few lines when no brace opens", () => {
    expect(blockEnd(["let a = 1", "let b = 2", "let c = 3", "x", "y", "z", "w", "v", "u", "t"], 0, 50)).toBe(7);
  });
  it("finds the enclosing Swift type and TypeScript component", () => {
    expect(ownerOf("m.swift", swift.join("\n"), 4)).toBe("Model");
    expect(ownerOf("m.swift", swift.join("\n"), 7)).toBe("Other");
    const tsx = ["import x from 'y';", "export function UndeliveredMessage({ id }: Props) {", "  const onResend = () => {", "    void resend(id).catch(() => {});", "  };", "}"].join("\n");
    expect(ownerOf("a.tsx", tsx, 4)).toBe("UndeliveredMessage");
  });
});

describe("symbols", () => {
  it("takes calls from the flagged lines, skips plumbing and names the file declares", () => {
    const content = ["function local() {}", "  void resendMessage(id).catch(() => {});", "  local();", "  console.log(x);"].join("\n");
    expect(symbolsOf(finding({ file: "a.tsx", line_start: 2, line_end: 4 }), content)).toEqual(["resendMessage"]);
  });
  it("adds Swift type names", () => {
    const content = "    try? store.save(MessageDraft(text: text))";
    expect(symbolsOf(finding({ file: "a.swift", line_start: 1, line_end: 1 }), content)).toEqual(["save", "MessageDraft"]);
  });
});

describe("gatherContext", () => {
  const files = {
    "app/Resend.tsx": ["export function Undelivered({ id }) {", "  const onPress = () => {", "    void resendMessage(id).catch(() => {});", "  };", "}"].join("\n"),
    "app/lib/bus.ts": [
      "import { record } from './store';",
      "export async function resendMessage(id: string) {",
      "  try {",
      "    await send(id);",
      "  } catch (e) {",
      "    record(id, 'failed');",
      "    throw e;",
      "  }",
      "}",
    ].join("\n"),
    "app/screens/Chat.tsx": ["import { Undelivered } from '../Resend';", "export function Chat() {", "  return <Undelivered id={m.id} />;", "}"].join("\n"),
    "app/lib/__tests__/bus.test.ts": "export async function resendMessage() {}",
  };
  const f = finding({ line_start: 3, line_end: 3, evidence: "void resendMessage(id).catch(() => {});" });

  it("finds the definition of the call and a place that uses the component, never test code", async () => {
    const ex = await gatherContext(f, files["app/Resend.tsx"], fakeSource(files));
    expect(ex.map((e) => [e.path, e.from, e.to, e.why])).toEqual([
      ["app/lib/bus.ts", 2, 9, "definition of resendMessage"],
      ["app/screens/Chat.tsx", 1, 4, "a place that uses Undelivered, the type or component the finding is in"],
    ]);
    expect(ex[0]!.text).toContain("record(id, 'failed');");
  });

  it("keeps within the character limit", async () => {
    const ex = await gatherContext(f, files["app/Resend.tsx"], fakeSource(files), {
      maxSymbols: 6, maxDefinitionsPerSymbol: 2, maxUsages: 3, maxLinesPerExcerpt: 50, maxChars: 200,
    });
    expect(ex).toHaveLength(1);
    expect(ex.reduce((n, e) => n + e.text.length, 0)).toBeLessThanOrEqual(200);
  });

  it("gives no excerpts, rather than failing, when the search fails", async () => {
    const broken: CodeSource = { grep: async () => { throw new Error("git failed"); }, read: async () => null };
    expect(await gatherContext(f, files["app/Resend.tsx"], broken)).toEqual([]);
  });
});

describe("rendering and git", () => {
  it("numbers excerpt lines from their start and escapes attributes", () => {
    const { text, tag } = renderExcerpts([{ path: 'a"<b>.ts', from: 10, to: 11, why: "x", text: "a\nb" }], "abc");
    expect(tag).toBe("context-abc");
    expect(text).toBe('<context-abc path="a&#34;&#60;b&#62;.ts" lines="10-11" why="x">\n10: a\n11: b\n</context-abc>');
  });

  it("parses git grep output on a commit", () => {
    const sha = "a".repeat(40);
    expect(parseGrep(`${sha}:src/a.ts:12:  foo(1):2\nnoise\n${sha}:b.swift:3:x`, sha)).toEqual([
      { path: "src/a.ts", line: 12, text: "  foo(1):2" },
      { path: "b.swift", line: 3, text: "x" },
    ]);
  });

  it("asks git only for a whole-word, fixed-string search of source files, and refuses odd words", async () => {
    const sha = "b".repeat(40);
    const calls: string[][] = [];
    const src = gitSource(async (args) => (calls.push(args), null), sha);
    expect(await src.grep("rm -rf")).toEqual([]);
    expect(await src.grep("sendMessage")).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.slice(0, 8)).toEqual(["grep", "-n", "-I", "-w", "-F", "-e", "sendMessage", sha]);
    expect(() => gitSource(async () => null, "HEAD")).toThrow();
  });
});
