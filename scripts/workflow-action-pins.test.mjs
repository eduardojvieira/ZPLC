import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workflows = [
  '.github/workflows/ci.yml',
  '.github/workflows/nightly-quality.yml',
  '.github/workflows/release.yml',
  '.github/workflows/deploy-docs.yml',
];

const approvedActions = new Map([
  ['actions/checkout', ['08eba0b27e820071cde6df949e0beb9ba4906955', 'v4.3.0']],
  ['actions/setup-node', ['49933ea5288caeca8642d1e84afbd3f7d6820020', 'v4.4.0']],
  ['actions/setup-python', ['a26af69be951a213d495a4c3e4e4022e16d87065', 'v5.6.0']],
  ['oven-sh/setup-bun', ['f4d14e03ff726c06358e5557344e1da148b56cf7', 'v1.2.2']],
  ['actions/cache', ['5a3ec84eff668545956fd18022155c47e93e2684', 'v4.2.3']],
  ['actions/upload-artifact', ['ea165f8d65b6e75b540449e92b4886f43607fa02', 'v4.6.2']],
  ['actions/download-artifact', ['d3f86a106a0bac45b974a628896c90dbdf5c8093', 'v4.3.0']],
  ['actions/attest', ['508db95dd578ae2727ebd6217d5ba78e4fbda05d', 'v4.2.1']],
  ['actions/upload-pages-artifact', ['56afc609e74202658d3ffba0e8f6dda462b719fa', 'v3.0.1']],
  ['actions/deploy-pages', ['d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e', 'v4.0.5']],
]);

function validateUsesLines(workflowPath, usesLines) {
  assert.ok(usesLines.length > 0, `${workflowPath} must contain at least one uses step`);
  const foundActions = new Set();
  for (const line of usesLines) {
    const match = line.match(/^\s*uses:\s*([^@\s#]+)@([a-f0-9]{40})\s+#\s+(v\d+\.\d+\.\d+)\s*$/);
    assert.ok(match, `${workflowPath} has an invalid or unpinned uses step: ${line.trim()}`);
    const [, repository, sha, version] = match;
    const approved = approvedActions.get(repository);
    assert.ok(approved, `${workflowPath} has an unknown action: ${repository}`);
    assert.deepEqual([sha, version], approved, `${workflowPath} has an unapproved pin: ${repository}`);
    foundActions.add(repository);
  }
  return foundActions;
}

function validateFrozenLockfileGuards(workflowPath, workflow, expectedInstallCount) {
  const lines = workflow.split('\n');
  const installLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /bun install\b.*--frozen-lockfile\s*$/.test(line));

  assert.equal(
    installLines.length,
    expectedInstallCount,
    `${workflowPath} must contain exactly ${expectedInstallCount} frozen Bun installs`,
  );

  for (const { line, index } of installLines) {
    const installIndent = line.match(/^\s*/)?.[0].length ?? 0;
    assert.match(
      lines[index - 1] ?? '',
      /^\s*test -f bun\.lock\s*$/,
      `${workflowPath} must check out bun.lock immediately before frozen Bun install`,
    );
    assert.ok(
      (lines[index - 1]?.match(/^\s*/)?.[0].length ?? 0) === installIndent,
      `${workflowPath} lockfile guard must be in the same run block as frozen Bun install`,
    );
    const runLineIndex = lines.slice(0, index).findLastIndex((candidate) => /^\s*run:\s*\|\s*$/.test(candidate));
    assert.notEqual(runLineIndex, -1, `${workflowPath} frozen Bun install must use a block run step`);
    const runIndent = lines[runLineIndex].match(/^\s*/)?.[0].length ?? 0;
    assert.ok(
      installIndent > runIndent &&
        lines
          .slice(runLineIndex + 1, index + 1)
          .every((candidate) => !candidate.trim() || (candidate.match(/^\s*/)?.[0].length ?? 0) > runIndent),
      `${workflowPath} lockfile guard and frozen Bun install must remain in the same run block`,
    );
  }
}

function validateJobEnvContexts(workflowPath, workflow) {
  const lines = workflow.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^ {4}env:\s*$/.test(lines[index])) continue;
    for (let nested = index + 1; nested < lines.length; nested += 1) {
      const line = lines[nested];
      if (line.trim() && (line.match(/^\s*/)?.[0].length ?? 0) <= 4) break;
      assert.doesNotMatch(line, /\$\{\{\s*runner\./, `${workflowPath}:${nested + 1} cannot use the runner context in job-level env`);
    }
  }
}

function validateCiCheckoutsUseExactSha(workflow) {
  const checkouts = [
    ...workflow.matchAll(
      new RegExp(
        String.raw`^\s*uses:\s*actions\/checkout@[a-f0-9]{40}\s+#\s+v4\.3\.0\n(?:\s+with:\n)?(?:\s+ref:\s*\$\{\{ github\.sha \}\}\n)` +
          String.raw`?(?:\s+path:\s*zplc\n)?`,
        'gm',
      ),
    ),
  ];
  // Nine since the shards of the IDE suite (ide-tests) joined the workflow; each one is still bound to the caller SHA below.
  assert.equal(checkouts.length, 9, 'CI must keep exactly nine pinned checkout steps');
  for (const checkout of checkouts) {
    assert.match(checkout[0], /\n\s+with:\n\s+ref:\s*\$\{\{ github\.sha \}\}/, 'every CI checkout must use the caller SHA');
  }
}

test('pins every third-party action in CI, release, and docs workflows to its approved commit and version', async () => {
  const foundActions = new Set();
  for (const workflowPath of workflows) {
    const workflow = await readFile(new URL(`../${workflowPath}`, import.meta.url), 'utf8');
    const usesLines = workflow.split('\n').filter((line) => /^\s*uses:/.test(line) && !/^\s*uses:\s*\.\//.test(line));
    for (const action of validateUsesLines(workflowPath, usesLines)) foundActions.add(action);
  }
  for (const expectedAction of approvedActions.keys()) {
    assert.ok(foundActions.has(expectedAction), `expected action is missing: ${expectedAction}`);
  }
});

/** The steps that set up Bun and do not take it from GitHub: with a version, the action asks bun.sh, which failed for hours on 2026-12-27. */
function bunNotFromGitHub(workflow) {
  const steps = workflow.split(/^ +- name: /m).filter((step) => step.includes('uses: oven-sh/setup-bun@'));
  const address = /^ +bun-download-url: https:\/\/github\.com\/oven-sh\/bun\/releases\/download\/bun-v1\.3\.14\/bun-\S.*\.zip$/m;
  return steps.filter((step) => !address.test(step) || /^ +bun-version:/m.test(step)).map((step) => step.split('\n')[0]);
}

test('every workflow takes the same Bun from GitHub and none asks bun.sh', async () => {
  for (const workflowPath of [...workflows, '.github/workflows/update-channels.yml']) {
    const workflow = await readFile(new URL(`../${workflowPath}`, import.meta.url), 'utf8');
    assert.ok(workflow.includes('oven-sh/setup-bun@'), `${workflowPath} sets up Bun`);
    assert.deepEqual(bunNotFromGitHub(workflow), [], workflowPath);
  }
  const step = '      - name: Setup Bun\n        uses: oven-sh/setup-bun@0 # v1.2.2\n        with:\n          bun-version: 1.3.14\n';
  assert.deepEqual(bunNotFromGitHub(step), ['Setup Bun']);
});

test('rejects an altered SHA or version comment', () => {
  const line = '        uses: actions/checkout@08eba0b27e820071cde6df949e0beb9ba4906955 # v4.3.0';
  assert.throws(() => validateUsesLines('fixture.yml', [line.replace('08eba0b27e820071cde6df949e0beb9ba4906955', '0'.repeat(40))]));
  assert.throws(() => validateUsesLines('fixture.yml', [line.replace('v4.3.0', 'v4.3.1')]));
  assert.throws(() => validateUsesLines('fixture.yml', [line.replace(' # v4.3.0', '')]));
});

test('requires every frozen Bun install to guard the checked-out root lockfile', async () => {
  const expectedInstallCounts = new Map([
    ['.github/workflows/ci.yml', 5],
    ['.github/workflows/nightly-quality.yml', 2],
    ['.github/workflows/release.yml', 4],
    ['.github/workflows/deploy-docs.yml', 1],
  ]);

  for (const [workflowPath, expectedInstallCount] of expectedInstallCounts) {
    const workflow = await readFile(new URL(`../${workflowPath}`, import.meta.url), 'utf8');
    validateFrozenLockfileGuards(workflowPath, workflow, expectedInstallCount);
  }
});

test('rejects a frozen Bun install without its immediate lockfile guard', () => {
  const workflow = ['      - name: Install dependencies', '        run: |', '          bun install --frozen-lockfile'].join('\n');
  assert.throws(() => validateFrozenLockfileGuards('fixture.yml', workflow, 1));
});

test('limits Windows release installs to the IDE and compiler workspaces', async () => {
  const workflow = await readFile(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
  const windowsJob = workflow.match(/^  build-windows:\n([\s\S]*?)(?=^  \S|\Z)/m)?.[1] ?? '';

  assert.match(windowsJob, /test -f bun\.lock\n\s+bun install --filter '@zplc\/ide' --filter '@zplc\/compiler' --frozen-lockfile/);
  assert.doesNotMatch(windowsJob, /--filter '!\.\//);
});

test('rejects runner-only contexts in job-level workflow env', async () => {
  for (const workflowPath of workflows) {
    const workflow = await readFile(new URL(`../${workflowPath}`, import.meta.url), 'utf8');
    validateJobEnvContexts(workflowPath, workflow);
  }
});

test('binds every reusable-CI checkout to the caller SHA without losing Zephyr paths', async () => {
  const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  validateCiCheckoutsUseExactSha(workflow);
  assert.equal((workflow.match(/^\s+path:\s*zplc$/gm) ?? []).length, 2, 'Twister and cross-build must retain their workspace path');
  assert.throws(() => validateCiCheckoutsUseExactSha(workflow.replace('ref: ${{ github.sha }}', 'ref: ${{ github.ref }}')));
});

test('keeps nightly quality read-only: extended fuzzing, repeated native simulation and the tests of the desktop systems', async () => {
  const workflow = await readFile(new URL('../.github/workflows/nightly-quality.yml', import.meta.url), 'utf8');

  assert.match(workflow, /^on:\n  schedule:\n    - cron:/m);
  assert.match(workflow, /^  workflow_dispatch:\s*$/m);
  assert.doesNotMatch(workflow, /^  (push|pull_request|workflow_call):/m);
  assert.match(workflow, /^permissions:\n  contents: read\s*$/m);
  assert.match(workflow, /^  loader-fuzz:\n[\s\S]*?timeout-minutes: 30/m);
  assert.match(workflow, /-DZPLC_BUILD_FUZZER=ON/);
  assert.match(workflow, /--target fuzz_loader_verify/);
  assert.match(workflow, /-max_total_time=900 -max_len=65536 -timeout=2/);
  assert.match(workflow, /^  native-sim-twister:\n[\s\S]*?timeout-minutes: 45/m);
  assert.match(workflow, /west twister -T zplc\/firmware\/tests -p native_sim\/native\/64[\s\S]*?zplc-twister-1/);
  assert.match(workflow, /west twister -T zplc\/firmware\/tests -p native_sim\/native\/64[\s\S]*?zplc-twister-2/);
  assert.doesNotMatch(workflow, /\b(hil|serial|flash|deploy|secrets|environment)\b/i);
  validateNightlyArtifact(workflow);
});

/** Owner, 2026-11-30: the nightly uploads one thing, the pictures of the journeys that failed, for 7 days, with no new permission. */
function validateNightlyArtifact(workflow) {
  assert.equal((workflow.match(/upload-artifact/g) ?? []).length, 1, 'the nightly may upload one artifact');
  assert.match(
    workflow,
    new RegExp(
      [
        String.raw`          ZPLC_JOURNEY_SHOTS: \$\{\{ runner\.temp \}\}/journey-shots\n[\s\S]*?smoke:journeys\n\n`,
        String.raw`      - name: Upload the pictures of the journeys that failed\n`,
        String.raw`        if: failure\(\)\n`,
        String.raw`        uses: actions/upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+\n`,
        String.raw`        with:\n`,
        String.raw`          name: journey-shots-\$\{\{ matrix\.runner \}\}-\$\{\{ matrix\.shard \}\}\n`,
        String.raw`          path: \$\{\{ runner\.temp \}\}/journey-shots/\*\.png\n`,
        String.raw`          retention-days: 7\n`,
        String.raw`          if-no-files-found: ignore\n\n`,
      ].join(''),
    ),
    'the nightly may upload only the pictures of failed journeys, for 7 days',
  );
  assert.deepEqual(
    [...workflow.matchAll(/^( *)permissions:\n((?:\1 {2}\S.*\n)+)/gm)].map(([, indent, body]) => [indent.length, body.trim()]),
    [
      [0, 'contents: read'],
      [4, 'issues: write'],
    ],
    'the nightly may not gain a permission',
  );
}

test('refuses any other artifact, retention or permission in the nightly', async () => {
  const workflow = await readFile(new URL('../.github/workflows/nightly-quality.yml', import.meta.url), 'utf8');
  for (const changed of [
    workflow.replace('retention-days: 7', 'retention-days: 30'),
    workflow.replace('/journey-shots/*.png\n', '\n'),
    workflow.replace('        if: failure()\n        uses: actions/upload-artifact', '        uses: actions/upload-artifact'),
    workflow.replace('  contents: read', '  contents: write'),
    workflow.replace('      issues: write', '      issues: write\n      actions: write'),
    `${workflow}\n      - uses: actions/upload-artifact@${'0'.repeat(40)} # v4.6.2\n`,
  ]) {
    assert.notEqual(changed, workflow);
    assert.throws(() => validateNightlyArtifact(changed));
  }
});

test('keeps ESP32 blob admission explicit and all Twister targets 64-bit native', async () => {
  const ci = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const testcases = await Promise.all(
    [
      'azure_sas',
      'hal_gpio_policy',
      'legacy_program_admission',
      'modbus_override',
      'modbus_tcp',
      'mqtt_command',
      'program_boot_restore',
      'program_store',
      'scheduler_admission',
      'tls_credentials',
    ].map((name) => readFile(new URL(`../firmware/tests/${name}/testcase.yaml`, import.meta.url), 'utf8')),
  );

  assert.match(ci, /if: matrix\.id == 'esp32s3-devkitc'\n\s+run: west blobs fetch hal_espressif/);
  assert.doesNotMatch(ci, /BUILD_ONLY_NO_BLOBS/);
  assert.match(ci, /west twister -T zplc\/firmware\/tests -p native_sim\/native\/64/);
  for (const testcase of testcases) {
    assert.match(testcase, /platform_allow:\n\s+- native_sim\/native\/64/);
    assert.match(testcase, /integration_platforms:\n\s+- native_sim\/native\/64/);
  }
});

test('prepares the development Electron sandbox without disabling it', async () => {
  const ci = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

  assert.match(ci, /Prepare development Electron sandbox[\s\S]*?find node_modules\/electron\/dist -type f -name chrome-sandbox -print/);
  assert.match(ci, /Expected exactly one development chrome-sandbox/);
  assert.match(ci, /sudo chown root:root "\$sandbox"/);
  assert.match(ci, /sudo chmod 4755 "\$sandbox"/);
  assert.match(ci, /stat -c '%U:%G:%a' "\$sandbox"\)" = 'root:root:4755'/);
  assert.match(
    ci,
    /Install Electron smoke display[\s\S]*?sudo apt-get update[\s\S]*?sudo apt-get install -y xvfb[\s\S]*?command -v xvfb-run/,
  );
  assert.match(ci, /xvfb-run --auto-servernum bun run --cwd packages\/zplc-ide smoke:desktop/);
  assert.ok(
    ci.indexOf('sudo apt-get install -y xvfb') < ci.indexOf('xvfb-run --auto-servernum'),
    'xvfb must be installed before the desktop smoke',
  );
  assert.doesNotMatch(ci, /--no-sandbox/);
});
