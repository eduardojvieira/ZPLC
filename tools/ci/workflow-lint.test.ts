// The workflow lint over small workflows written here, never over .github/workflows: the lint reads those in CI.
import { describe, expect, it } from 'bun:test';

import { SHARDS } from './test-shards';
import { IDE_BUILD_NODE_OPTIONS, lintWorkflows } from './workflow-lint';

const MATRIX = `[${Array.from({ length: SHARDS }, (_, index) => index + 1).join(', ')}]`;
const shardJob = (id: string) => `  ${id}:
    runs-on: ubuntu-latest
    timeout-minutes: 50
    strategy:
      fail-fast: false
      matrix:
        shard: ${MATRIX}
    steps:
      - name: Select the test files of the shard
        run: bun tools/ci/test-shards.ts env "\${{ matrix.shard }}" | tee -a "\${GITHUB_ENV}"
      - name: Test the IDE
        run: |
          read -ra files <<< "\${ZPLC_IDE_SHARD_FILES:?}"
          bun run test:ide -- "\${files[@]}"
`;

const journeyJob = `  desktop-platforms:
    runs-on: ubuntu-latest
    timeout-minutes: 45
    strategy:
      fail-fast: false
      matrix:
        include:
          - { name: A, runner: a, shard: 1, shards: 2 }
          - { name: A, runner: a, shard: 2, shards: 2 }
          - { name: B, runner: b, shard: 1, shards: 1 }
    steps:
      - name: Run the end-to-end journeys
        env:
          ZPLC_JOURNEY_SHARD: \${{ matrix.shard }}/\${{ matrix.shards }}
        run: bun run --cwd packages/zplc-ide smoke:journeys
`;
const GOOD: Record<string, string> = {
  'ci.yml': `on: push
jobs:
${shardJob('ide-tests')}  format:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - run: bun run format:check
`,
  'nightly-quality.yml': `on: push
jobs:
${shardJob('desktop-ide-tests')}${journeyJob}`,
  'release.yml': `on: push
jobs:
  verify:
    uses: ./.github/workflows/ci.yml
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 90
    steps:
      - run: make
`,
};
const LONGEST = 30;

/** The problems of the good workflows once `from` is replaced by `to` in one of them. */
function lintWith(file: string, from: string, to: string): string[] {
  const text = GOOD[file]!;
  if (!text.includes(from)) throw new Error(`the fixture ${file} has no "${from}"`);
  return lintWorkflows({ ...GOOD, [file]: text.replace(from, to) }, LONGEST);
}

describe('the workflow lint', () => {
  it('passes workflows whose jobs have a time limit and whose shard jobs follow the plan; a reusable-workflow call needs none', () => {
    expect(lintWorkflows(GOOD, LONGEST)).toEqual([]);
  });

  it.each([
    ['release.yml', '    timeout-minutes: 90\n', '', 'release.yml job build'],
    ['ci.yml', 'timeout-minutes: 15', 'timeout-minutes: 7.5', 'ci.yml job format'],
    ['ci.yml', 'timeout-minutes: 15', "timeout-minutes: '15'", 'ci.yml job format'],
  ])('names the job of %s whose time limit is not a whole number of minutes', (file, from, to, job) => {
    expect(lintWith(file, from, to)).toEqual([`${job}: timeout-minutes must be a whole number of minutes above 0`]);
  });

  it('names a shard job whose matrix is not every shard of the plan', () => {
    expect(lintWith('nightly-quality.yml', `shard: ${MATRIX}`, 'shard: [1, 2]')).toEqual([
      `nightly-quality.yml job desktop-ide-tests: the shard matrix must be 1 to ${SHARDS}, the SHARDS of tools/ci/test-shards.ts`,
    ]);
  });

  it('names a shard job where one failing shard cancels the others', () => {
    expect(lintWith('ci.yml', 'fail-fast: false', 'fail-fast: true')).toEqual([
      'ci.yml job ide-tests: fail-fast must be false, so that one failing shard stops no other',
    ]);
  });

  it('names a shard job whose selection step does not write the shard into $GITHUB_ENV', () => {
    expect(lintWith('ci.yml', ' | tee -a "${GITHUB_ENV}"', '')).toEqual([
      'ci.yml job ide-tests: no step pipes bun tools/ci/test-shards.ts env "${{ matrix.shard }}" into tee -a "${GITHUB_ENV}"',
    ]);
  });

  it('names a shard job whose tests do not run the files of the shard', () => {
    expect(lintWith('nightly-quality.yml', '${ZPLC_IDE_SHARD_FILES:?}', '${ZPLC_IDE_FILES:?}')).toEqual([
      'nightly-quality.yml job desktop-ide-tests: no step reads the files of the shard from "${ZPLC_IDE_SHARD_FILES:?}"',
    ]);
  });

  it('names a shard job whose time limit is not above the longest shard of the plan', () => {
    expect(lintWith('ci.yml', 'timeout-minutes: 50', `timeout-minutes: ${LONGEST}`)).toEqual([
      `ci.yml job ide-tests: timeout-minutes ${LONGEST} must be above ${LONGEST.toFixed(1)}, the longest shard of tools/ci/test-shards.ts`,
    ]);
  });

  it('names a shard job that is missing', () => {
    expect(lintWith('nightly-quality.yml', 'desktop-ide-tests:', 'desktop-tests:')).toEqual([
      'nightly-quality.yml job desktop-ide-tests: missing; it runs the IDE suite in the shards of tools/ci/test-shards.ts',
    ]);
  });

  const only = 'which only bun tools/ci/test-shards.ts env may set, through $GITHUB_ENV';
  it.each([
    [
      'release.yml',
      'on: push\njobs:',
      'on: push\nenv:\n  ZPLC_LESSON_PART: 1/2\njobs:',
      `release.yml: the workflow env sets ZPLC_LESSON_PART, ${only}`,
    ],
    [
      'ci.yml',
      '    timeout-minutes: 15\n',
      '    timeout-minutes: 15\n    env:\n      ZPLC_PARITY_PART: 1/3\n',
      `ci.yml job format: env sets ZPLC_PARITY_PART, ${only}`,
    ],
    [
      'nightly-quality.yml',
      '      - name: Test the IDE\n',
      '      - name: Test the IDE\n        env:\n          ZPLC_IDE_SHARD_FILES: ./a.test.ts\n',
      `nightly-quality.yml job desktop-ide-tests step "Test the IDE": env sets ZPLC_IDE_SHARD_FILES, ${only}`,
    ],
  ])('names an env of %s that sets a variable of the shard plan', (file, from, to, problem) => {
    expect(lintWith(file, from, to)).toEqual([problem]);
  });

  describe('the memory of the steps that build the IDE', () => {
    const option = `NODE_OPTIONS: ${IDE_BUILD_NODE_OPTIONS}`;
    const missing = [`release.yml job build step "Build": builds the IDE and must run with ${option}`];
    const build = (lines: string) => lintWith('release.yml', '      - run: make\n', `      - name: Build\n${lines}`);
    const ide = '        working-directory: packages/zplc-ide\n';

    it.each([
      ['the package script', `${ide}        run: |\n          bun run build:assets\n          bun run build\n`],
      ['the root script', '        run: bun run build:ide\n'],
      ['the build of the whole repository', '        run: bun run build\n'],
      ['the macOS packaging script', `${ide}        run: bun run scripts/package-mac-release.mjs arm64\n`],
      ['a shell in the package', '        run: cd packages/zplc-ide && bun run build\n'],
      ['a chain of scripts', `${ide}        run: bun run build:assets && bun run build && bun run electron:compile\n`],
      ['the folder it gives to bun', '        run: bun run --cwd packages/zplc-ide build\n'],
      ['the same with an equals sign', '        run: bun --cwd=packages/zplc-ide run build\n'],
      [
        'a subshell',
        '        run: |\n          (cd packages/zplc-compiler && bun run build)\n' +
          '          (\n            cd packages/zplc-ide\n            bun run build\n          )\n',
      ],
    ])('names a step that builds the IDE by %s without the heap it needs, and passes it with the option', (_, lines) => {
      expect(build(lines)).toEqual(missing);
      expect(build(`${lines}        env:\n          NODE_OPTIONS: --max-old-space-size=2048\n`)).toEqual(missing);
      expect(build(`${lines}        env:\n          ${option}\n`)).toEqual([]);
    });

    it('reads the option from the job too, and asks nothing of a step that builds something else', () => {
      const job = `    timeout-minutes: 90\n    env:\n      ${option}\n    steps:\n      - run: bun run build:ide\n`;
      expect(lintWith('release.yml', '    timeout-minutes: 90\n    steps:\n      - run: make\n', job)).toEqual([]);
      expect(build('        run: cd packages/zplc-compiler && bun run build\n')).toEqual([]);
      expect(build('        working-directory: docs\n        run: bun run build\n')).toEqual([]);
      expect(build('        run: (cd packages/zplc-compiler && bun run build)\n')).toEqual([]);
      expect(build('        run: bun run --cwd packages/zplc-compiler build\n')).toEqual([]);
      expect(build(`${ide}        run: bun run build:assets && bun run electron:compile\n`)).toEqual([]);
    });
  });

  describe('the LLVM of a macOS or Windows job that builds the IDE', () => {
    const jobOn = (runner: string, steps: string) =>
      lintWith(
        'release.yml',
        '    runs-on: ubuntu-latest\n    timeout-minutes: 90\n    steps:\n      - run: make\n',
        `    runs-on: ${runner}\n    timeout-minutes: 90\n    env:\n      NODE_OPTIONS: ${IDE_BUILD_NODE_OPTIONS}\n    steps:\n${steps}`,
      );
    const onPath = '      - run: echo "$llvm" >> "$GITHUB_PATH"\n';
    const build = '      - name: Build\n        run: bun run build:ide\n';
    const missing = [
      'release.yml job build step "Build": builds the IDE on macOS or Windows, and no step before it puts LLVM on $GITHUB_PATH',
    ];

    it.each(['macos-15', 'macos-15-intel', 'windows-2025'])(
      'names a build on %s with no LLVM on the path, or with it too late',
      (runner) => {
        expect(jobOn(runner, build)).toEqual(missing);
        expect(jobOn(runner, build + onPath)).toEqual(missing);
        expect(jobOn(runner, onPath + build)).toEqual([]);
      },
    );

    it('asks nothing on Linux, whose packages put it there', () => {
      expect(jobOn('ubuntu-24.04', build)).toEqual([]);
    });
  });

  describe('where Bun comes from', () => {
    const withBun = (input: string) =>
      lintWith('release.yml', '- run: make', `- name: Setup Bun\n        uses: oven-sh/setup-bun@0\n        with:\n          ${input}`);

    it('names a step that asks for a version, which goes through bun.sh, and passes the file on GitHub', () => {
      expect(withBun('bun-version: 1.3.14')).toEqual([
        'release.yml job build step "Setup Bun": must take Bun 1.3.14 from GitHub, with bun-download-url and no bun-version',
      ]);
      const file = 'https://github.com/oven-sh/bun/releases/download/bun-v1.3.14/bun-linux-x64.zip';
      expect(withBun(`bun-download-url: ${file}`)).toEqual([]);
    });

    it('names an ARM64 runner that takes the Bun of another architecture (rehearsals 52596637557 and 52800811135)', () => {
      const url = (arm: string) =>
        'bun-download-url: https://github.com/oven-sh/bun/releases/download/bun-v1.3.14/' +
        `bun-windows-\${{ matrix.arch == 'arm64' && '${arm}' || 'x64' }}.zip`;
      expect(withBun(url('x64-baseline'))).toEqual([
        'release.yml job build step "Setup Bun": an arm64 runner takes the aarch64 Bun, not another one under emulation',
      ]);
      expect(withBun(url('aarch64'))).toEqual([]);
    });
  });

  it('names a job that exports Zephyr before the Python packages of Zephyr, in one step or in two', () => {
    const PACKAGES = 'west packages pip --install --ignore-venv-check';
    const EXPORT = 'west zephyr-export';
    const step = (name: string, ...commands: string[]) =>
      `      - name: ${name}\n        run: |\n${commands.map((command) => `          ${command}\n`).join('')}`;
    const withSteps = (...steps: string[]) => lintWith('release.yml', '      - run: make\n', steps.join(''));
    const early = [
      'release.yml job build step "Export": runs west zephyr-export before west packages pip --install, whose packages it imports',
    ];
    expect(withSteps(step('Export', EXPORT))).toEqual(early);
    expect(withSteps(step('Export', EXPORT), step('Packages', PACKAGES))).toEqual(early);
    expect(withSteps(step('Export', EXPORT, PACKAGES))).toEqual(early);
    expect(withSteps(step('Packages', PACKAGES), step('Export', EXPORT))).toEqual([]);
    expect(withSteps(step('Export', PACKAGES, EXPORT))).toEqual([]);
  });

  describe('Homebrew on the Intel macOS runner', () => {
    const jobOn = (runner: string, include: string, command = 'brew install llvm lld') =>
      lintWith(
        'release.yml',
        '    runs-on: ubuntu-latest\n    timeout-minutes: 90\n    steps:\n      - run: make\n',
        `    runs-on: ${runner}\n    timeout-minutes: 90\n${include}` +
          `    steps:\n      - name: LLVM\n        run: |\n          ${command}\n`,
      );
    const compiles = ['release.yml job build step "LLVM": installs with Homebrew on an Intel macOS runner, where it compiles from source'];

    it('names a step that installs with it, on a runner named by the job or by its matrix', () => {
      expect(jobOn('macos-15-intel', '')).toEqual(compiles);
      const matrix = '    strategy:\n      matrix:\n        include:\n          - runner: macos-15\n          - runner: macos-15-intel\n';
      expect(jobOn('${{ matrix.runner }}', matrix)).toEqual(compiles);
    });

    it.each(['brew reinstall llvm', 'brew upgrade', 'brew bundle --file=Brewfile', 'brew --quiet install llvm'])(
      'names %s too',
      (command) => {
        expect(jobOn('macos-15-intel', '', command)).toEqual(compiles);
      },
    );

    it('allows it on Apple silicon, which has prebuilt bottles, and allows to ask where a formula is', () => {
      expect(jobOn('macos-15', '')).toEqual([]);
      expect(jobOn('macos-15-intel', '', 'brew --prefix llvm@18')).toEqual([]);
    });
  });

  describe('the journey shards of nightly-quality.yml', () => {
    const at = 'nightly-quality.yml job desktop-platforms';
    const include = `${at}: matrix.include must list the shards 1 to n of each system, with shards: n on every entry`;
    const step = `${at}: the step that runs smoke:journeys must set ZPLC_JOURNEY_SHARD to "\${{ matrix.shard }}/\${{ matrix.shards }}"`;
    it('names a journey job that is missing', () => {
      expect(lintWith('nightly-quality.yml', 'desktop-platforms:', 'desktop-journeys:')).toEqual([
        `${at}: missing; it runs the journeys in shards (ZPLC_JOURNEY_SHARD)`,
      ]);
    });

    it('names a system whose shards are not 1 to n', () => {
      expect(lintWith('nightly-quality.yml', 'shard: 2, shards: 2', 'shard: 3, shards: 2')).toEqual([include]);
    });

    it('names an entry whose shards is not the count of its system', () => {
      expect(lintWith('nightly-quality.yml', 'shard: 1, shards: 1', 'shard: 1, shards: 2')).toEqual([include]);
    });

    it('names a journey step that does not name its shard and the count', () => {
      expect(lintWith('nightly-quality.yml', '}}/\${{ matrix.shards }}', '}}/2')).toEqual([step]);
    });

    it('names a journey step that runs every journey', () => {
      const env = '        env:\n          ZPLC_JOURNEY_SHARD: ${{ matrix.shard }}/${{ matrix.shards }}\n';
      expect(lintWith('nightly-quality.yml', env, '')).toEqual([step]);
    });

    it('names a journey job where one failing shard cancels the others', () => {
      const from = 'fail-fast: false\n      matrix:\n        include';
      expect(lintWith('nightly-quality.yml', from, from.replace('false', 'true'))).toEqual([
        `${at}: fail-fast must be false, so that one failing shard stops no other`,
      ]);
    });
  });
});
