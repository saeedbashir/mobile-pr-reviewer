import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
// A static import, so the Action's bundle includes the runtime. The prebuilt
// grammars in tree-sitter-wasms 0.1.13 were built with tree-sitter 0.20.8, so
// the runtime is pinned to the same version; newer runtimes refuse them.
import Parser from "web-tree-sitter";
import type { Language } from "./rules.js";

type ParserType = Parser;

/**
 * Where the WebAssembly files are. In the bundled Action they sit in a `wasm`
 * folder next to the bundle; in development they come from node_modules.
 */
function wasmPath(file: string): string {
  const bundled = join(dirname(fileURLToPath(import.meta.url)), "wasm", file);
  if (existsSync(bundled)) return bundled;
  const require = createRequire(import.meta.url);
  return file === "tree-sitter.wasm"
    ? join(dirname(require.resolve("web-tree-sitter/package.json")), file)
    : join(dirname(require.resolve("tree-sitter-wasms/package.json")), "out", file);
}

/**
 * Node types that count as a construct for the change filter and the scorer
 * (plan sections 4 and 7): closures, effect callbacks, switch cases, accessors,
 * and functions when there is nothing narrower.
 */
const CONSTRUCTS: Record<Language, Set<string>> = {
  swift: new Set([
    "function_declaration",
    "init_declaration",
    "deinit_declaration",
    "lambda_literal",
    "switch_entry",
    "computed_property",
    "computed_getter",
    "computed_setter",
    "willset_clause",
    "didset_clause",
    "subscript_declaration",
  ]),
  tsx: new Set([
    "function_declaration",
    "generator_function_declaration",
    "function_expression",
    "function",
    "arrow_function",
    "method_definition",
    "switch_case",
    "switch_default",
    "class_static_block",
  ]),
};

/** Switch cases, which end with their last statement rather than a closing brace. */
const CASES = new Set(["switch_entry", "switch_case", "switch_default"]);

export interface Construct {
  kind: string;
  /** 1-based, inclusive. */
  startLine: number;
  endLine: number;
  name: string | null;
}

let ready: Promise<Record<Language, ParserType>> | null = null;

function parsers(): Promise<Record<Language, ParserType>> {
  ready ??= (async () => {
    await Parser.init({ locateFile: (file: string) => wasmPath(file) });
    const make = async (file: string) => {
      const p = new Parser();
      p.setLanguage(await Parser.Language.load(wasmPath(file)));
      return p;
    };
    return { swift: await make("tree-sitter-swift.wasm"), tsx: await make("tree-sitter-tsx.wasm") };
  })();
  return ready;
}

/** A parsed file that answers "which construct holds this line" without re-parsing. */
export class ParsedFile {
  private constructor(
    readonly lineCount: number,
    readonly hasError: boolean,
    private readonly constructs: Construct[],
  ) {}

  static async parse(source: string, language: Language): Promise<ParsedFile> {
    const tree = (await parsers())[language].parse(source);
    const sourceLines = source.split("\n");
    const found: Construct[] = [];
    const types = CONSTRUCTS[language];
    const walk = (node: Parser.SyntaxNode) => {
      if (types.has(node.type)) {
        const startLine = node.startPosition.row + 1;
        let endLine = node.endPosition.row + 1;
        if (CASES.has(node.type)) {
          // tree-sitter can end a case on the next case's label line, or the
          // last case on the switch's closing brace. Clamp to the case's own lines.
          let next = node.nextNamedSibling;
          while (next && /comment/.test(next.type)) next = next.nextNamedSibling;
          if (next && CASES.has(next.type) && endLine >= next.startPosition.row + 1) endLine = next.startPosition.row;
          const parentEnd = (node.parent?.endPosition.row ?? -2) + 1;
          if (!next && endLine === parentEnd && endLine > startLine) endLine -= 1;
          // A comment or blank line before the next case belongs to that case, not this one,
          // although the Swift grammar puts it inside this case's statements.
          while (endLine > startLine && /^\s*(\/\/.*|\/\*.*|\*.*)?$/.test(sourceLines[endLine - 1] ?? "")) endLine--;
          endLine = Math.max(startLine, endLine);
        }
        found.push({ kind: node.type, startLine, endLine, name: node.childForFieldName("name")?.text ?? null });
      }
      for (const child of node.namedChildren) walk(child);
    };
    walk(tree.rootNode);
    const hasError = tree.rootNode.hasError();
    tree.delete();
    return new ParsedFile(countLines(source), hasError, found);
  }

  /** The whole file, used when no construct holds a line. */
  get file(): Construct {
    return { kind: "file", startLine: 1, endLine: this.lineCount, name: null };
  }

  /**
   * The innermost construct holding `line`.
   *
   * Constructs that sit entirely on that one line are passed over, so the
   * answer for `const sub = a.addListener('x', () => {})` inside an effect is
   * the effect callback, not the one-line listener. A closure that starts on
   * the line and runs on past it is kept. If only one-line constructs hold the
   * line, the outermost of them is used; if none does, the whole file.
   */
  constructAt(line: number): Construct {
    const holding = this.constructs.filter((c) => c.startLine <= line && line <= c.endLine);
    const span = (c: Construct) => c.endLine - c.startLine;
    const multi = holding.filter((c) => span(c) > 0);
    if (multi.length) return multi.reduce((a, b) => (span(b) < span(a) || (span(b) === span(a) && b.startLine >= a.startLine) ? b : a));
    if (holding.length) return holding.reduce((a, b) => (span(b) > span(a) ? b : a), holding[0]!);
    return this.file;
  }

  /**
   * The constructs the change filter tests for a finding at `line`, innermost
   * first: the construct at the line, then each enclosing construct up to and
   * including the first that starts before the line, then the file if none
   * does. A closure that starts on the anchor line is something the line
   * creates, so the code that owns it is tested too. That keeps a removed
   * cleanup return in an effect, when the listener's callback spans lines.
   */
  filterChain(line: number): Construct[] {
    const first = this.constructAt(line);
    if (first.kind === "file") return [first];
    const chain = [first];
    if (first.startLine < line) return chain;
    const outer = this.constructs
      .filter((c) => c.endLine - c.startLine > 0 && c.startLine <= first.startLine && c.endLine >= first.endLine && !sameConstruct(c, first))
      .sort((a, b) => a.endLine - a.startLine - (b.endLine - b.startLine));
    for (const c of outer) {
      chain.push(c);
      if (c.startLine < line) return chain;
    }
    chain.push(this.file);
    return chain;
  }
}

/**
 * Lines in a file, not counting the empty string after a final newline, so a
 * finding cannot cite a line past the last real one.
 */
export function countLines(source: string): number {
  const n = source.split("\n").length;
  return source.endsWith("\n") ? n - 1 : n;
}

export const sameConstruct = (a: Construct, b: Construct) =>
  a.kind === b.kind && a.startLine === b.startLine && a.endLine === b.endLine;
