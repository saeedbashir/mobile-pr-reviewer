import { access, readFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { RuleId } from "./schema.js";

export type Language = "swift" | "tsx";
export type FileKind = "swift" | "react-native";

/**
 * Registry only: ids, one-line names, scope. The criteria live in rules/<id>.md,
 * which by the plan's discipline are written after that rule's test set is
 * frozen (plan section 3, order of authorship). Nothing here is rule text.
 *
 * The one-line names are what configuration B0 receives (plan section 7).
 */
export const RULES: Record<RuleId, { name: string; kinds: FileKind[]; pass: "per-file" | "integration" }> = {
  "SW-RETAIN-CYCLE": { name: "Retain cycle through a strongly captured self", kinds: ["swift"], pass: "per-file" },
  "IAP-TXN-LIFECYCLE": {
    name: "Purchase transaction finished at the wrong time or never",
    kinds: ["swift", "react-native"],
    pass: "per-file",
  },
  "IAP-UNVERIFIED-UNLOCK": {
    name: "Paid feature unlocked without a verified entitlement",
    kinds: ["swift", "react-native"],
    pass: "integration",
  },
  "RN-EFFECT-CLEANUP": {
    name: "Listener, subscription or timer in an effect with no cleanup",
    kinds: ["react-native"],
    pass: "per-file",
  },
  "RN-ASYNC-RACE": {
    name: "Stale async response can overwrite a newer one",
    kinds: ["react-native"],
    pass: "per-file",
  },
  "SW-MAIN-THREAD": { name: "UI state changed off the main thread, or blocking work on it", kinds: ["swift"], pass: "per-file" },
  "SW-TASK-LIFETIME": { name: "Stored task loops forever while holding self", kinds: ["swift"], pass: "per-file" },
  "SW-SWIFTUI-OWNERSHIP": { name: "SwiftUI view owns or creates its model the wrong way", kinds: ["swift"], pass: "per-file" },
  "ERR-SWALLOWED": {
    name: "Error silently dropped on a write, purchase or auth path",
    kinds: ["swift", "react-native"],
    pass: "per-file",
  },
  "RN-SECRET-STORAGE": { name: "Secret or token stored or shipped where it can be read", kinds: ["react-native"], pass: "per-file" },
};

/**
 * Rules in version 1. IAP-UNVERIFIED-UNLOCK is deferred with the cross-file pass (decision 18, ADR 9).
 * The five rules after it in RULES are in development (docs/build-log.md) and the Action refuses them.
 */
export const VERSION_1_RULES: RuleId[] = ["SW-RETAIN-CYCLE", "IAP-TXN-LIFECYCLE", "RN-EFFECT-CLEANUP", "RN-ASYNC-RACE"];

const SOURCE_EXT: Record<string, FileKind> = {
  ".swift": "swift",
  ".ts": "react-native",
  ".tsx": "react-native",
  ".js": "react-native",
  ".jsx": "react-native",
};

export function languageOf(path: string): Language | null {
  const kind = SOURCE_EXT[extname(path).toLowerCase()];
  return kind === "swift" ? "swift" : kind === "react-native" ? "tsx" : null;
}

/** Why a changed file is not reviewed, or null if it is (plan section 4, routing). */
export function skipReason(path: string, sizeBytes: number, maxBytes = 100_000): string | null {
  const lower = path.toLowerCase();
  const name = basename(lower);
  if (!SOURCE_EXT[extname(lower)]) return "not a Swift or React Native source file";
  // build/ is skipped in any letter case: a folder with that name is almost always Xcode or Gradle output.
  if (/(^|\/)(node_modules|pods|carthage|vendor|third_party|\.build|build|dist|generated)\//.test(lower))
    return "vendored or generated";
  if (/\.(generated|g)\.(swift|ts|tsx|js)$/.test(name) || name.endsWith(".d.ts")) return "generated";
  // Test folders: whole names (tests, __tests__), or an Xcode test target such as AppTests/ or
  // AppUITests/, matched by its capital T so contests/ and pretests/ are still reviewed.
  if (/(^|\/)(__tests__|__mocks__|tests?|uitests|e2e)\//.test(lower) || /(^|\/)[^/]*(Tests|Test|[-_.]tests?)\//.test(path))
    return "test code";
  // Swift test and mock files by Xcode's naming (FooTests.swift, FooMock.swift), so Latest.swift,
  // Contest.swift and Hammock.swift are still reviewed.
  if (/\.(test|spec|stories|story|mock)\.(ts|tsx|js|jsx)$/.test(name) || /(Tests?|Mocks?)\.swift$/.test(basename(path)) || /^(tests?|mocks?)\.swift$/.test(name))
    return "test, story or mock";
  if (name.endsWith(".web.tsx") || name.endsWith(".web.ts")) return "web-only file";
  if (sizeBytes > maxBytes) return "over the size limit";
  return null;
}

export function rulesFor(path: string): RuleId[] {
  const kind = SOURCE_EXT[extname(path).toLowerCase()];
  if (!kind) return [];
  return (Object.keys(RULES) as RuleId[]).filter((id) => RULES[id].kinds.includes(kind));
}

export function ruleFilePath(rulesDir: string, id: RuleId): string {
  return join(rulesDir, `${id.toLowerCase()}.md`);
}

/** The provenance section is for readers of the repository, never for the model. */
export function stripProvenance(markdown: string): string {
  const at = markdown.search(/^## Provenance\b/m);
  return (at === -1 ? markdown : markdown.slice(0, at)).trimEnd();
}

export class MissingRuleFileError extends Error {
  constructor(public readonly rule: RuleId, path: string) {
    super(
      `Rule file ${path} does not exist. It is written after this rule's test set is frozen (plan section 3); until then only configuration B0 can run.`,
    );
  }
}

export async function loadRuleText(rulesDir: string, id: RuleId): Promise<string> {
  const path = ruleFilePath(rulesDir, id);
  try {
    await access(path);
  } catch {
    throw new MissingRuleFileError(id, path);
  }
  return stripProvenance(await readFile(path, "utf8"));
}
