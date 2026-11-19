/**
 * Command-line options for the scripts. A mistyped value stops the script with
 * a message: a number that silently became NaN would remove a limit (every
 * comparison with NaN is false) or make a run do nothing.
 */

/** The value after `--name`, or the default if the option is absent. An option given without a value is an error. */
export function arg(name: string, fallback?: string, argv = process.argv): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = argv[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`--${name} needs a value`);
  return v;
}

/** A whole number at least `min` (default 1). */
export function intArg(name: string, fallback: number, min = 1, argv = process.argv): number {
  const raw = arg(name, String(fallback), argv)!;
  if (!/^\d+$/.test(raw) || Number(raw) < min) throw new Error(`--${name} must be a whole number of at least ${min}, not "${raw}"`);
  return Number(raw);
}

/** A positive number (decimals allowed), such as a budget in USD. */
export function positiveArg(name: string, fallback: number, argv = process.argv): number {
  const raw = arg(name, String(fallback), argv)!;
  const n = Number(raw);
  if (!/^\d+(\.\d+)?$/.test(raw) || !(n > 0)) throw new Error(`--${name} must be a positive number, not "${raw}"`);
  return n;
}

/** A full or abbreviated commit hash. Anything else (an option such as --output=…) is refused. */
export function assertSha(v: string): string {
  if (!/^[0-9a-f]{7,40}$/i.test(v)) throw new Error(`not a commit hash: "${v}"`);
  return v;
}

/** A revision name such as HEAD, main or a hash: it cannot start with "-", so git cannot read it as an option. */
export function assertRev(v: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/~^-]*$/.test(v)) throw new Error(`not a revision name: "${v}"`);
  return v;
}
