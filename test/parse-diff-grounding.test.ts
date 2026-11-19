import { describe, expect, it } from "vitest";
import { parseNameStatusZ, constructTouched, describeChange, fileChange, keepFinding, keepFindingRange } from "../src/diff.js";
import { ground, groundingError, quotedLinesInFile, retryMessage } from "../src/grounding.js";
import { ParsedFile } from "../src/parse.js";
import type { ModelFinding } from "../src/schema.js";

// Harness fixtures only: minimal shapes to test the code paths, not evaluation cases.
const SWIFT = `final class Model {
  var bag = Set<AnyCancellable>()
  func bind() {
    source.sink { value in
      self.value = value
    }
    .store(in: &bag)
    let n = items.map { $0 * 2 }
  }
  func other() {
    switch state {
    case .a:
      run()
    default:
      break
    }
  }
}
`;

const TSX = `export function Screen() {
  useEffect(() => {
    const sub = emitter.addListener("x", () => {});
    return () => sub.remove();
  }, []);
  return null;
}
`;

describe("constructAt", () => {
  it("finds a Swift closure that starts on the line and runs past it", async () => {
    const p = await ParsedFile.parse(SWIFT, "swift");
    expect(p.hasError).toBe(false);
    const c = p.constructAt(4);
    expect([c.kind, c.startLine, c.endLine]).toEqual(["lambda_literal", 4, 6]);
    expect(p.constructAt(5)).toEqual(c);
  });

  it("passes over a one-line closure and returns the function", async () => {
    const p = await ParsedFile.parse(SWIFT, "swift");
    const c = p.constructAt(8);
    expect([c.kind, c.startLine, c.endLine, c.name]).toEqual(["function_declaration", 3, 9, "bind"]);
  });

  it("uses the switch case when there is one", async () => {
    const p = await ParsedFile.parse(SWIFT, "swift");
    expect(p.constructAt(13)).toMatchObject({ kind: "switch_entry", startLine: 12, endLine: 13 });
  });

  it("returns the effect callback, not the one-line listener inside it", async () => {
    const p = await ParsedFile.parse(TSX, "tsx");
    expect(p.constructAt(3)).toMatchObject({ kind: "arrow_function", startLine: 2, endLine: 5 });
  });

  it("falls back to the whole file outside any construct", async () => {
    const p = await ParsedFile.parse("import Foo\nlet x = 1\n", "swift");
    expect(p.constructAt(2)).toMatchObject({ kind: "file", startLine: 1 });
  });
});

describe("file changes and the change filter", () => {
  it("maps added lines into the head file", () => {
    const c = fileChange("a\nb\nc\n", "a\nB\nc\nd\n");
    expect([...c.added].sort()).toEqual([2, 4]);
    expect(c.deletions).toEqual([{ afterHeadLine: 1, baseStart: 2, baseEnd: 2, firstRemoved: "b" }]);
    expect(describeChange(c)).toEqual({ changed: "2, 4", removedAfter: "1" });
  });

  it("treats a new file as all added", () => {
    expect(fileChange(null, "a\nb\n").added.size).toBe(2);
  });

  it("counts removing the cleanup return as touching the effect", async () => {
    const head = TSX.replace("    return () => sub.remove();\n", "");
    const c = fileChange(TSX, head);
    expect(c.added.size).toBe(0);
    const effect = (await ParsedFile.parse(head, "tsx")).constructAt(3);
    expect(effect).toMatchObject({ startLine: 2, endLine: 4 });
    expect(constructTouched(effect, c)).toBe(true);
  });

  it("counts a change inside a stored closure as touching it, even if the anchor line is unchanged", async () => {
    const head = SWIFT.replace("      self.value = value\n", "      self.value = value\n      self.count += 1\n");
    const closure = (await ParsedFile.parse(head, "swift")).constructAt(4);
    expect(constructTouched(closure, fileChange(SWIFT, head))).toBe(true);
  });

  it("does not count changes outside the construct, including a removal just after it", async () => {
    const head = SWIFT.replace("    case .a:\n      run()\n", "    case .a:\n      run()\n      log()\n");
    const closure = (await ParsedFile.parse(head, "swift")).constructAt(4);
    expect(constructTouched(closure, fileChange(SWIFT, head))).toBe(false);
    const removedAfter = SWIFT.replace("    .store(in: &bag)\n", "");
    const closure2 = (await ParsedFile.parse(removedAfter, "swift")).constructAt(4);
    expect(constructTouched(closure2, fileChange(SWIFT, removedAfter))).toBe(false);
  });
});

describe("change filter for a listener whose callback spans lines", () => {
  // The review's counter-example: the anchor line creates a multi-line listener
  // callback; the pull request removes the effect's cleanup return.
  const BEFORE = `export function Screen() {
  useEffect(() => {
    const sub = emitter.addListener("x", (e) => {
      setValue(e);
    });
    return () => sub.remove();
  }, []);
  return null;
}
`;
  it("keeps the finding, because the effect that owns the listener was touched", async () => {
    const after = BEFORE.replace("    return () => sub.remove();\n", "");
    const parsed = await ParsedFile.parse(after, "tsx");
    expect(parsed.constructAt(3)).toMatchObject({ kind: "arrow_function", startLine: 3, endLine: 5 });
    expect(keepFinding(parsed, fileChange(BEFORE, after), 3)).toBe(true);
  });

  it("does not count an unrelated edit elsewhere in the owning function", async () => {
    const SINK = `final class Model {
  init() {
    pub.sink { v in
      self.v = v
    }.store(in: &bag)
    a()
  }
}
`;
    const after = SINK.replace("    a()\n", "    a2()\n");
    const parsed = await ParsedFile.parse(after, "swift");
    expect(keepFinding(parsed, fileChange(SINK, after), 3)).toBe(false);
  });

  it("still drops a finding inside the listener body when nothing there or around it changed", async () => {
    const after = BEFORE.replace("  return null;\n", "  return <View />;\n");
    const parsed = await ParsedFile.parse(after, "tsx");
    expect(keepFinding(parsed, fileChange(BEFORE, after), 4)).toBe(false);
  });
});

describe("removing the last statement of a switch case", () => {
  const BEFORE = `final class O {
    func handle(_ t: T) {
        switch t.state {
        case .failed:
            report(t.error)
            finish(t)
        default:
            break
        }
    }
}
`;
  it("counts as touching that case, whichever line of the case the finding names", async () => {
    const after = BEFORE.replace("            finish(t)\n", "");
    const parsed = await ParsedFile.parse(after, "swift");
    const change = fileChange(BEFORE, after);
    expect(parsed.constructAt(5)).toMatchObject({ kind: "switch_entry", startLine: 4, endLine: 5 });
    expect(keepFinding(parsed, change, 5)).toBe(true);
    expect(keepFinding(parsed, change, 4)).toBe(true);
    // The next case is not touched by that removal.
    expect(keepFinding(parsed, change, 7)).toBe(false);
  });
});

describe("grounding", () => {
  const files = new Map([["Model.swift", SWIFT]]);
  const f = (over: Partial<ModelFinding> = {}): ModelFinding => ({
    rule_id: "SW-RETAIN-CYCLE",
    rule_detail: null,
    severity: "high",
    file: "Model.swift",
    line_start: 4,
    line_end: 6,
    detected_pattern: "p",
    evidence: "source.sink { value in\n      self.value = value",
    explanation: "e",
    suggested_fix: "s",
    ...over,
  });

  it("passes evidence that is in the file, ignoring whitespace and copied line numbers", () => {
    expect(groundingError(f(), files)).toBeNull();
    expect(groundingError(f({ evidence: "4: source.sink { value in\n5:   self.value = value" }), files)).toBeNull();
  });

  it("refuses unknown files, rules that do not apply, bad lines and invented evidence", () => {
    expect(groundingError(f({ file: "Other.swift" }), files)).toMatch(/not one of the files/);
    expect(groundingError(f({ rule_id: "RN-ASYNC-RACE" }), files)).toMatch(/does not apply/);
    expect(groundingError(f({ line_end: 99 }), files)).toMatch(/outside/);
    expect(groundingError(f({ line_end: 2 }), files)).toMatch(/outside/);
    expect(groundingError(f({ evidence: "self.value = nil" }), files)).toMatch(/not found/);
  });

  it("refuses evidence too short to identify code, or found away from the cited lines", () => {
    expect(groundingError(f({ evidence: "self" }), files)).toMatch(/too short/);
    expect(groundingError(f({ line_start: 12, line_end: 13 }), files)).toMatch(/not at lines 12-13/);
    expect(groundingError(f({ line_start: 2, line_end: 2 }), files)).toBeNull();
  });

  it("does not count the empty string after a final newline as a line", () => {
    expect(groundingError(f({ line_end: SWIFT.split("\n").length }), files)).toMatch(/outside/);
  });

  it("accepts a verifier quote from two places in the file, line by line, and nothing invented", () => {
    expect(quotedLinesInFile("var bag = Set<AnyCancellable>()\n    source.sink { value in", SWIFT, { line_start: 4, line_end: 6 })).toBe(true);
    expect(quotedLinesInFile("var bag = Set<AnyCancellable>()\n    source.sink { invented in", SWIFT)).toBe(false);
    expect(quotedLinesInFile("}", SWIFT)).toBe(false);
  });

  it("separates other findings and builds the retry message from exact errors", () => {
    const g = ground([f(), f({ evidence: "self.value = nil // invented" }), f({ rule_id: "other", rule_detail: "x" })], files);
    expect([g.passed.length, g.failed.length, g.other.length]).toEqual([1, 1, 1]);
    expect(retryMessage(g.failed)).toContain("evidence is not found in Model.swift");
  });
});

describe("switch cases next to each other", () => {
  const TS = `function f(s: string) {
  switch (s) {
    case "x":
      handleX();
      break;
    case "y":
      handleY();
      break;
  }
}
`;
  const SWIFT = `final class O {
    func f(_ s: S) {
        switch s {
        case .purchased:
            deliver()
        case .restored:
            restore()
        default:
            break
        }
    }
}
`;
  it("does not count removing the whole next case as touching the case before it (TypeScript)", async () => {
    const after = TS.replace('    case "y":\n      handleY();\n      break;\n', "");
    const parsed = await ParsedFile.parse(after, "tsx");
    expect(keepFinding(parsed, fileChange(TS, after), 4)).toBe(false);
  });

  it("clamps Swift cases to their own lines, so an edit to the next label does not touch them", async () => {
    const parsed = await ParsedFile.parse(SWIFT, "swift");
    expect(parsed.constructAt(5)).toMatchObject({ kind: "switch_entry", startLine: 4, endLine: 5 });
    expect(parsed.constructAt(9)).toMatchObject({ kind: "switch_entry", startLine: 8, endLine: 9 });
    const after = SWIFT.replace("        case .restored:", "        case .restored, .deferred:");
    expect(keepFinding(await ParsedFile.parse(after, "swift"), fileChange(SWIFT, after), 5)).toBe(false);
    const removed = SWIFT.replace("        case .restored:\n            restore()\n", "");
    expect(keepFinding(await ParsedFile.parse(removed, "swift"), fileChange(SWIFT, removed), 5)).toBe(false);
  });
});

describe("verifier quotes", () => {
  const FILE = "class A {\n  func a() {\n    let handler = { [weak self] in self?.go() }\n  }\n  func b() {}\n  func c() {}\n  func d() {}\n  func unrelated() {\n    doSomethingElseEntirely()\n  }\n}\n";
  it("accept part of a line, and must sit at the finding", () => {
    expect(quotedLinesInFile("let handler = { [weak self] in", FILE, { line_start: 3, line_end: 3 })).toBe(true);
    expect(quotedLinesInFile("doSomethingElseEntirely()", FILE, { line_start: 3, line_end: 3 })).toBe(false);
  });
});

describe("whole-case removals that start with a blank or comment line", () => {
  const SWIFT = `final class O {
    func f(_ s: S) {
        switch s {
        case .a:
            a()
        // legacy
        case .b:
            b()
        default:
            break
        }
    }
}
`;
  it("clamps a case before a comment that precedes the next case, and ignores a removal of a whole commented case", async () => {
    const parsed = await ParsedFile.parse(SWIFT, "swift");
    expect(parsed.constructAt(5)).toMatchObject({ kind: "switch_entry", startLine: 4, endLine: 5 });
    const removed = SWIFT.replace("        // legacy\n        case .b:\n            b()\n", "");
    expect(keepFinding(await ParsedFile.parse(removed, "swift"), fileChange(SWIFT, removed), 5)).toBe(false);
    const blank = SWIFT.replace("        case .a:\n            a()\n", "        case .a:\n            a()\n\n");
    const removedBlank = blank.replace("\n        // legacy\n        case .b:\n            b()\n", "\n");
    expect(keepFinding(await ParsedFile.parse(removedBlank, "swift"), fileChange(blank, removedBlank), 5)).toBe(false);
  });
  it("keeps a finding that starts one line early in an unchanged callback but covers a changed line", async () => {
    const before = `export const store = create()(
  persist(
    (set) => ({ userId: null }),
    {
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ userId: s.userId }),
    },
  ),
);
`;
    const after = before.replace("({ userId: s.userId })", "({ userId: s.userId, refreshToken: s.refreshToken })");
    const parsed = await ParsedFile.parse(after, "tsx");
    const change = fileChange(before, after);
    expect(keepFinding(parsed, change, 5)).toBe(false);
    expect(keepFindingRange(parsed, change, 5, 6)).toBe(true);
    // A range over unchanged lines only stays pre-existing.
    expect(keepFindingRange(parsed, change, 3, 5)).toBe(false);
  });
});

describe("git diff --name-status -z", () => {
  it("keeps paths as stored, follows renames and copies, and drops deletions", () => {
    const out = ["M", "src/screens/Café.tsx", "R087", "App/Old\tName.swift", "App/New.swift", "C100", "a.ts", "b.ts", "D", "gone.swift", "A", "App/Añadido.swift", ""].join("\0");
    expect(parseNameStatusZ(out)).toEqual([
      { status: "M", oldPath: "src/screens/Café.tsx", path: "src/screens/Café.tsx" },
      { status: "R087", oldPath: "App/Old\tName.swift", path: "App/New.swift" },
      { status: "C100", oldPath: "a.ts", path: "b.ts" },
      { status: "A", oldPath: "App/Añadido.swift", path: "App/Añadido.swift" },
    ]);
  });
});
