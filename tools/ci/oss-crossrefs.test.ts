import { afterEach, describe, expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkCrossrefs } from './oss-crossrefs';

const dirs: string[] = [];

function write(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function gitAddAll(root: string): void {
  const init = Bun.spawnSync(['git', '-C', root, 'init', '-q'], { stdout: 'pipe', stderr: 'pipe' });
  if (init.exitCode !== 0) throw new Error(`git init failed: ${init.stderr.toString()}`);
  const add = Bun.spawnSync(['git', '-C', root, 'add', '-A'], { stdout: 'pipe', stderr: 'pipe' });
  if (add.exitCode !== 0) throw new Error(`git add failed: ${add.stderr.toString()}`);
}

function makeFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zplc-oss-crossrefs-'));
  dirs.push(dir);
  write(
    dir,
    'AGENTS.md',
    [
      '1. **Read first**: ok.',
      '2. **Follow the constitution**: ok.',
      '3. **Respect the layers**: ok.',
      '4. **Test first**: ok.',
      '5. **Documentation in two languages**: ok.',
      '6. **No new dependency**: ok.',
      '7. **Style**: ok.',
      '8. **Physical operations**: ok.',
    ].join('\n'),
  );
  write(
    dir,
    'specs/001-demo/spec.md',
    ['# Demo', '', '| D-01 | Sample decision |', '', '- **OSS-001** First requirement.', '- **OSS-002** Second requirement.'].join('\n'),
  );
  write(
    dir,
    'docs/docs/guide.md',
    'See `specs/001-demo/spec.md`, decision D-01, requirement OSS-001, and `AGENTS.md` rule 8 for physical operations.\n',
  );
  gitAddAll(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('OSS-005 cross-reference guard', () => {
  test('passes on the real repository', () => {
    expect(checkCrossrefs()).toEqual([]);
  });

  test('passes on a clean git-tracked fixture', () => {
    expect(checkCrossrefs(makeFixture())).toEqual([]);
  });

  test('fails when physical operations cite the wrong AGENTS.md guideline number', () => {
    const dir = makeFixture();
    write(dir, 'specs/001-demo/plan.md', 'No flash or force (AGENTS.md guideline 7).\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'agents-rule' && f.file === 'specs/001-demo/plan.md')).toBe(true);
  });

  test('fails when dependencies cite AGENTS.md rule 5', () => {
    const dir = makeFixture();
    write(dir, 'specs/001-demo/plan.md', 'Dependency justification (`AGENTS.md` rule 5).\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'agents-rule' && f.message.includes('rule 6'))).toBe(true);
  });

  test('catches AGENTS.md rule 5 when followed by constitution rule 8 (research.md:240 regression)', () => {
    const dir = makeFixture();
    write(dir, 'specs/011-demo/research.md', '### Dependency justification (`AGENTS.md` rule 5, constitution rule 8)\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'agents-rule' && f.message.includes('rule 6'))).toBe(true);
  });

  test('catches AGENTS.md guideline 4 when preceded by constitution rule 8 (plan-u2.md:1133 regression)', () => {
    const dir = makeFixture();
    write(
      dir,
      'specs/013-demo/plan-u2.md',
      '**Spec:** constitution rule 8 (docs follow the interface), `AGENTS.md` guideline 4 (both languages in parallel), spec 8.2 item 6.\n',
    );
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'agents-rule' && f.message.includes('rule 5'))).toBe(true);
  });

  test('fails when an unknown requirement ID is cited', () => {
    const dir = makeFixture();
    write(dir, 'docs/docs/guide.md', 'Covers OSS-999.\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'requirement-id' && f.message.includes('OSS-999'))).toBe(true);
  });

  test('fails when an unknown decision ID is cited', () => {
    const dir = makeFixture();
    write(dir, 'docs/docs/guide.md', 'Follows D-99.\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'decision-id' && f.message.includes('D-99'))).toBe(true);
  });

  test('fails when a cited repository path does not exist', () => {
    const dir = makeFixture();
    write(dir, 'docs/docs/guide.md', 'See `tools/ci/does-not-exist.ts`.\n');
    gitAddAll(dir);
    const findings = checkCrossrefs(dir);
    expect(findings.some((f) => f.rule === 'repo-path' && f.message.includes('tools/ci/does-not-exist.ts'))).toBe(true);
  });
});

describe('--root inside an ignored folder of a repository', () => {
  test('an ignored folder of a repository is checked, not skipped, and an empty root is reported', () => {
    const outer = mkdtempSync(join(tmpdir(), 'zplc-oss-ignored-'));
    dirs.push(outer);
    write(outer, '.gitignore', 'red/\n');
    gitAddAll(outer);
    const red = join(outer, 'red');
    const fixture = makeFixture();
    rmSync(join(fixture, '.git'), { recursive: true, force: true });
    cpSync(fixture, red, { recursive: true });
    write(red, 'specs/900-probe/spec.md', 'See [missing](missing.md).\n');
    expect(checkCrossrefs(red).length).toBeGreaterThan(0);
    expect(checkCrossrefs(join(outer, 'nothing')).length).toBeGreaterThan(0);
  });
});
