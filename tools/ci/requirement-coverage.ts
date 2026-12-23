// Which requirements of the 2.0 remediation have an executed check (spec section 8 gate 2, plan section 10).
//
//   bun tools/ci/requirement-coverage.ts                 counts per workstream and overall
//   bun tools/ci/requirement-coverage.ts --list          also the requirements without a passing check, with their titles
//   bun tools/ci/requirement-coverage.ts --groups        the owning packages with the most requirements still to cover (--top N; 20)
//   bun tools/ci/requirement-coverage.ts --json          everything as JSON
//   bun tools/ci/requirement-coverage.ts --write         rewrite tools/ci/requirement-evidence.json from the tracked tree
//   bun tools/ci/requirement-coverage.ts --check         CI: fail when that file is not what --write would produce, or when a
//                                                        requirement of specs 012 to 014 is not accounted for (FRZ-004, below)
//   bun tools/ci/requirement-coverage.ts --spec 012      the same report for spec 012, 013 or 014 alone (--list works)
//
// Specs 012 to 014 are the scope of 2.1.0. Each has its index (tools/ci/requirement-index-<spec>.json) and its evidence is
// scanned from the tree on each run; `--spec` only reports, and exits 0. What a person records about them, always with a note, is
// in tools/ci/requirement-evidence-<spec>.json, which --write never touches: a gate (a HIL run, a review, an act of the owner), a
// manual record, or a known limit. A requirement a gate holds is reported `pending`, with what the gate still asks for, never
// covered. An index marks a requirement `mapped: false` when the plan of milestones U0 and U1 does not deliver it (spec 013) or
// it has no plan (spec 014): with no check it is `pending` too. The `pending` column shows only when one can be pending.
//
// FRZ-004, part of --check: each requirement of those specs is in one of three states, and any other turns CI red.
//   covered       a check covers it, as below
//   open          a row of specs/014-zplc-2-1-release-quality/scope.md that is not done names it in its Spec column
//   known limit   its `limit` record quotes, in `test`, words of the Known limits of the release in CHANGELOG.md; the note says
//                 who took it as a limit. A limit closes nothing that a gate still holds
//
// A check names its requirement in its own metadata, so adding a check needs no edit to a registry:
//   conformance  the "requirement" of a conformance/**/*.expect.json (VF-002)
//   unit         the title of a describe, it or test of a test file that a CI job runs, e.g. describe('session store (IDE-008)')
//   unit         also the title of a describeCases table of packages/zplc-hil/tests, e.g. describeCases('HIL cases (HIL-001)', cases)
//   c-test       a comment of a firmware test file, e.g. /* ---- RT-017: resume continues the scan ---- */
//   py-test      a comment line of a Python file that a CI workflow command runs, e.g. # ---- HIL-015: what it proves ----
//                (the files come from the commands in .github/workflows: `python3 path.py` and `unittest discover -s DIR -p GLOB`)
//   journey      the `proves` and `partly` lists of a journey in packages/zplc-ide/scripts/journeys.ts
// A title with "stopgap" covers only a leg of the requirement, and so does a journey's `partly`.
// Records that a person writes (a manual run, a hardware record, or a note that says why a scanned check proves less)
// live in tools/ci/requirement-evidence.json with a "note" and survive --write; everything else there is scanned.
// A `decided` record is one of them: a requirement that a decision of the spec makes conditional, and whose default
// asks for no work (IO-016 under D-06's default B). It has its own column and is never counted as covered by a check.
// A `gate` record is one too: its note names the evidence that no test can give (a run on a physical board, a hardware
// record, a hosted CI run, a study with people, a decision of the owner). While a requirement has one it is at most partial,
// whatever its checks say, so that a new test that names it cannot turn it covered; --list prints the note.
//
// A requirement is covered when at least one of its checks is not partial and is not on the expected-failure list
// (tools/ci/expected-failures.json): with the CI rule that any other failure turns the job red, "not listed" is "passing".
// It is partial when it has checks but none of them qualifies (or a gate holds it), decided when its only record is a
// decision, and uncovered when it has none (a gate is not a check).
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { ID_PATTERN, validateIndex, type Requirement } from './generate-requirement-index';
import { TEST_FILE, type Inventory } from './test-inventory';
import { flattenConcatenations } from './source-text';

export type Kind = 'conformance' | 'unit' | 'journey' | 'c-test' | 'manual' | 'hardware' | 'py-test' | 'decided' | 'gate' | 'limit';
export interface Check {
  kind: Kind;
  /** Repository-relative file that holds the check (or, for manual and hardware, its record). */
  ref: string;
  /** The stable name of the check inside `ref`; the file must contain it. */
  test?: string;
  /** The check proves one leg of the requirement (a stopgap, a part of a journey). */
  partial?: boolean;
  /** Written by a person: why this record exists. Records without a note are regenerated by --write. */
  note?: string;
}
export type Evidence = Record<string, Check[]>;
export type State = 'covered' | 'partial' | 'decided' | 'uncovered';
export interface Counts {
  total: number;
  covered: number;
  partial: number;
  decided: number;
  uncovered: number;
}

export const KINDS: Kind[] = ['conformance', 'unit', 'journey', 'c-test', 'manual', 'hardware', 'py-test', 'decided', 'gate', 'limit'];
const CONFORMANCE_RUNNER = 'packages/zplc-ide/src/conformance/conformance.test.ts';
const JOURNEYS = 'packages/zplc-ide/scripts/journeys.ts';
const RUN_JOURNEYS = 'packages/zplc-ide/scripts/run-journeys.ts';
const ROOT = new URL('../../', import.meta.url);
export const EVIDENCE_FILE = new URL('tools/ci/requirement-evidence.json', ROOT);
const IDS = /\b[A-Z]{2,4}-[0-9]{3}\b/g;
const idsOf = (text: string) => [...new Set(text.match(IDS) ?? [])];

// ---------------------------------------------------------------------------------------------------------------------
// Finding checks
// ---------------------------------------------------------------------------------------------------------------------

export function conformanceChecks(path: string, text: string): Array<[string, Check]> {
  const { requirement, title } = JSON.parse(text) as { requirement?: unknown; title?: unknown };
  if (typeof requirement !== 'string' || !ID_PATTERN.test(requirement) || typeof title !== 'string')
    throw new Error(`${path}: an expectation needs a requirement like CMP-011 and a title`);
  return [[requirement, { kind: 'conformance', ref: path, test: `${requirement} ${title}` }]];
}

// itNative is the test of a file that needs the native runtime (src/cli/nativeRuntimeGuard.ts), and itWasm the one of a file
// that needs the WebAssembly runtime (src/cli/wasmModuleGuard.ts): each skips locally and fails in CI when what it needs is
// missing, so a title of either is a check that CI executes.
// ponytail: a regex over the source, not a parser. A call counts when it starts its line, so a test source held in a string
// (a fixture) is not mistaken for a test; a name built at run time (a template with ${}) and it.each names are not found.
const TITLE = /^[ \t]*(?:describe|describeCases|it|itNative|itWasm|test)(?:\.(?:only|concurrent))?\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/gm;

export function unitChecks(ref: string, source: string): Array<[string, Check]> {
  const found: Array<[string, Check]> = [];
  for (const [, , title = ''] of flattenConcatenations(source).matchAll(TITLE)) {
    if (title.includes('${')) continue;
    for (const id of idsOf(title))
      found.push([id, { kind: 'unit', ref, test: title, ...(/\bstopgap\b/i.test(title) && { partial: true }) }]);
  }
  return found;
}

export function cChecks(ref: string, text: string): Array<[string, Check]> {
  const found: Array<[string, Check]> = [];
  for (const line of text.split('\n')) {
    if (!/^\s*(\/\*|\*|\/\/)/.test(line)) continue;
    const comment = line
      .replace(/^\s*(\/\*+|\*+|\/\/)\s*/, '')
      .replace(/\s*\*\/\s*$/, '')
      .replace(/^-+\s*|\s*-+$/g, '')
      .replace(/^@\w+\s+/, '')
      .trim();
    for (const id of idsOf(comment)) found.push([id, { kind: 'c-test', ref, test: comment }]);
  }
  return found;
}

/** The `# ---- ID: what it proves ----` comment lines of a Python test, the convention of the C tests. */
export function pythonChecks(ref: string, text: string): Array<[string, Check]> {
  const found: Array<[string, Check]> = [];
  for (const [, comment = ''] of text.matchAll(/^[ \t]*#[ \t]*-{4}[ \t]*(.*?)[ \t]*-{4}[ \t]*$/gm)) {
    for (const id of idsOf(comment))
      found.push([id, { kind: 'py-test', ref, test: comment, ...(/\bstopgap\b/i.test(comment) && { partial: true }) }]);
  }
  return found;
}

/**
 * The Python files that a CI workflow command runs: `python3 [-B] <file>.py` (a job that checks the repository out under
 * zplc/ names it from there), and `python3 [-B] -m unittest discover -s <dir> -p <glob>` (the top level of <dir>).
 */
export function pythonFilesRunInCi(files: string[], workflows: string[]): Set<string> {
  const runs = new Set<string>();
  const text = workflows.join('\n');
  for (const [, file = ''] of text.matchAll(/python3?(?:\s+-[A-Za-z])*\s+((?:[\w.-]+\/)*[\w.-]+\.py)\b/g))
    runs.add(file.replace(/^zplc\//, ''));
  for (const [, dir = '', , glob = ''] of text.matchAll(/-m unittest discover\s+-s\s+(\S+)\s+-p\s+(['"]?)([^'"\s]+)\2/g)) {
    const pattern = new Bun.Glob(`${dir.replace(/\/$/, '')}/${glob}`);
    for (const file of files) if (pattern.match(file) && !file.slice(dir.length + 1).includes('/')) runs.add(file);
  }
  return new Set(files.filter((file) => runs.has(file)));
}

/** One journey declaration, on one line or laid out over several by a formatter, with either quote. */
export const JOURNEY_DECLARATION = /name: (['"])(.+?)\1,\s*example: (['"])[^'"]*\3,\s*proves: \[([^\]]*)\],\s*partly: \[([^\]]*)\]/g;

export function journeyChecks(ref: string, text: string): Array<[string, Check]> {
  const found: Array<[string, Check]> = [];
  for (const [, , name = '', , proves = '', partly = ''] of text.matchAll(JOURNEY_DECLARATION)) {
    for (const id of idsOf(proves)) found.push([id, { kind: 'journey', ref, test: name }]);
    for (const id of idsOf(partly)) found.push([id, { kind: 'journey', ref, test: name, partial: true }]);
  }
  return found;
}

/** The scanned checks of every tracked file that counts. */
export function scanFiles(
  files: string[],
  read: (file: string) => string,
  inventory: Inventory,
  prefixes?: Set<string>,
  pythonRuns: Set<string> = new Set(),
): Array<[string, Check]> {
  const rules = [...inventory.runs, ...inventory.notRunInCi].map((rule) => ({ glob: new Bun.Glob(rule.pattern), runs: 'job' in rule }));
  const runsInCi = (file: string) => rules.find(({ glob }) => glob.match(file))?.runs === true;
  const found: Array<[string, Check]> = [];
  for (const file of files) {
    if (/^conformance\/.*\.expect\.json$/.test(file)) found.push(...conformanceChecks(file, read(file)));
    else if (pythonRuns.has(file)) found.push(...pythonChecks(file, read(file)));
    else if (file === JOURNEYS) found.push(...journeyChecks(file, read(file)));
    else if (TEST_FILE.test(file) && runsInCi(file)) {
      if (/\.test\.(ts|tsx|mjs)$/.test(file)) found.push(...unitChecks(file, read(file)));
      else if (file.endsWith('.c')) found.push(...cChecks(file, read(file)));
    }
  }
  return prefixes ? found.filter(([id]) => prefixes.has(id.slice(0, id.indexOf('-')))) : found;
}

// ---------------------------------------------------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------------------------------------------------

const keyOf = (id: string, check: Check) => `${id}|${check.kind}|${check.ref}|${check.test ?? ''}`;

/** Scanned checks, with a hand-written record replacing the scanned one it names, and every other hand-written record kept. */
export function mergeEvidence(scanned: Array<[string, Check]>, hand: Evidence): Evidence {
  const written = new Set(Object.entries(hand).flatMap(([id, checks]) => checks.map((check) => keyOf(id, check))));
  const merged: Evidence = {};
  const seen = new Set<string>();
  const add = (id: string, check: Check) => {
    if (seen.has(keyOf(id, check))) return;
    seen.add(keyOf(id, check));
    (merged[id] ??= []).push(check);
  };
  for (const [id, check] of scanned) if (!written.has(keyOf(id, check))) add(id, check);
  for (const [id, checks] of Object.entries(hand)) for (const check of checks) add(id, check);
  return merged;
}

/** Hand-written records of a recorded evidence file: the ones that carry a note. */
export function handWritten(evidence: Evidence): Evidence {
  const kept: Evidence = {};
  for (const [id, checks] of Object.entries(evidence)) {
    const own = checks.filter((check) => check.note !== undefined);
    if (own.length > 0) kept[id] = own;
  }
  return kept;
}

/** Code-point order, so that the committed file does not depend on the locale of the machine that writes it. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** One check per line, requirements in the order of the index, so that a new check shows as one added line. */
export function serializeEvidence(evidence: Evidence, order: string[]): string {
  const rank = new Map(order.map((id, position) => [id, position]));
  const ids = Object.keys(evidence).sort((a, b) => (rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity) || compare(a, b));
  const byKind = (a: Check, b: Check) =>
    KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || compare(a.ref, b.ref) || compare(a.test ?? '', b.test ?? '');
  const entries = ids.map(
    (id) =>
      `  ${JSON.stringify(id)}: [\n${[...evidence[id]!]
        .sort(byKind)
        .map((check) => `    ${JSON.stringify(check)}`)
        .join(',\n')}\n  ]`,
  );
  return `{\n${entries.join(',\n')}\n}\n`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------------------------------------------------

/** `listed` holds the ids of the expected-failure list: "<file> > <describe> > <test>". */
export function isFailing(check: Check, listed: string[]): boolean {
  const file = check.kind === 'conformance' ? CONFORMANCE_RUNNER : check.ref;
  return listed.some((id) => {
    const [head, ...rest] = id.split(' > ');
    return head === file && check.test !== undefined && rest.includes(check.test);
  });
}

export function coverage(index: Array<Pick<Requirement, 'id' | 'workstream' | 'title'>>, evidence: Evidence, listed: string[]) {
  const known = new Set(index.map((entry) => entry.id));
  const errors = Object.keys(evidence)
    .filter((id) => !known.has(id))
    .map((id) => `evidence names ${id}, which is not in tools/ci/requirements-index.json`);
  const states = new Map<string, State>();
  const kinds = new Map<string, Kind[]>();
  /** Covered requirements that still have a check on the expected-failure list: covered, but not yet green. */
  const withFailures: string[] = [];
  /** Requirements held by a gate record or taken as a known limit: never covered, whatever their checks. */
  const gated: string[] = [];
  const empty = (): Counts => ({ total: 0, covered: 0, partial: 0, decided: 0, uncovered: 0 });
  const overall = empty();
  const byWorkstream: Record<string, Counts> = {};
  for (const { id, workstream } of index) {
    const all = evidence[id] ?? [];
    const checks = all.filter((check) => check.kind !== 'gate' && check.kind !== 'limit');
    if (checks.length < all.length) gated.push(id);
    const passing =
      checks.length < all.length ? [] : checks.filter((check) => check.kind !== 'decided' && !check.partial && !isFailing(check, listed));
    const decided = checks.some((check) => check.kind === 'decided');
    const state: State = passing.length > 0 ? 'covered' : decided ? 'decided' : checks.length > 0 ? 'partial' : 'uncovered';
    states.set(id, state);
    kinds.set(id, [...new Set(passing.map((check) => check.kind))]);
    if (state === 'covered' && checks.some((check) => isFailing(check, listed))) withFailures.push(id);
    for (const counts of [overall, (byWorkstream[workstream] ??= empty())]) {
      counts.total++;
      counts[state]++;
    }
  }
  return { overall, byWorkstream, states, kinds, withFailures, gated, errors };
}

/** Owning packages ranked by how many of their requirements have no passing complete check. */
export function groups(index: Requirement[], states: Map<string, State>) {
  const byPackage = new Map<
    string,
    { workPackage: string; phase: number | undefined; uncovered: string[]; partial: string[]; total: number }
  >();
  for (const { id, workPackage = 'none', phase } of index) {
    const group = byPackage.get(workPackage) ?? { workPackage, phase, uncovered: [], partial: [], total: 0 };
    group.total++;
    const state = states.get(id);
    if (state === 'uncovered') group.uncovered.push(id);
    if (state === 'partial') group.partial.push(id);
    byPackage.set(workPackage, group);
  }
  return [...byPackage.values()]
    .filter((group) => group.uncovered.length + group.partial.length > 0)
    .sort(
      (a, b) =>
        b.uncovered.length + b.partial.length - (a.uncovered.length + a.partial.length) ||
        a.workPackage.localeCompare(b.workPackage, 'en', { numeric: true }),
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// The scope of 2.1.0 (FRZ-004)
// ---------------------------------------------------------------------------------------------------------------------

const SCOPE_FILE = 'specs/014-zplc-2-1-release-quality/scope.md';
export interface ScopeRow {
  item: string;
  state: string;
  done: boolean;
  blockedBy: string;
  /** The requirements its Spec column names, as "012 VIS-014". */
  requirements: string[];
}

/** "012 VIS-014, LNK-001..002; plan-vis C8" is 012 VIS-014, 012 LNK-001 and 012 LNK-002; a plan task is not a requirement. */
function requirementsOf(specCell: string): string[] {
  return specCell.split(';').flatMap((group) => {
    const [, spec, list = ''] = /^\s*(01[234]) (.+)$/.exec(group) ?? [];
    return list.split(',').flatMap((token) => {
      const [, prefix, from = '', to = from] = /^([A-Z]{3})-(\d{3})(?:\.\.(\d{3}))?$/.exec(token.trim()) ?? [];
      if (prefix === undefined) return [];
      const count = Number(to) - Number(from) + 1;
      return Array.from({ length: count }, (_, i) => `${spec} ${prefix}-${String(Number(from) + i).padStart(3, '0')}`);
    });
  });
}

/** The rows of the one table of scope.md; tools/ci/scope-list.test.ts holds its form. */
export function scopeRows(markdown: string): ScopeRow[] {
  const [, , ...body] = markdown.split('\n').filter((line) => line.startsWith('|'));
  return body.map((line) => {
    const cells = line.slice(1, -1).split('|');
    const [item = '', spec = '', state = '', blockedBy = ''] = cells.map((cell) => cell.trim());
    return { item, state, done: state.startsWith('done'), blockedBy, requirements: requirementsOf(spec) };
  });
}

/** An open row says who or what blocks it (FRZ-001): "none" is only for a row that is done. */
export function rowsWithoutBlocker(rows: ScopeRow[]): string[] {
  return rows
    .filter((row) => !row.done && /^(none\b|$)/i.test(row.blockedBy))
    .map(
      (row) =>
        `the row "${row.item}" is ${row.state} and its "Blocked by" names nobody: write in ${SCOPE_FILE} who or what it waits for, or ` +
        `close it with its commit`,
    );
}

/** What is wrong with the words a limit quotes, or nothing: they are a sentence a reader finds once, not a word that is in any text. */
function limitProblem(quoted: string, limits: string): string | undefined {
  if (quoted.length < 20) return 'must be at least 20 characters of the sentence that tells it';
  if (/^evidence:/i.test(quoted)) return 'must be the sentence that tells the limit, not its evidence';
  if (limits.split(quoted).length !== 2) return 'must stand exactly once in the Known limits of CHANGELOG.md';
  return undefined;
}

/** The Known limits of the release being made: under Unreleased until the cut, under 2.1.0 after it. */
export function releaseLimits(changelog: string): string {
  return changelog
    .split(/^## /m)
    .filter((section) => /^(Unreleased\n|2\.1\.0 )/.test(section))
    .flatMap((section) => section.split(/^### /m).filter((part) => part.startsWith('Known limits\n')))
    .join('\n');
}

/** Finds each requirement that is neither covered, open in a row of scope.md nor a known limit, and says what to do about it. */
export function scopeGate(
  spec: string,
  index: Array<Pick<Requirement, 'id' | 'workstream' | 'title'>>,
  evidence: Evidence,
  listed: string[],
  scope: ScopeRow[],
  limits: string,
) {
  const { states } = coverage(index, evidence, listed);
  const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
  const record = `tools/ci/requirement-evidence-${spec}.json`;
  const known = new Set(index.map((entry) => entry.id));
  // a scanned test may name an id of another spec with the same prefix; what a person recorded here may not
  const problems = Object.entries(evidence)
    .filter(([id, checks]) => !known.has(id) && checks.some((check) => check.note !== undefined))
    .map(([id]) => `${record} names ${id}, which spec ${spec} does not have: correct the id or take the record out`);
  /** The open rows that name each requirement. */
  const rows = new Map<string, string[]>();
  const counts = { covered: 0, open: 0, limits: 0 };
  for (const { id, title } of index) {
    const checks = evidence[id] ?? [];
    const recordedLimits = checks.filter((check) => check.kind === 'limit');
    for (const { test = '' } of recordedLimits) {
      const problem = limitProblem(flat(test), flat(limits));
      if (problem)
        problems.push(
          `${id} (spec ${spec}) is recorded as a known limit, and what its record quotes, "${flat(test)}", ${problem}: write the limit ` +
            `there in words for a user, and quote them in the "test" of its record in ${record}`,
        );
    }
    const named = scope.filter((entry) => entry.requirements.includes(`${spec} ${id}`));
    const open = named.filter((entry) => !entry.done).map((entry) => entry.item);
    rows.set(id, open);
    const gates = checks.filter((check) => check.kind === 'gate');
    if (states.get(id) === 'covered') counts.covered++;
    else if (gates.length === 0 && recordedLimits.length > 0) counts.limits++;
    else if (open.length > 0) counts.open++;
    else {
      const items = named.map((entry) => entry.item).join('; ');
      const where = items ? `only done rows of ${SCOPE_FILE} name it (${items})` : `no row of ${SCOPE_FILE} names it`;
      const heldBy = gates.map((gate) => ` It is held by: ${gate.note}`).join('');
      const todo =
        recordedLimits.length > 0
          ? `It is already recorded as a known limit; a limit closes nothing while a gate stands: remove the gate or give it a row.`
          : `Do one of three: cover it (a test title that names ${id}, and no gate left in ${record}); or put "${spec} ${id}" in the ` +
            `Spec column of the row that holds its work, with a state that is not done and who or what blocks it; or, when the owner ` +
            `takes it as a known limit, tell it under Known limits in CHANGELOG.md and record it with "kind": "limit" in ${record}`;
      problems.push(`${id} (spec ${spec}) is not covered by a check, and ${where}: "${title}"${heldBy} ${todo}`);
    }
  }
  return { problems, rows, counts };
}

// ---------------------------------------------------------------------------------------------------------------------
// The tracked tree
// ---------------------------------------------------------------------------------------------------------------------

const INDEX_011 = 'tools/ci/requirements-index.json';
const INDEX_012 = 'tools/ci/requirement-index-012.json';
const INDEX_013 = 'tools/ci/requirement-index-013.json';
const INDEX_014 = 'tools/ci/requirement-index-014.json';
/** What a person recorded for a spec of 2.1.0, by its index: hand-written records only. */
const RELEASE_RECORDS: Record<string, string> = {
  [INDEX_012]: 'tools/ci/requirement-evidence-012.json',
  [INDEX_013]: 'tools/ci/requirement-evidence-013.json',
  [INDEX_014]: 'tools/ci/requirement-evidence-014.json',
};
/** The specs of 2.1.0, reported alone and held by the scope gate: the number given to --spec, and its index. */
const RELEASE_INDEX: Record<string, string> = { '012': INDEX_012, '013': INDEX_013, '014': INDEX_014 };

function load(indexFile = INDEX_011) {
  const read = (file: string) => readFileSync(new URL(file, ROOT), 'utf8');
  const tracked = Bun.spawnSync(['git', 'ls-files'], { cwd: ROOT.pathname });
  if (tracked.exitCode !== 0) throw new Error(`git ls-files failed: ${tracked.stderr.toString()}`);
  const files = tracked.stdout.toString().split('\n').filter(Boolean);
  const index = JSON.parse(read(indexFile)) as Requirement[];
  const indexErrors = validateIndex(index);
  if (indexErrors.length > 0) throw new Error(`${indexFile} is not well formed: ${indexErrors[0]}`);
  const inventory = JSON.parse(read('tools/ci/test-inventory.json')) as Inventory;
  const entries = JSON.parse(read('tools/ci/expected-failures.json')) as Array<{ test: string }>;
  const gaps = /KNOWN_GAPS[^=]*=\s*\{([^}]*)\}/.exec(read(RUN_JOURNEYS))?.[1] ?? '';
  const knownGaps = [...gaps.matchAll(/(['"])(.+?)\1\s*:/g)].map((match) => `${JOURNEYS} > ${match[2]}`);
  const recorded = indexFile === INDEX_011 ? (JSON.parse(read('tools/ci/requirement-evidence.json')) as Evidence) : {};
  const prefixes = new Set(index.map((entry) => entry.workstream));
  const workflows = files.filter((file) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file)).map(read);
  const records = RELEASE_RECORDS[indexFile];
  const hand = handWritten(records ? (JSON.parse(read(records)) as Evidence) : recorded);
  const evidence = mergeEvidence(scanFiles(files, read, inventory, prefixes, pythonFilesRunInCi(files, workflows)), hand);
  // a later spec may continue the numbering of a workstream of spec 011 (LNG-029 and LNG-030 of spec 014 follow LNG-028): its ids
  // match the prefixes of spec 011, but they are that spec's requirements, which its own report counts
  if (indexFile === INDEX_011) {
    const own = new Set(index.map((entry) => entry.id));
    for (const other of Object.values(RELEASE_INDEX))
      for (const { id } of JSON.parse(read(other)) as Requirement[]) if (!own.has(id)) delete evidence[id];
  }
  return { index, evidence, recorded, listed: [...entries.map((entry) => entry.test), ...knownGaps] };
}

/** The scope gate of one spec, on the tree. */
function scopeOf(spec: string, { index, evidence, listed } = load(RELEASE_INDEX[spec])) {
  const read = (file: string) => readFileSync(new URL(file, ROOT), 'utf8');
  return scopeGate(spec, index, evidence, listed, scopeRows(read(SCOPE_FILE)), releaseLimits(read('CHANGELOG.md')));
}

/** For the CI summary: the counts, the errors that must turn a job red, and the line to print. */
export function progress() {
  const { index, evidence, listed } = load();
  const { overall, gated, errors } = coverage(index, evidence, listed);
  return {
    overall,
    errors,
    line: `requirements: ${
      overall.covered
    } of ${overall.total} covered by an executed check, ${overall.partial} partial, ${overall.decided} decided, ${
      overall.uncovered
    } uncovered, ${gated.length} gated on evidence no test gives`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------------------------------------------------

const pad = (value: string | number, width: number) => String(value).padStart(width);
const row = (name: string, counts: Counts) =>
  `${name.padEnd(8)}${pad(counts.covered, 5)} /${pad(counts.total, 4)}${pad(counts.partial, 9)}${pad(counts.decided, 9)}${pad(
    counts.uncovered,
    11,
  )}`;

/**
 * The report of a spec of 2.1.0: the table of spec 011, then with `list` every requirement that has no passing complete check,
 * with the notes that hold it and the open rows of scope.md that name it. A requirement is `pending` when no plan maps it and it
 * has no check, when a gate holds it, and when it is a known limit. It counts in the pending column alone, and the column is
 * printed only when a requirement can be pending.
 */
export function reportOnlyLines(
  index: Array<Pick<Requirement, 'id' | 'workstream' | 'title' | 'mapped'>>,
  evidence: Evidence,
  listed: string[],
  list: boolean,
  rows = new Map<string, string[]>(),
): string[] {
  const { states, gated } = coverage(index, evidence, listed);
  const isPending = (entry: (typeof index)[number]) =>
    gated.includes(entry.id) || (entry.mapped === false && states.get(entry.id) === 'uncovered');
  const hasPending = gated.length > 0 || index.some((entry) => entry.mapped !== undefined);
  const empty = () => ({ total: 0, covered: 0, partial: 0, decided: 0, uncovered: 0, pending: 0 });
  const overall = empty();
  const byWorkstream: Record<string, ReturnType<typeof empty>> = {};
  for (const entry of index)
    for (const counts of [overall, (byWorkstream[entry.workstream] ??= empty())]) {
      counts.total++;
      counts[isPending(entry) ? 'pending' : states.get(entry.id)!]++;
    }
  const line = (name: string, counts: ReturnType<typeof empty>) => row(name, counts) + (hasPending ? pad(counts.pending, 9) : '');
  const heading = `${''.padEnd(8)}${'covered'.padStart(10)}${'partial'.padStart(9)}${'decided'.padStart(9)}${'uncovered'.padStart(11)}`;
  const lines = [heading + (hasPending ? 'pending'.padStart(9) : '')];
  for (const [workstream, counts] of Object.entries(byWorkstream)) lines.push(line(workstream, counts));
  lines.push(line('overall', overall));
  if (list)
    for (const entry of index) {
      if (states.get(entry.id) === 'covered') continue;
      const held = (evidence[entry.id] ?? []).filter((check) => check.kind === 'gate' || check.kind === 'limit');
      const isLimit = held.length > 0 && held.every((check) => check.kind === 'limit');
      lines.push(`  ${entry.id} ${isLimit ? 'known limit' : isPending(entry) ? 'pending' : states.get(entry.id)}: ${entry.title}`);
      for (const { kind, note } of held) lines.push(`        ${kind}: ${note}`);
      for (const item of rows.get(entry.id) ?? []) lines.push(`        row: ${item}`);
    }
  return lines;
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      list: { type: 'boolean', default: false },
      groups: { type: 'boolean', default: false },
      top: { type: 'string', default: '20' },
      json: { type: 'boolean', default: false },
      write: { type: 'boolean', default: false },
      check: { type: 'boolean', default: false },
      spec: { type: 'string' },
    },
  });
  if (values.spec !== undefined && !(values.spec in RELEASE_INDEX)) {
    console.error(`requirement-coverage: --spec knows only 012, 013 and 014, not ${values.spec}`);
    process.exit(1);
  }
  const loaded = load(values.spec === undefined ? INDEX_011 : RELEASE_INDEX[values.spec]);
  const { index, evidence, listed, recorded } = loaded;
  const order = index.map((entry) => entry.id);
  const wanted = serializeEvidence(evidence, order);
  const { overall, byWorkstream, states, kinds, withFailures, gated, errors } = coverage(index, evidence, listed);
  const behind = serializeEvidence(recorded, order) !== wanted;

  if (values.spec !== undefined) {
    console.log(`spec ${values.spec} (a report; --check fails when a requirement is neither covered, open nor a known limit)`);
    for (const line of reportOnlyLines(index, evidence, listed, values.list, scopeOf(values.spec, loaded).rows)) console.log(line);
    process.exit(0);
  }
  if (values.write) {
    writeFileSync(EVIDENCE_FILE, wanted);
    console.log(
      `requirement-coverage: wrote ${Object.values(evidence).reduce(
        (sum, checks) => sum + checks.length,
        0,
      )} checks for ${Object.keys(evidence).length} requirements ` + `to tools/ci/requirement-evidence.json`,
    );
  } else if (values.check) {
    if (behind)
      errors.push(
        'tools/ci/requirement-evidence.json is not what the tree generates; regenerate it with: bun tools/ci/requirement-coverage.ts ' +
          '--write',
      );
    if (errors.length === 0)
      console.log(
        `requirement-coverage: ${
          overall.covered
        } of ${overall.total} requirements covered, ${overall.partial} partial, ${overall.decided} decided, ${
          overall.uncovered
        } uncovered, ${gated.length} gated`,
      );
    errors.push(...rowsWithoutBlocker(scopeRows(readFileSync(new URL(SCOPE_FILE, ROOT), 'utf8'))));
    for (const spec of Object.keys(RELEASE_INDEX).sort()) {
      const { problems, counts } = scopeOf(spec);
      errors.push(...problems);
      if (problems.length === 0)
        console.log(`scope of 2.1.0: spec ${spec}: ${counts.covered} covered, ${counts.open} open, ${counts.limits} known limits`);
    }
  } else if (values.json) {
    const requirements = index.map((entry) => ({
      ...entry,
      state: states.get(entry.id),
      coveredBy: kinds.get(entry.id),
      checks: evidence[entry.id] ?? [],
    }));
    console.log(JSON.stringify({ overall, byWorkstream, withFailures, gated, requirements, errors }, null, 2));
  } else {
    console.log(`${''.padEnd(8)}${'covered'.padStart(10)}${'partial'.padStart(9)}${'decided'.padStart(9)}${'uncovered'.padStart(11)}`);
    for (const workstream of new Set(index.map((entry) => entry.workstream))) console.log(row(workstream, byWorkstream[workstream]!));
    console.log(row('overall', overall));
    const byKind = KINDS.filter((kind) => kind !== 'decided' && kind !== 'gate')
      .map((kind) => `${kind} ${[...kinds.values()].filter((list) => list.includes(kind)).length}`)
      .join(', ');
    console.log(`\ncovered by (a requirement with several kinds counts under each): ${byKind}`);
    console.log(`covered, but with a check still on the expected-failure list: ${withFailures.length}`);
    console.log(`gated on evidence no test gives (counted as partial or uncovered; --list names what each still needs): ${gated.length}`);
    if (values.list) {
      for (const workstream of new Set(index.map((entry) => entry.workstream))) {
        const open = index.filter((entry) => entry.workstream === workstream && states.get(entry.id) !== 'covered');
        if (open.length === 0) continue;
        console.log(`\n${workstream}`);
        const mark = (id: string) =>
          gated.includes(id) ? '!' : states.get(id) === 'partial' ? '*' : states.get(id) === 'decided' ? '=' : ' ';
        for (const entry of open) {
          console.log(`  ${entry.id}${mark(entry.id)} ${entry.title}`);
          for (const gate of (evidence[entry.id] ?? []).filter((check) => check.kind === 'gate')) console.log(`        gate: ${gate.note}`);
        }
      }
      console.log('\n* has checks, none of them a passing complete one (a stopgap, or listed as an expected failure)');
      console.log('= decided: a decision of the spec makes it conditional and its default asks for no work; not covered by a check');
      console.log(
        '! gated: it needs evidence that no test can give, named under it; never covered while the gate stands, whatever its checks',
      );
    }
    if (values.groups) {
      console.log('\nowning package  phase  uncovered  partial  total');
      for (const group of groups(index, states).slice(0, Number(values.top))) {
        console.log(
          `${group.workPackage.padEnd(14)}${pad(group.phase ?? '-', 6)}${pad(
            group.uncovered.length,
            11,
          )}${pad(group.partial.length, 9)}${pad(group.total, 7)}`,
        );
      }
    }
    if (behind) console.log('\nnote: tools/ci/requirement-evidence.json is behind the tree; regenerate it with --write');
  }
  if (errors.length > 0) {
    console.error(errors.map((message) => `requirement-coverage: ${message}`).join('\n'));
    process.exit(1);
  }
}
