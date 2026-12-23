/**
 * One press of Check in the Guide and what it ended on. The page is watched from before the press, so that a check that starts and ends
 * between two looks is seen, and an earlier result is not taken for the one of this press. A press that starts nothing fails here with
 * what the page shows: it is never pressed again, which would hide a lost press.
 */
import { css, type App } from '../journeyApp';

const BUTTON = `document.querySelector('[data-learn-check]')`;
const WATCH =
  `(() => { window.__zplcCheck?.watch.disconnect(); const seen = { started: false, guide: ${BUTTON}, watch: null }; ` +
  `const look = () => { if (${BUTTON}?.getAttribute('aria-disabled') === 'true') seen.started = true; }; ` +
  `seen.watch = new MutationObserver(look); ` +
  `seen.watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-disabled'] }); ` +
  `window.__zplcCheck = seen; })()`;
const SEEN =
  `(() => { const seen = window.__zplcCheck; const button = ${BUTTON}; const active = document.activeElement; return { ` +
  `started: seen?.started === true, ` +
  `running: button?.getAttribute('aria-disabled') === 'true', ` +
  `guide: !button ? 'closed' : button === seen?.guide ? 'the same' : 'mounted again', ` +
  `grade: document.querySelector('[data-learn-grade]')?.getAttribute('data-learn-grade') ?? null, ` +
  `status: document.querySelector('[data-learn-check-status]')?.textContent ?? '', ` +
  `active: active ? active.tagName.toLowerCase() + [...active.attributes].filter((a) => /^(id|role|aria-label|data-)/.test(a.name))` +
  `.map((a) => '[' + a.name + '=' + a.value.slice(0, 40) + ']').join('') : 'none' }; })()`;

interface Seen {
  started: boolean;
  running: boolean;
  guide: 'the same' | 'mounted again' | 'closed';
  grade: string | null;
  status: string;
  active: string;
}

/** Presses Check once and waits for the grade it ends on (`passed` or `failed`), or for the reason in the status line. */
export async function pressCheckOnce(
  app: Pick<App, 'eval' | 'until' | 'click'>,
  startMs = 10_000,
): Promise<{ grade: string | null; status: string }> {
  await app.until(
    'the Check button to be enabled',
    async () => (await app.eval<boolean>(`${BUTTON}?.disabled === false`)) || undefined,
    45_000,
  );
  await app.eval(WATCH);
  await app.click(css('[data-learn-check]'), 'the Check button');
  const look = () => app.eval<Seen>(SEEN);
  const saw = async (error: Error, what: string): Promise<never> => {
    throw new Error(`${what}. The page shows ${JSON.stringify(await look())}. ${error.message}`);
  };
  await app
    .until('the press to start a check', async () => (await look()).started || undefined, startMs)
    .catch((error: Error) => saw(error, 'The press of Check started no check'));
  const end = await app
    .until(
      'the check to end',
      async () => {
        const now = await look();
        return !now.running && (now.grade === 'passed' || now.grade === 'failed' || now.status !== '') ? now : undefined;
      },
      120_000,
    )
    .catch((error: Error) => saw(error, 'The check started and the Guide shows no end of it'));
  return { grade: end.grade, status: end.status };
}
