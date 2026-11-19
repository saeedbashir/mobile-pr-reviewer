import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

/**
 * GitHub access goes through the `gh` CLI, so this code never reads or stores
 * a token. Only public repositories are queried.
 */
export async function gh(args: string[], accept?: string): Promise<string> {
  const full = accept ? ["api", "-H", `Accept: ${accept}`, ...args] : ["api", ...args];
  for (let attempt = 1; ; attempt++) {
    try {
      const { stdout } = await exec("gh", full, { maxBuffer: 64 * 1024 * 1024 });
      return stdout;
    } catch (e) {
      const msg = String((e as { stderr?: string }).stderr ?? e);
      if (attempt < 4 && /rate limit|secondary|502|503|504|timed out|connection reset|ECONNRESET|EOF|TLS handshake/i.test(msg)) {
        await new Promise((r) => setTimeout(r, 2000 * attempt * attempt));
        continue;
      }
      throw new Error(`gh ${full.join(" ")}: ${msg.slice(0, 300)}`, { cause: e });
    }
  }
}

/**
 * Results from these scripts are written inside this public repository
 * (eval/realworld/<owner>__<name>/), so a private repository is refused before
 * anything is fetched: even its name would be exposed by the folder.
 */
export async function assertPublicRepo(repo: string): Promise<void> {
  const visibility = (await gh([`repos/${repo}`, "--jq", ".private"])).trim();
  if (visibility !== "false") throw new Error(`${repo} is not a public repository; these scripts run on public repositories only`);
}

export const ghJson = async <T>(args: string[]): Promise<T> => JSON.parse(await gh(args)) as T;

export async function graphql<T>(query: string, vars: Record<string, string | number>): Promise<T> {
  const args = ["graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  const r = JSON.parse(await gh(args)) as { data: T; errors?: unknown };
  if (r.errors) throw new Error(`graphql: ${JSON.stringify(r.errors).slice(0, 300)}`);
  return r.data;
}

/** True if the commit can still be fetched from the repository. */
export async function commitExists(repo: string, sha: string): Promise<boolean> {
  try {
    await gh([`repos/${repo}/commits/${sha}`, "--jq", ".sha"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * File content at a commit, cached under eval/realworld/cache/ (git-ignored:
 * third-party source is fetched on demand and never committed).
 */
export async function fileAt(cacheDir: string, repo: string, sha: string, path: string): Promise<string | null> {
  const cached = join(cacheDir, repo.replace("/", "__"), sha, path);
  try {
    return await readFile(cached, "utf8");
  } catch {
    // not cached
  }
  let text: string;
  try {
    text = await gh([`repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=${sha}`], "application/vnd.github.raw");
  } catch {
    return null;
  }
  await mkdir(dirname(cached), { recursive: true });
  await writeFile(cached, text);
  return text;
}
