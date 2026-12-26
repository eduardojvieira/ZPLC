// The rule for the two records of what the compiler makes of the programs of the repository: only a program that changed is recorded again.
// The compiler of these tests is a function (it takes the comments out and adds its version), so they need no build.
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { ALLOWED_FILE, RECORDS, checkRecords, readAllowed, sourceOf, type Allowed } from './reference-records';

const [GOLDEN, IDENTITY] = RECORDS;
const PROGRAM = 'packages/zplc-ide/projects/a/src/A.st';
const OTHER = 'packages/zplc-ide/projects/b/src/B.st';
const LADDER = 'packages/zplc-ide/projects/a/src/A.ld.json';

let root = '';
let compiler = 'v1';
/** `v1, wrong for 2` is v1 for every program that has no 2. */
const made = (version: string, key: string, at: string): Promise<unknown> => {
  const file = join(at, key.startsWith('projects/') ? `packages/zplc-ide/${key}/src/${key.slice(-1).toUpperCase()}.st` : key);
  if (!existsSync(file)) return Promise.resolve(undefined);
  const code = readFileSync(file, 'utf8')
    .replace(/\(\*[^]*?\*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Promise.resolve(`${code.includes('2') ? version : version.split(',')[0]}:${code}`);
};
const make = (key: string, at: string) => made(compiler, key, at);
const git = (...args: string[]): string => {
  const run = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8' });
  expect([args[0], run.status, run.status === 0 ? '' : run.stderr]).toEqual([args[0], 0, '']);
  return run.stdout.trim();
};
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const save = () => {
  git('add', '-A');
  git('commit', '-qm', 'x', '--allow-empty');
  return git('rev-parse', 'HEAD');
};
/** What the recorders of the two tests do: every entry is what the compiler makes now. */
const record = async () => {
  const entries = async (keys: string[]) => {
    const made: Record<string, unknown> = {};
    for (const key of keys) {
      const value = await make(key, root);
      if (value !== undefined) made[key] = value;
    }
    return JSON.stringify(made);
  };
  write(GOLDEN, await entries([LADDER]));
  write(IDENTITY, await entries(['projects/a', 'projects/b', 'projects/c']));
};
const identityNow = () => JSON.parse(readFileSync(join(root, IDENTITY), 'utf8')) as Record<string, unknown>;
const setEntry = (key: string, value: unknown) => write(IDENTITY, JSON.stringify({ ...identityNow(), [key]: value }));
const check = async (before: string, allowed: readonly Allowed[] = []) => {
  const [golden, identity] = await checkRecords(before, root, make, allowed);
  return { golden: golden!, identity: identity!, refused: [...golden!.refused, ...identity!.refused].map(({ key }) => key).sort() };
};

let base = '';
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'reference-records-'));
  compiler = 'v1';
  git('init', '-q', '-b', 'main');
  write(PROGRAM, 'X := 1;');
  write('packages/zplc-ide/projects/a/zplc.json', '{}');
  write(OTHER, 'Y := 1;');
  write('packages/zplc-ide/projects/b/zplc.json', '{}');
  write(LADDER, 'rung');
  await record();
  base = save();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('an entry is accepted', () => {
  it('when its program changed: the old program still gives the old entry', async () => {
    write(PROGRAM, 'X := 2;');
    write(LADDER, 'rung 2');
    await record();
    save();
    const { golden, identity, refused } = await check(base);
    expect([golden.recorded, identity.recorded, refused]).toEqual([[LADDER], ['projects/a'], []]);
  });

  it('when its program is new or gone', async () => {
    write('packages/zplc-ide/projects/c/src/C.st', 'Z := 1;');
    write('packages/zplc-ide/projects/c/zplc.json', '{}');
    rmSync(join(root, 'packages/zplc-ide/projects/b'), { recursive: true });
    await record();
    save();
    const { identity, refused } = await check(base);
    expect([identity.added, identity.removed, refused]).toEqual([['projects/c'], ['projects/b'], []]);
  });

  it('before the commit too: the records of the working folder are the ones that are read', async () => {
    write(PROGRAM, 'X := 2;');
    await record();
    expect((await check(base)).identity.recorded).toEqual(['projects/a']);
  });
});

describe('an entry is refused', () => {
  const touches: Array<[string, () => void]> = [
    ['nothing of its project changed', () => undefined],
    ['only a comment changed', () => write(PROGRAM, 'X := 1; (* why *)')],
    ['only the line ends changed', () => write(PROGRAM, 'X :=\r\n1;')],
    ['only the mode of the file changed', () => chmodSync(join(root, PROGRAM), 0o755)],
    ['a file that no build reads was added', () => write('packages/zplc-ide/projects/a/src/notes.txt', 'x')],
    ['its program changed as well', () => write(PROGRAM, 'X := 2;')],
  ];
  for (const [what, touch] of touches)
    it(`when the compiler gives another result and ${what}`, async () => {
      touch();
      compiler = 'v2';
      setEntry('projects/a', await make('projects/a', root));
      save();
      const { identity, refused } = await check(base);
      expect(refused).toEqual(['projects/a']);
      expect(identity.refused[0]!.why).toContain('the old program does not give the old entry');
    });

  it('when the program changed long before, and the compiler since: the start is an old commit', async () => {
    write(PROGRAM, 'X := 2;');
    await record();
    save();
    compiler = 'v2';
    await record();
    save();
    expect((await check(base)).refused).toEqual([LADDER, 'projects/a', 'projects/b'].sort());
  });

  it('when it is not what the compiler makes now, of a program that is the same or a new one', async () => {
    setEntry('projects/b', 'another');
    write('packages/zplc-ide/projects/c/src/C.st', 'Z := 1;');
    write('packages/zplc-ide/projects/c/zplc.json', '{}');
    setEntry('projects/c', 'another');
    save();
    expect((await check(base)).refused).toEqual(['projects/b', 'projects/c']);
  });

  it('when its program was renamed or removed, and the compiler gives another result for what it was', async () => {
    rmSync(join(root, 'packages/zplc-ide/projects/a/src/A.st')); // the project is renamed from a to c
    rmSync(join(root, 'packages/zplc-ide/projects/a/zplc.json'));
    write('packages/zplc-ide/projects/c/src/C.st', 'X := 1;');
    write('packages/zplc-ide/projects/c/zplc.json', '{}');
    await record();
    const now = identityNow();
    save();
    expect((await check(base)).identity).toMatchObject({ added: ['projects/c'], removed: ['projects/a'], refused: [] });
    compiler = 'v2';
    write(IDENTITY, JSON.stringify({ ...now, 'projects/c': 'v2:X := 1;' }));
    save();
    const { identity } = await check(base);
    expect(identity.removed).toEqual([]);
    expect(identity.refused.map(({ key }) => key)).toEqual(['projects/a']);
    expect(identity.refused[0]!.why).toContain('the old program does not give the old entry');
  });

  it('when it is a fixture, when its program had no entry, and when the entry went and its program did not', async () => {
    setEntry('fixture/ld/TON', 'x');
    write('packages/zplc-ide/projects/d/src/D.st', 'W := 1;');
    write('packages/zplc-ide/projects/d/zplc.json', '{}');
    const start = save();
    const { 'projects/b': _, ...rest } = identityNow();
    write(IDENTITY, JSON.stringify({ ...rest, 'fixture/ld/TON': 'y', 'projects/d': 'v1:W := 1;' }));
    save();
    expect((await check(start)).refused).toEqual(['fixture/ld/TON', 'projects/b', 'projects/d']);
  });
});

describe('a change of the compiler that only shows in the new form of a program', () => {
  it('is told by the entry: the compiler of then gives another result for the program of now', async () => {
    write('packages/zplc-ide/projects/c/src/C.st', 'Z := 1;');
    write('packages/zplc-ide/projects/c/zplc.json', '{}');
    write(PROGRAM, 'X := 2;');
    write(OTHER, 'Y := 3;');
    compiler = 'v1, wrong for 2';
    await record();
    save();
    const asked: string[] = [];
    const [, identity] = await checkRecords(base, root, make, [], (commit) => {
      asked.push(commit);
      return Promise.resolve((key: string, at: string) => {
        if (key === 'projects/c') throw new Error('it has no such function yet');
        return made('v1', key, at);
      });
    });
    expect(identity).toMatchObject({ recorded: ['projects/a', 'projects/b'], added: ['projects/c'], refused: [] });
    expect([identity!.dependent, identity!.compilerFiles]).toEqual([['projects/a', 'projects/c'], []]);
    expect(asked).toEqual([base]); // once, and only for a record with entries to look at
  });

  it('is told by the files of the compiler when the compiler of then cannot be built', async () => {
    write('packages/zplc-compiler/src/codegen.ts', 'v1');
    const start = save();
    write(PROGRAM, 'X := 2;');
    await record();
    expect((await check(start)).identity.compilerFiles).toEqual([]);
    write('packages/zplc-compiler/src/codegen.ts', 'v1 with another way for the number 2');
    write('packages/zplc-compiler/src/codegen.test.ts', 'a test is not the compiler');
    write('packages/zplc-ide/src/catalog/stdFunctions.ts', 'the translators read it');
    save();
    const { golden, identity } = await check(start);
    expect(identity.compilerFiles).toEqual(['packages/zplc-compiler/src/codegen.ts', 'packages/zplc-ide/src/catalog/stdFunctions.ts']);
    expect(identity.dependent).toEqual([]);
    expect(golden.compilerFiles).toEqual([]); // nothing was recorded there: its test covers every entry
  });
});

describe('a record that was allowed as a whole', () => {
  const permission = (): Allowed => ({
    record: IDENTITY,
    sha256: createHash('sha256')
      .update(readFileSync(join(root, IDENTITY)))
      .digest('hex'),
    reason: 'the owner',
  });

  it('is refused without the written permission, and accepted with that of exactly this content', async () => {
    compiler = 'v2';
    await record();
    const format = save();
    expect((await check(base)).refused).toEqual([LADDER, 'projects/a', 'projects/b'].sort());
    const { identity, refused } = await check(base, [permission()]);
    expect([identity.allowed, identity.start, refused]).toEqual(['the owner', format, [LADDER]]); // of one record, not of both
    expect(identity.unchecked).toEqual(['projects/a', 'projects/b']); // what the permission covers is told
    expect((await check(base, [{ ...permission(), sha256: '0'.repeat(64) }])).refused.length).toBe(3);
  });

  it('is the start for the entries that are recorded after it', async () => {
    compiler = 'v2';
    await record();
    save();
    const allowed = [permission()];
    write(PROGRAM, 'X := 2;');
    setEntry('projects/a', await make('projects/a', root));
    save();
    expect((await check(base, allowed)).identity).toMatchObject({ recorded: ['projects/a'], refused: [] });
    setEntry('projects/b', 'another');
    save();
    expect((await check(base, allowed)).identity.refused.map(({ key }) => key)).toEqual(['projects/b']);
  });

  it('needs a known record, the hash of its content and a reason that names the decision of the owner', () => {
    const read = (states: unknown) => {
      write(ALLOWED_FILE, JSON.stringify({ note: 'x', states }));
      return readAllowed(root);
    };
    const good = { record: IDENTITY, sha256: 'a'.repeat(64), reason: 'the format of the file changed (owner, 2026-12-25)' };
    expect(read([good])).toEqual([good]);
    expect(() => read([{ ...good, record: 'other.json' }])).toThrow('record');
    expect(() => read([{ ...good, sha256: '*' }])).toThrow('sha256');
    for (const reason of ['because', '(owner, 2026-99-99)', '(owner, 2026-02-30)', '(owner)'])
      expect(() => read([{ ...good, reason }])).toThrow('the day of the decision');
  });
});

describe('the start of the comparison', () => {
  it('is the commit that made the record, when the base is older than the record', async () => {
    rmSync(join(root, 'packages'), { recursive: true });
    write('readme', 'x');
    const old = save();
    write(PROGRAM, 'X := 1;');
    write(LADDER, 'rung');
    await record();
    const made = save();
    write(PROGRAM, 'X := 2;');
    await record();
    save();
    expect((await check(old)).identity).toMatchObject({ start: made, recorded: ['projects/a'], refused: [] });
  });

  it('is the merge base: what the other branch recorded since is not of this one', async () => {
    git('checkout', '-q', '-b', 'theirs');
    write(OTHER, 'Y := 2;');
    await record();
    const theirs = save();
    git('checkout', '-q', '-b', 'mine', base);
    write(PROGRAM, 'X := 2;');
    await record();
    save();
    expect((await check(theirs)).identity).toMatchObject({ start: base, recorded: ['projects/a'], refused: [] });
    let message = '';
    await checkRecords('no-such-commit', root, make, []).catch((error: Error) => (message = error.message));
    expect(message).toContain('no-such-commit');
  });
});

describe('the files of an entry', () => {
  it('are its project, the folder of its lesson, or its own folder; a fixture has none', () => {
    expect(sourceOf('projects/a')).toEqual({ folder: 'packages/zplc-ide/projects/a', file: 'packages/zplc-ide/projects/a/zplc.json' });
    expect(sourceOf(LADDER)).toEqual({ folder: 'packages/zplc-ide/projects/a', file: LADDER });
    const figure = 'packages/zplc-ide/lessons/x/reading/y.ld.json';
    expect(sourceOf(figure)).toEqual({ folder: 'packages/zplc-ide/lessons/x', file: figure });
    expect(sourceOf('conformance/lng/x.il')).toEqual({ folder: 'conformance/lng', file: 'conformance/lng/x.il' });
    expect(sourceOf('fixture/ld/TON')).toBeUndefined();
  });
});
