import { describe, expect, it } from "vitest";
import { languageOf, loadRuleText, MissingRuleFileError, RULES, rulesFor, skipReason, stripProvenance, VERSION_1_RULES } from "../src/rules.js";
import { ModelOutput, modelOutputJsonSchema, RULE_IDS } from "../src/schema.js";

const finding = {
  rule_id: "SW-RETAIN-CYCLE",
  rule_detail: null,
  severity: "high",
  file: "A.swift",
  line_start: 3,
  line_end: 4,
  detected_pattern: "stored-closure-strong-self",
  evidence: "self.x = v",
  explanation: "e",
  suggested_fix: "f",
};

describe("finding schema", () => {
  it("accepts a well-formed finding and rejects an unknown rule or a fractional line", () => {
    expect(ModelOutput.safeParse({ findings: [finding] }).success).toBe(true);
    expect(ModelOutput.safeParse({ findings: [{ ...finding, rule_id: "STYLE" }] }).success).toBe(false);
    expect(ModelOutput.safeParse({ findings: [{ ...finding, line_start: 1.5 }] }).success).toBe(false);
  });

  it("exports draft-07 JSON Schema with the five rules and other, and no confidence field", () => {
    const schema = JSON.parse(modelOutputJsonSchema());
    expect(schema.$schema).toBeUndefined();
    const item = schema.properties.findings.items;
    expect(item.properties.rule_id.enum).toEqual([...RULE_IDS, "other"]);
    expect(item.properties.confidence).toBeUndefined();
    expect(item.required).toContain("file");
    // draft-07 has no "prefixItems" or "$defs"; nullable is anyOf with null.
    expect(JSON.stringify(schema)).not.toMatch(/prefixItems|\$defs/);
  });
});

describe("rule registry and routing", () => {
  it("has a one-line name for every rule, for configuration B0", () => {
    for (const id of RULE_IDS) expect(RULES[id].name.length).toBeGreaterThan(10);
  });

  it("maps files to languages and rule packs", () => {
    expect(languageOf("App/Store.swift")).toBe("swift");
    expect(languageOf("src/a.tsx")).toBe("tsx");
    expect(languageOf("Podfile.lock")).toBeNull();
    expect(rulesFor("A.swift")).toEqual([
      "SW-RETAIN-CYCLE",
      "IAP-TXN-LIFECYCLE",
      "IAP-UNVERIFIED-UNLOCK",
      "SW-MAIN-THREAD",
      "SW-TASK-LIFETIME",
      "SW-SWIFTUI-OWNERSHIP",
      "ERR-SWALLOWED",
    ]);
    expect(rulesFor("a.tsx")).not.toContain("SW-RETAIN-CYCLE");
    expect(rulesFor("a.tsx")).toContain("ERR-SWALLOWED");
    expect(VERSION_1_RULES).toEqual(["SW-RETAIN-CYCLE", "IAP-TXN-LIFECYCLE", "RN-EFFECT-CLEANUP", "RN-ASYNC-RACE"]);
  });

  it("skips what the plan says to skip", () => {
    expect(skipReason("src/App.tsx", 100)).toBeNull();
    expect(skipReason("Sources/Store.swift", 100)).toBeNull();
    expect(skipReason("package-lock.json", 100)).toMatch(/not a Swift/);
    expect(skipReason("node_modules/x/index.js", 100)).toMatch(/vendored/);
    expect(skipReason("Pods/Alamofire/a.swift", 100)).toMatch(/vendored/);
    expect(skipReason("src/__tests__/a.tsx", 100)).toMatch(/test/);
    expect(skipReason("src/Button.stories.tsx", 100)).toMatch(/test, story/);
    expect(skipReason("AppTests/StoreTests.swift", 100)).toMatch(/test/);
    expect(skipReason("src/Screen.web.tsx", 100)).toMatch(/web-only/);
    // Names that only look like tests are reviewed.
    for (const p of ["Sources/Latest.swift", "Sources/Contest.swift", "Sources/Fastest.swift", "Sources/Hammock.swift", "src/contests/Board.tsx", "src/pretests/Run.tsx"])
      expect(skipReason(p, 100), p).toBeNull();
    for (const p of ["AppUITests/LoginFlow.swift", "Sources/StoreMock.swift", "Sources/Tests.swift", "src/e2e/login.tsx", "src/screen-tests/a.tsx"])
      expect(skipReason(p, 100), p).not.toBeNull();
    expect(skipReason("src/types.d.ts", 100)).toMatch(/generated/);
    expect(skipReason("src/App.tsx", 200_000)).toMatch(/size/);
  });

  it("keeps provenance out of what the model sees", () => {
    expect(stripProvenance("# R\ncriteria\n\n## Provenance\nstory")).toBe("# R\ncriteria");
  });

  it("refuses to run a rule whose file has not been written yet", async () => {
    await expect(loadRuleText("/nonexistent", "SW-RETAIN-CYCLE")).rejects.toBeInstanceOf(MissingRuleFileError);
  });
});
