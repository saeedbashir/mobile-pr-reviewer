/** Complete GitHub searches for the bug-fix test. The caller supplies the request, so tests need no network. */
import { SEARCH_LIMIT, type Page } from "../eval/bugfix.js";

export interface RawPage {
  total_count: number;
  incomplete_results: boolean;
  items: unknown[];
}

/**
 * Every result of one search, or only the total when it reaches GitHub's
 * limit (the caller then splits the range). Incomplete results are retried;
 * if they stay incomplete, collection stops (protocol section 2).
 */
export async function searchAll<T>(
  request: (page: number) => Promise<RawPage>,
  parse: (item: unknown) => T,
  id: (x: T) => string,
  attempts = 3,
): Promise<Page<T>> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const found = new Map<string, T>();
    let total = 0;
    let complete = true;
    for (let page = 1; ; page++) {
      const r = await request(page);
      if (r.incomplete_results) complete = false;
      if (page === 1) total = r.total_count;
      else if (r.total_count !== total) complete = false;
      if (!complete) break;
      if (total >= SEARCH_LIMIT) return { total, items: [] };
      for (const raw of r.items) {
        const x = parse(raw);
        found.set(id(x), x);
      }
      if (found.size >= total || !r.items.length) break;
    }
    if (complete && found.size === total) return { total, items: [...found.values()] };
  }
  throw new Error(`GitHub search results stayed incomplete after ${attempts} attempts: collection stops here`);
}
