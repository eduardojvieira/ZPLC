// The one step runner of the gate (tools/ci/gate.ts) and the capture pass (tools/ci/uxv-pass.ts), SR-01: steps run in the
// foreground, in order; the first that fails stops the list and is named with the end of its output.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, mkdtempSync, openSync, readdirSync, readFileSync } from 'node:fs';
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
  /**
   * finish.md P3: the one failure the journey runner may report: exit 1, a single FAIL line for exactly this journey, and
   * `failure` in the first line of its detail. Anything else still fails the step.
   */
  excepted?: { journey: string; reason: string; failure: string };
  /** Only the excepted failure is good, a pass is not: the run on the integration head that backs a P3 exception. */
  mustFail?: boolean;
  /** A new HOME and ZPLC_PERSIST_ROOT, so a runtime never touches the person's own (finish.md 4.1). */
  freshHome?: boolean;
  /** The step is killed after this long. The default only ends a hang: the whole IDE suite takes hours on few cores. */
  timeoutMs?: number;
}

export type Outcome = { ok: true } | { ok: false; step: string; message: string };

const TIMEOUT_MS = 6 * 60 * 60 * 1000;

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

/** The detail line of the excepted failure, when that is the only thing the journey run reports. */
function expectedFailure({ journey, failure }: { journey: string; failure: string }, output: string): string | undefined {
  const name = journey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const results = output.match(/^(FAIL|NOT-POSSIBLE) .*$/gm) ?? [];
  if (results.length !== 1 || !new RegExp(`^FAIL +${name} \\([^(),]*, [\\d.]+s\\)$`).test(results[0]!)) return undefined;
  return output.split('\n').find((line) => line.startsWith(`  FAILED ${journey}: `) && line.includes(failure));
}

/**
 * Kills every process that inherited the mark: what a timed out step started, however deep and in whatever process group.
 * Not `timeout(1)`: it moves the step out of the terminal's process group, and Ctrl-C would leave it running.
 * The list is read again until none is left: one may fork while it is walked.
 * ponytail: Linux only, like the gate; a process that rewrites its environment or outruns 20 passes is missed, a cgroup
 * would hold it.
 */
function killMarked(mark: string) {
  let found = existsSync('/proc');
  for (let pass = 0; found && pass < 20; pass += 1) {
    found = false;
    for (const pid of readdirSync('/proc')) {
      try {
        if (!/^\d+$/.test(pid) || !readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(mark)) continue;
        found = true;
        process.kill(Number(pid), 'SIGKILL');
      } catch {
        // gone, or another user's
      }
    }
  }
}

function attempt(step: Step, log: string): { why?: string; note?: string } {
  const env = { ...process.env, ...step.env };
  if (step.freshHome) {
    env.HOME = mkdtempSync(join(tmpdir(), 'zplc-home-'));
    env.ZPLC_PERSIST_ROOT = mkdtempSync(join(tmpdir(), 'zplc-persist-'));
  }
  const [program, ...args] = step.command;
  const mark = randomUUID();
  env.ZPLC_STEP_RUN = mark;
  const fd = openSync(log, 'w');
  const run = spawnSync(program!, args, {
    cwd: step.cwd,
    env,
    stdio: ['ignore', fd, fd],
    timeout: step.timeoutMs ?? TIMEOUT_MS,
    killSignal: 'SIGKILL',
  });
  closeSync(fd);
  const output = readFileSync(log, 'utf8');
  if (step.excepted && !run.error && run.status === 1) {
    const line = expectedFailure(step.excepted, output);
    if (line) return { note: `P3 EXCEPTION: ${step.name} failed as expected (${step.excepted.reason}): ${line.trim()}` };
  }
  const timedOut = (run.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT';
  if (timedOut) killMarked(`ZPLC_STEP_RUN=${mark}`);
  let why: string | undefined;
  if (timedOut) why = `timed out after ${(step.timeoutMs ?? TIMEOUT_MS) / 1000}s`;
  else if (run.error) why = run.error.message;
  else if (run.status !== 0) why = `exit ${run.status ?? run.signal}`;
  else if (step.mustFail) why = 'it does not fail here, so the P3 exception does not hold: take it out of the plan';
  else if (step.requirePass && (!/^PASS /m.test(output) || /^FAIL /m.test(output))) why = 'no PASS line, or a FAIL line';
  else if (step.produces && !existsSync(step.produces)) why = `no ${step.produces}`;
  return { why: why && `${why} (log: ${log})\n${output.trimEnd().split('\n').slice(-20).join('\n')}` };
}

export function runSteps(steps: Step[], log: (line: string) => void = console.log): Outcome {
  const logs = mkdtempSync(join(tmpdir(), 'zplc-steps-'));
  for (const [index, step] of steps.entries()) {
    const started = Date.now();
    let message: string | undefined;
    for (let round = 0; round < (step.attempts ?? 1); round += 1) {
      const { why, note } = attempt(step, join(logs, `${index}-${round}.log`));
      if (note) log(note);
      message = why;
      if (!message) break;
      log(`failed ${step.name}: ${message}`);
    }
    if (!message) log(`ok ${step.name} ${Math.round((Date.now() - started) / 1000)}s`);
    else if (step.warnOnly) log(`WARN ${step.name}`);
    else return { ok: false, step: step.name, message };
  }
  return { ok: true };
}
