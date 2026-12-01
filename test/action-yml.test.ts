import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const ROOT = join(import.meta.dirname, "..");
const load = async (path: string) => parse(await readFile(join(ROOT, path), "utf8"));

// v0.1.2 could not be used at all: its description had an unquoted ": ", so
// GitHub could not read action.yml and stopped every job before the review.
describe("action.yml", () => {
  it("is valid YAML and describes a composite action", async () => {
    const action = await load("action.yml");
    expect(action.name).toBe("mobile-pr-reviewer");
    expect(typeof action.description).toBe("string");
    expect(action.runs.using).toBe("composite");
    expect(action.runs.steps.length).toBeGreaterThan(0);
    expect(Object.keys(action.inputs)).toContain("rules");
  });

  it("would have caught the v0.1.2 mistake", () => {
    expect(() => parse("name: x\ndescription: bugs that linters miss: leaks, races, purchases.\n")).toThrow();
  });

  it("passes every input it declares to the code", async () => {
    const action = await load("action.yml");
    const passed = new Set(action.runs.steps.flatMap((s: { env?: object }) => Object.keys(s.env ?? {})));
    for (const name of Object.keys(action.inputs)) expect(passed).toContain(`INPUT_${name.toUpperCase()}`);
  });
});

describe("the example workflow", () => {
  it("is valid YAML and only uses inputs the Action has", async () => {
    const action = await load("action.yml");
    const workflow = await load("docs/examples/workflow.yml");
    const steps = Object.values(workflow.jobs as Record<string, { steps: { uses?: string; with?: object }[] }>).flatMap((j) => j.steps);
    const ours = steps.filter((s) => s.uses?.startsWith("saeedbashir/mobile-pr-reviewer@"));
    expect(ours).toHaveLength(1);
    for (const input of Object.keys(ours[0]!.with ?? {})) expect(Object.keys(action.inputs)).toContain(input);
  });
});
