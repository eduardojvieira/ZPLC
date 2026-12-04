/**
 * The one place where the waits of the journeys scale with the system they run on. A journey writes its waits as it needs them
 * on Linux (the system of the pull-request job, ci.yml) and every wait goes through `scaleWait`, `pause` or `waitFor`; no wait is
 * raised by hand for one system. A source scan in run-journeys.test.ts fails on a wait that bypasses this module.
 *
 * Measurement (nightly-quality run 46028935149 against ci.yml run 46028930594, the same commit on the same night): the wall time
 * "(<example>, N s)" of every journey that PASSED on both Linux and the system, 107 journeys for macOS and 119 for Windows.
 *
 *                      median ratio   p90 ratio   max ratio   total (all pairs)
 *   macOS arm64 (15)       1.88          2.34        3.85         1.74
 *   Windows x64 (2025)     3.18          3.96        4.84         2.69
 *
 * A wait is a hang guard that must hold for the slowest step of a journey, not the median one, so each factor is the p90 ratio
 * rounded up to the next 0.5. The ratios of passing journeys understate the slowest steps (the journeys that timed
 * out are not in the pairs), so a wait that still fails at these factors is a failure to list, not a number to raise by hand:
 * measure again on the next nightly and replace the numbers in src/test/platformTime.ts, the one table (the unit tests
 * and cdpHarness.ts read it too), with the run ids above.
 */
import { TIME_FACTOR } from '../src/test/platformTime';

export const JOURNEY_TIME_FACTOR = TIME_FACTOR;

/**
 * The wait the running journey is in (set by `until`), so a journey cut at its cap names its step, and the moment (Date.now()) the
 * cap of the running journey falls (set by run-journeys.ts; none on Linux, which has no cap).
 */
export const waiting: { what: string; deadline?: number } = { what: '' };

/**
 * How long before the cap of its journey a wait ends at the latest. The journey then fails with the message of its own wait (what it
 * waited for) and its failure path runs in this margin plus the 30 s grace of the outer cut (run-journeys.ts): the layout probe,
 * the keydowns and the screenshot (5 s each at most) and the stop of the application.
 */
export const CAP_MARGIN_MS = 20_000;

/** The factor of `platform`; a system without an entry waits as on Linux. */
export const journeyFactor = (platform: string = process.platform): number =>
  (JOURNEY_TIME_FACTOR as Record<string, number | undefined>)[platform] ?? 1;

/** A wait or bound of `ms` on Linux, as long as it must be on `platform`. */
export const scaleWait = (ms: number, platform: string = process.platform): number => Math.round(ms * journeyFactor(platform));

/**
 * The bound of one wait of `ms` on Linux: scaled to `platform`, and cut so that it ends CAP_MARGIN_MS before `deadline` (the cap of
 * the journey) when it would end later; `cut` says it was. A wait is a hang guard: a scaled bound past the cap never ran out on its
 * own, the cap killed the journey first and the log named no failed step (Windows: 4 x 3 x a 25 s bound is the 300 s cap).
 *
 * Budget decision (owner, L984: group the waits by what they wait for): no group gets more than the cap. In the Windows nightly
 * 46525987865 every journey that ran passed and the longest took 162 s (VIS-016). The TIME failures of the Windows nightlies before
 * it waited for something that never came: 57, 59, Q2, Q4, Q7, U3-G1, U3-G2 and U2-Q1 pass there in 13 to 71 s, and 58 and 64a-e
 * are not possible on Windows (PLATFORM_NOT_POSSIBLE). A cut wait that fails on a later nightly is a step to look at (its message
 * says it was cut), not a bound to raise.
 */
export function waitBound(
  ms: number,
  now = Date.now(),
  deadline = waiting.deadline,
  platform: string = process.platform,
): { ms: number; cut: boolean } {
  const scaled = scaleWait(ms, platform);
  if (deadline === undefined) return { ms: scaled, cut: false };
  const left = Math.max(0, deadline - CAP_MARGIN_MS - now);
  return scaled > left ? { ms: left, cut: true } : { ms: scaled, cut: false };
}

/** `check()`, or undefined once `ms` pass: a check that hangs (a CDP call on a dead renderer waits 120 s on Windows) ends its wait. */
export const checkWithin = <T>(check: () => Promise<T> | T, ms: number): Promise<T | undefined> =>
  Promise.race([Promise.resolve().then(check), Bun.sleep(Math.max(0, ms)).then(() => undefined)]);

/**
 * The failure of a wait that ran out, naming what it waited for and, when the cap cut it, that it was cut. A cut wait also writes
 * its message to the log at once: the journey is near its cap, and the log keeps the step even if the outer cut replaces the result.
 */
export function timedOut(description: string, bound: { ms: number; cut: boolean }, last: unknown): Error {
  const error = new Error(
    `Timed out waiting for ${description}${bound.cut ? ` (cut at ${bound.ms / 1000} s to end before the cap of its journey)` : ''}${
      last instanceof Error ? `: ${last.message}` : ''
    }`,
  );
  if (bound.cut) console.log(`  ${error.message}`);
  return error;
}

/** A fixed pause (a layout or an animation to settle) of `ms` on Linux. */
export const pause = (ms: number): Promise<void> => Bun.sleep(scaleWait(ms));

/** The `waitFor` of run-desktop-smoke.ts (90 s on Linux by default) with its bound scaled. */
export async function waitFor<T>(description: string, check: () => Promise<T | undefined> | T | undefined, timeoutMs = 90_000): Promise<T> {
  const started = Date.now();
  const bound = waitBound(timeoutMs, started);
  const deadline = started + bound.ms;
  let last: unknown;
  do {
    try {
      // without a cap (Linux) a check runs as long as it takes, as before
      const value = waiting.deadline === undefined ? await check() : await checkWithin(check, deadline - Date.now());
      if (value !== undefined) {
        // as in run-desktop-smoke.ts: a slow step names itself in the log
        const seconds = (Date.now() - started) / 1000;
        const at = (performance.now() / 1000).toFixed(1);
        if (seconds > 1) console.log(`Slow step: ${description} took ${seconds.toFixed(1)} s (at ${at} s)`);
        return value;
      }
    } catch (error) {
      last = error;
    }
    await Bun.sleep(100);
  } while (Date.now() < deadline);
  throw timedOut(description, bound, last);
}
