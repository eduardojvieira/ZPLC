import { afterEach, describe, expect, it, mock } from 'bun:test';

import { projectLoaderStub } from '../test/projectLoaderStub';

// The hook module imports the store, which imports the bundled-example loader that only exists under Vite (import.meta.glob).
await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { useAppSettings } = await import('../store/useAppSettings');
const { breakpointHoverMessage } = await import('../utils/breakpoints');
const { describeBreakpointSyncFailure } = await import('./useDebugControllerBreakpoints');

// UXV F-091: in a project with more than one task the native runtime refuses breakpoints (native_runtime_session.c); the person
// reads why in the Output tab, on the dot of an ST or IL line and on an LD rung. In Spanish that reason was English.
const SEVERAL = new Error('breakpoint operation requires an unambiguous task');

afterEach(() => useAppSettings.getState().update({ language: 'en' }));

describe('the refusal of breakpoints in the language of the interface (UXV F-091)', () => {
  it('F-091 says in Spanish that breakpoints need a program with one task', () => {
    useAppSettings.getState().update({ language: 'es' });
    expect(describeBreakpointSyncFailure(SEVERAL)).toBe(
      'la simulación se detiene en los puntos de interrupción solo en un programa con una tarea, y este tiene varias',
    );
    expect(describeBreakpointSyncFailure(new Error('timeout'))).toBe('el runtime los rechazó (timeout)');
  });

  it('F-091 the hover of an ST or IL dot is in Spanish', () => {
    useAppSettings.getState().update({ language: 'es' });
    expect(breakpointHoverMessage(7, null)).toBe('Punto de interrupción en la línea 7');
    expect(breakpointHoverMessage(7, 'motivo')).toBe('El punto de interrupción de la línea 7 no está activo: motivo');
  });

  it('F-091 keeps the English wording', () => {
    expect(describeBreakpointSyncFailure(SEVERAL)).toBe(
      'the simulation stops at breakpoints only in a program with one task, and this one has several',
    );
    expect(breakpointHoverMessage(7, 'why')).toBe('Breakpoint at line 7 is not active: why');
  });
});
