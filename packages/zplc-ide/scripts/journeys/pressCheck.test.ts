// What a journey says of one press of Check: the end of the check it started, or what the page showed when it started none.
import { describe, expect, it } from 'bun:test';
import { setupDom } from '../../src/test/dom';
import { pause } from '../journeyTiming';
import { pressCheckOnce } from './pressCheck';

await setupDom();

function page(onPress: (button: HTMLElement) => void) {
  document.body.innerHTML =
    '<main><button data-learn-check></button><section data-learn-grade="not-run"></section><p data-learn-check-status></p></main>';
  let presses = 0;
  const app = {
    eval: async <T>(expression: string) => new Function(`return ${expression};`)() as T,
    until: async <T>(what: string, look: () => Promise<T | undefined | false> | T | undefined | false, bound = 200) => {
      const end = Date.now() + Math.min(bound, 200);
      for (;;) {
        const value = await look();
        if (value !== undefined && value !== false) return value as T;
        if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
        await pause(5);
      }
    },
    click: async () => {
      presses += 1;
      onPress(document.querySelector<HTMLElement>('[data-learn-check]')!);
    },
  };
  return { app, presses: () => presses };
}
const show = (grade: string, status = '') => {
  document.querySelector('[data-learn-grade]')!.setAttribute('data-learn-grade', grade);
  document.querySelector('[data-learn-check-status]')!.textContent = status;
};

describe('one press of Check in a journey', () => {
  it('gives the end of the check it started, not the result that was there, even when the check is too fast to be looked at', async () => {
    const { app } = page((button) => {
      button.setAttribute('aria-disabled', 'true');
      setTimeout(() => {
        button.removeAttribute('aria-disabled');
        show('passed');
      }, 1);
    });
    show('unavailable', 'an earlier refusal');
    expect(await pressCheckOnce(app)).toEqual({ grade: 'passed', status: '' });
  });

  it('a press that starts no check fails with what the page shows, and is not repeated', async () => {
    const { app, presses } = page(() => undefined);
    const error = await pressCheckOnce(app).then(
      () => 'no error',
      (reason: Error) => reason.message,
    );
    expect(error).toContain('The press of Check started no check');
    expect(error).toContain('"guide":"the same","grade":"not-run","status":"","active":"body"');
    expect(presses()).toBe(1);
  });

  it('a check whose end the Guide never shows fails, and says that the Guide was mounted again', async () => {
    const { app } = page((button) => {
      button.setAttribute('aria-disabled', 'true');
      setTimeout(() => button.replaceWith(button.cloneNode(false)), 5);
      setTimeout(() => document.querySelector('[data-learn-check]')!.removeAttribute('aria-disabled'), 10);
    });
    await expect(pressCheckOnce(app)).rejects.toThrow(/shows no end of it.*"guide":"mounted again","grade":"not-run"/);
  });
});
