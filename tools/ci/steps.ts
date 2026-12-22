// The one step runner of the gate (tools/ci/gate.ts) and the capture pass (tools/ci/uxv-pass.ts), SR-01: steps run in the
// foreground, in order; the first that fails stops the list and is named with the end of its output.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Step {
  name: string;
  command: string[];
  cwd?: string;
  env?: Record<string, string>;
  /** A file the step must leave behind, besides exiting 0. */
  produces?: string;
  attempts?: number;
  warnOnly?: boolean;
  /** The output must hold a `PASS ` line and no `FAIL ` line (the journey runner). */
  requirePass?: boolean;
  /** A new HOME and ZPLC_PERSIST_ROOT, so a runtime never touches the person's own (finish.md 4.1). */
  freshHome?: boolean;
}

export type Outcome = { ok: true } | { ok: false; step: string; message: string };

/** Runs a command under a virtual X server, so no test window opens on the desktop in use. */
export const xvfb = (...command: string[]) => [
  'env',
  '-u',
  'WAYLAND_DISPLAY',
  'xvfb-run',
  '-a',
  '-s',
  '-screen 0 1920x1200x24',
  ...command,
];

function attempt(step: Step, log: string): string | undefined {
  const env = { ...process.env, ...step.env };
  if (step.freshHome) {
    env.HOME = mkdtempSync(join(tmpdir(), 'zplc-home-'));
    env.ZPLC_PERSIST_ROOT = mkdtempSync(join(tmpdir(), 'zplc-persist-'));
  }
  const [program, ...args] = step.command;
  const fd = openSync(log, 'w');
  const run = spawnSync(program!, args, { cwd: step.cwd, env, stdio: ['ignore', fd, fd] });
  closeSync(fd);
  const output = readFileSync(log, 'utf8');
  let why: string | undefined;
  if (run.error) why = run.error.message;
  else if (run.status !== 0) why = `exit ${run.status ?? run.signal}`;
  else if (step.requirePass && (!/^PASS /m.test(output) || /^FAIL /m.test(output))) why = 'no PASS line, or a FAIL line';
  else if (step.produces && !existsSync(step.produces)) why = `no ${step.produces}`;
  return why && `${why} (log: ${log})\n${output.trimEnd().split('\n').slice(-20).join('\n')}`;
}

export function runSteps(steps: Step[], log: (line: string) => void = console.log): Outcome {
  const logs = mkdtempSync(join(tmpdir(), 'zplc-steps-'));
  for (const [index, step] of steps.entries()) {
    const started = Date.now();
    let message: string | undefined;
    for (let round = 0; round < (step.attempts ?? 1); round += 1) {
      message = attempt(step, join(logs, `${index}-${round}.log`));
      if (!message) break;
      log(`failed ${step.name}: ${message}`);
    }
    if (!message) log(`ok ${step.name} ${Math.round((Date.now() - started) / 1000)}s`);
    else if (step.warnOnly) log(`WARN ${step.name}`);
    else return { ok: false, step: step.name, message };
  }
  return { ok: true };
}
