import { afterEach, describe, expect, it } from 'bun:test';

import { stubProjectLoader } from '../test/dom';

await stubProjectLoader();
const { reportBreakpointSync } = await import('../hooks/useDebugControllerBreakpoints');
const { useAppSettings } = await import('../store/useAppSettings');
const { useIDEStore } = await import('../store/useIDEStore');
const { translatorFor } = await import('../i18n');

// UXV F-091: the reason why breakpoints are not active is kept in the store at sync time; a change of the interface language
// must show it in the new language without another sync.
const SEVERAL = new Error('breakpoint operation requires an unambiguous task');
const sinks = {
  addConsoleEntry: () => undefined,
  setBreakpointsInactiveReason: (reason: string | null) => useIDEStore.getState().setBreakpointsInactiveReason(reason),
};
const reason = () => useIDEStore.getState().debug.breakpointsInactiveReason;

afterEach(() => {
  reportBreakpointSync({ pcs: [], error: null, sent: true }, sinks);
  useAppSettings.getState().update({ language: 'en' });
});

describe('the reason breakpoints are not active follows the language (UXV F-091)', () => {
  it('F-091 a language switch rewrites the kept reason', () => {
    useAppSettings.getState().update({ language: 'en' });
    reportBreakpointSync({ pcs: [12], error: SEVERAL, sent: true }, sinks);
    expect(reason()).toBe(translatorFor('en').t('refusal.simulation.BREAKPOINTS_ONE_TASK'));
    useAppSettings.getState().update({ language: 'es' });
    expect(reason()).toBe(translatorFor('es').t('refusal.simulation.BREAKPOINTS_ONE_TASK'));
  });

  it('F-091 a reason cleared by a later sync stays cleared when the language changes', () => {
    reportBreakpointSync({ pcs: [12], error: SEVERAL, sent: true }, sinks);
    reportBreakpointSync({ pcs: [12], error: null, sent: true }, sinks);
    useAppSettings.getState().update({ language: 'es' });
    expect(reason()).toBeNull();
  });

  it('F-091 a reason the store dropped on its own is not brought back by a language change', () => {
    reportBreakpointSync({ pcs: [12], error: SEVERAL, sent: true }, sinks);
    useIDEStore.getState().setBreakpointsInactiveReason(null);
    useAppSettings.getState().update({ language: 'es' });
    expect(reason()).toBeNull();
  });
});
