// vendored from code-kit@0.149.2, src/ts/pure/ignore.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Ignore patterns in `.gitignore` style, applied to FOLDER paths only.
 *
 *  Lifted from `shadow-tree/src/core/ignore.ts` (shadow-tree wave 14, spec § 5); the second
 *  consumer was Ghostline. Pure on purpose: no file system, no vault, so a folder-hiding plugin and a
 *  folder-tree plugin read the same rules the same way.
 *
 *  Syntax: one rule per line; `#` comment; `*` inside a segment, `**` across segments, `?` one
 *  character; without a slash the rule matches the folder name at any depth, with a slash the
 *  path from the vault root (leading `/` optional); a trailing `/` has no effect; `!` negates,
 *  the last matching rule wins. Ranges `[abc]` are deliberately literal.
 *
 *  No regex: a rule comes from a setting, and `*a*a*a*a*b` as a regex backtracks for seconds on one long folder name (5.6 s on 200
 *  characters). Segments and names are walked with one resume point each (`nameMatches`, `pathMatches`), so a rule costs at most its
 *  length times the length of the path. Not `glob-match`, although that is linear too: there `?` and `\` are literal, and this module imports nothing. */
export interface IgnoreRule {
  source: string;
  negate: boolean;
  /** The rule names the path from the root (it has a slash); otherwise the name of the folder at any depth. */
  anchored: boolean;
  /** Whether the rule hits: `subject` is the normalized path for an anchored rule, otherwise the last name in it. Negation is not applied. */
  matches(subject: string): boolean;
}
export interface ParsedPatterns { rules: IgnoreRule[]; invalid: string[]; }

/** Trim, collapse doubled slashes, strip slashes at the edges; the root becomes "". */
export function normalizeFolderPath(raw: string): string {
  return raw.trim().replace(/\/{2,}/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

/** One segment of a rule: `null` is `**` as a whole segment (any number of folders), a string is a literal name, a list is a name with
 *  wildcards (UTF-16 units, `ANY` for `?`, `STAR` for `*`). */
type GlobSegment = null | string | readonly number[];
const ANY = -1;
const STAR = -2;

function segmentOf(raw: string, last: boolean): GlobSegment {
  if (raw === "**") return null;
  const units: number[] = [];
  let literal = "";
  let wild = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charAt(i);
    if (c === "*" || c === "?") {
      units.push(c === "*" ? STAR : ANY);
      wild = true;
      continue;
    }
    if (c === "\\") {
      // A backslash masks the next character. Before a slash there is nothing left to mask; at the very end it stands for itself.
      if (i + 1 < raw.length) i += 1;
      else if (!last) continue;
    }
    units.push(raw.charCodeAt(i));
    literal += raw.charAt(i);
  }
  return wild ? units : literal;
}

/** One name against one segment. On a mismatch only the LAST star grows: what came before it already fits as far left as possible, so a
 *  longer earlier star reaches nothing new. Cost: length of the segment times length of the name, for any number of stars. */
function nameMatches(segment: string | readonly number[], name: string): boolean {
  if (typeof segment === "string") return segment === name;
  let s = 0;
  let n = 0;
  let star = -1;
  let from = 0;
  while (n < name.length) {
    const unit = segment[s];
    if (unit === STAR) {
      star = s;
      from = n;
      s += 1;
    } else if (unit === ANY || unit === name.charCodeAt(n)) {
      s += 1;
      n += 1;
    } else if (star >= 0) {
      from += 1;
      s = star + 1;
      n = from;
    } else {
      return false;
    }
  }
  while (segment[s] === STAR) s += 1;
  return s === segment.length;
}

/** The names of a path against the segments of a rule, the same way one level up: `**` (`null`) is the star, a name is the character. */
function pathMatches(segments: readonly GlobSegment[], names: readonly string[]): boolean {
  let s = 0;
  let n = 0;
  let deep = -1;
  let from = 0;
  while (n < names.length) {
    const segment = segments[s];
    if (segment === null) {
      deep = s;
      from = n;
      s += 1;
    } else if (segment !== undefined && nameMatches(segment, names[n] ?? "")) {
      s += 1;
      n += 1;
    } else if (deep >= 0) {
      from += 1;
      s = deep + 1;
      n = from;
    } else {
      return false;
    }
  }
  while (segments[s] === null) s += 1;
  return s === segments.length;
}

function matcherOf(body: string, anchored: boolean): (subject: string) => boolean {
  const raw = body.split("/");
  const segments = raw.map((part, i) => segmentOf(part, i === raw.length - 1));
  // `docs/**` matches `docs` itself and everything below; after another `**` the last one needs at least one name (`docs/**/**` does not match `docs`).
  if (segments.length > 1 && segments[segments.length - 1] === null && segments[segments.length - 2] === null) segments[segments.length - 1] = [STAR];
  const first = segments[0] ?? null;
  if (!anchored && first !== null) return (subject) => nameMatches(first, subject);
  // Most paths are out at a literal first name, without splitting them.
  const head = typeof first === "string" ? first : "";
  return (subject) => subject.startsWith(head) && pathMatches(segments, subject.split("/"));
}

export function parsePatterns(text: string): ParsedPatterns {
  const rules: IgnoreRule[] = [];
  const invalid: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    let body = line;
    let negate = false;
    if (body.startsWith("!")) { negate = true; body = body.slice(1); }
    if (body.startsWith("\\#") || body.startsWith("\\!")) body = body.slice(1);
    body = body.replace(/\/+$/, "");
    const anchored = body.includes("/");
    body = body.replace(/^\/+/, "");
    if (body === "" || body === "**") { invalid.push(line); continue; }
    rules.push({ source: line, negate, anchored, matches: matcherOf(body, anchored) });
  }
  return { rules, invalid };
}

/** Source of the last matching rule, or null. The root ("" or "/") never matches. */
export function matchIgnore(rules: readonly IgnoreRule[], folderPath: string): string | null {
  const path = normalizeFolderPath(folderPath);
  if (path === "") return null;
  // the same expression as `baseName` (rel-path.ts) on purpose, held equal by the differential test in tests/rel-path.test.ts: this module imports nothing and is vendored on its own (five consumers, measured 2026-11-14 from the vendor headers), and an import of `baseName` would pull rel-path.ts into every one of those vendorings.
  const name = path.slice(path.lastIndexOf("/") + 1);
  let hit: string | null = null;
  for (const r of rules) {
    if (r.matches(r.anchored ? path : name)) hit = r.negate ? null : r.source;
  }
  return hit;
}

/** Like {@link matchIgnore}, but for a path whose FOLDERS may carry the rule: tries the path and every ancestor, outermost first,
 *  and returns the source of the first rule that hits one of them, or null. `matchIgnore` knows only the exact path, so a rule
 *  `Archiv/` would not reach `Archiv/sub/a.md`.
 *
 *  Origin: `isException` of the `filename-sanitizer` plugin (lifted 2026-11-09). A negation is resolved per prefix, as in
 *  `matchIgnore`: `!Archiv/keep` frees the folder `Archiv/keep` itself, but an earlier hit on `Archiv` stays a hit for
 *  `Archiv/keep/x.md`. The caller parses once (`parsePatterns`) and may cache the rules; this function holds no state. */
export function matchIgnoreChain(rules: readonly IgnoreRule[], path: string): string | null {
  if (rules.length === 0) return null;
  const parts = normalizeFolderPath(path).split("/");
  if (parts[0] === "") return null;
  for (let i = 1; i <= parts.length; i++) {
    const hit = matchIgnore(rules, parts.slice(0, i).join("/"));
    if (hit !== null) return hit;
  }
  return null;
}

/** Whether a path is ignored when every level of it is judged on its own and a negation on a deeper level can free what a shallower
 *  level hit: the path and each ancestor, outermost first; on one level the LAST matching rule wins (`!` frees, anything else hits);
 *  the deepest level with a hit decides. The answer for `Archiv/keep.md` under `Archiv/` + `!Archiv/keep.md` is false, where
 *  {@link matchIgnoreChain} keeps the hit on `Archiv` ("an earlier hit stays a hit"). Use this one when a negation is meant to carve an
 *  exception out of an ignored folder (a gitignore without the "cannot re-include a file if its parent directory is excluded" rule);
 *  use `matchIgnoreChain` when a hit on a folder must stay final (and when the source of the rule is wanted: this returns a boolean).
 *
 *  Origin: `isPathExcluded` of the `ghostline` plugin (`src/core/exclusion.ts`); the differential test in `tests/ignore-levels.test.ts`
 *  holds this function to a verbatim copy of it on 348 (pattern set, path) pairs. The path is normalized like in `matchIgnoreChain`;
 *  an empty path or no rules ignore nothing. The caller parses once and may cache the rules; this function holds no state. */
export function isIgnoredByLevels(rules: readonly IgnoreRule[], path: string): boolean {
  const segs = normalizeFolderPath(path).split("/").filter((s) => s !== "");
  let ignored = false;
  for (let i = 1; i <= segs.length; i++) {
    const levelPath = segs.slice(0, i).join("/");
    const name = segs[i - 1] ?? "";
    let hit: IgnoreRule | null = null;
    for (const r of rules) if (r.matches(r.anchored ? levelPath : name)) hit = r;
    if (hit) ignored = !hit.negate;
  }
  return ignored;
}

/** One rule line (`.gitignore` style, see the header) that hits exactly this path and nothing else: rooted with a leading `/`,
 *  `*`, `?` and `\` masked, a leading `#` or `!` masked. Round trip: `matchIgnore(parsePatterns(line).rules, path)` is not
 *  null, and it is null for every other path.
 *
 *  Returns **null** when no line can say it, because `parsePatterns` trims a line and `matchIgnore` normalizes the path first
 *  (`normalizeFolderPath`): a path with white space at either edge, doubled or edge slashes, a line break, or an empty path.
 *  A line written anyway would hit a different path than the one asked for, silently, so the caller gets null and decides.
 *
 *  Origin: `exceptionLine` of the `filename-sanitizer` plugin (lifted 2026-11-09), which returned a line for every path. */
export function exactIgnoreLine(path: string): string | null {
  if (path === "" || normalizeFolderPath(path) !== path || /[\r\n]/.test(path)) return null;
  const escaped = path.replace(/[\\*?]/g, "\\$&").replace(/^([#!])/, "\\$1");
  return `/${escaped}`;
}
