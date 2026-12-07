import { describe, expect, it } from "vitest";
import { renderFiles } from "../src/prompt.js";
import { MAX_REVIEW_CHARS, selectFiles } from "../src/select.js";

/** A Swift file of about `kb` thousand characters with a stored closure. */
const swift = (name: string, kb: number) =>
  [`final class ${name} {`, "  var handler: (() -> Void)?", "  func start() { handler = { self.refresh() } }", "  func refresh() {}"]
    .concat(Array.from({ length: Math.ceil((kb * 1000) / 40) }, (_, i) => `  let value${i} = "${"x".repeat(20)}"`))
    .concat("}")
    .join("\n");

async function select(sizes: Record<string, number>, maxChars?: number, maxFiles = 40) {
  const heads = new Map(Object.entries(sizes).map(([n, kb]) => [`App/${n}.swift`, swift(n, kb)]));
  const prFiles = [...heads.keys()].map((path) => ({ status: "A", oldPath: path, path }));
  return selectFiles(prFiles, { rules: ["SW-RETAIN-CYCLE"], maxFiles, maxChars, head: (p) => heads.get(p) ?? null, base: () => null });
}

describe("review size cap", () => {
  it("leaves out files that would take one review over the cap, and keeps smaller ones after them", async () => {
    const s = await select({ A: 20, B: 50, C: 20, D: 5 }, 60_000);
    expect(s.files.map((f) => f.path)).toEqual(["App/A.swift", "App/C.swift", "App/D.swift"]);
    expect(s.overSize).toEqual(["App/B.swift"]);
    expect(s.overCap).toEqual([]);
    const sent = renderFiles(s.files).text.length;
    expect(sent).toBeLessThanOrEqual(60_000);
  });

  it("by default keeps a large pull request under the cap", async () => {
    // Each file is under the 100 KB per-file limit; together they are not.
    const s = await select({ A: 95, B: 95, C: 95, D: 95, E: 10 });
    expect(s.files.map((f) => f.path)).toEqual(["App/A.swift", "App/B.swift", "App/E.swift"]);
    expect(s.overSize).toEqual(["App/C.swift", "App/D.swift"]);
    expect(renderFiles(s.files).text.length).toBeLessThanOrEqual(MAX_REVIEW_CHARS);
  }, 30_000);

  it("changes nothing for a pull request that fits", async () => {
    const s = await select({ A: 5, B: 5, C: 5 });
    expect(s.files).toHaveLength(3);
    expect(s.overSize).toEqual([]);
  });

  it("applies the file cap first, then the size cap", async () => {
    // C is taken because B, left out for size, did not use up a place under the file cap.
    const s = await select({ A: 30, B: 30, C: 1, D: 1 }, 50_000, 2);
    expect(s.files.map((f) => f.path)).toEqual(["App/A.swift", "App/C.swift"]);
    expect(s.overSize).toEqual(["App/B.swift"]);
    expect(s.overCap).toEqual(["App/D.swift"]);
  });
});
