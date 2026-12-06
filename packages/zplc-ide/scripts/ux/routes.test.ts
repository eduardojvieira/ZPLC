import { describe, expect, it } from 'bun:test';

import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';
import { ROUTES, SESSION, SIMULATE, stateReason } from './routes';

describe('F-066 a route that needs the running simulation starts it itself', () => {
  it('starts the session in every simulation route that needs it, so that one surface alone is captured too', () => {
    const needing = ROUTES.filter((route) => route.launch === 'simulation');
    expect(needing.map((route) => `${route.surface} ${route.state}`)).toEqual([
      'shell.commandBar running',
      'shell.status running',
      'editor.ld online values',
      'plant.faceplate live',
      'shell.commandBar paused',
    ]);
    for (const route of needing)
      expect([route.surface, route.state, route.script?.includes(SESSION)]).toEqual([route.surface, route.state, true]);
  });

  it('starts it only when no session runs or is paused, and only through the guarded compile and Run', () => {
    expect(SESSION).toContain("['running', 'paused'].includes(getCommandState().vmState)");
    expect(SESSION).toContain(SIMULATE);
  });
});

describe('UXV-003 the routes show the product in the language of the capture', () => {
  it('injects the notifications by the catalogue keys of real notifications, translated in the page, never as English text', () => {
    const routes = ROUTES.filter((route) => route.surface === 'shell.notifications');
    expect(routes.map((route) => route.state)).toEqual(['one', 'many', 'error']);
    for (const { script = '' } of routes) {
      const keys = [...script.matchAll(/"key":"([^"]+)"/g)].map((match) => match[1]!);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) expect({ key, en: key in en, es: key in es }).toEqual({ key, en: true, es: true });
      expect(script).toContain('translate(locale, item.key)');
      expect(script).not.toContain('"title":');
    }
  });
});

describe('the reason a state of screens.md is not produced', () => {
  it('says "needs a board" only for the word board, not for "keyboard"', () => {
    expect(stateReason('plant.editor', 'operated from the keyboard')).toBe('not routed yet');
    expect(stateReason('learn.boardTrack', 'a board')).toMatch(/^needs a board/);
    expect(stateReason('dialog.deploy', 'the board is busy')).toMatch(/^needs a board/);
  });
});
