import type { CommandId } from '../commands/registry';
import { focusFromProgram } from '../ui/logic/programFocus';

/** The commands whose behaviour lives in the toolbar (UX-015). */
export const TOOLBAR_COMMANDS = [
  'file.save',
  'file.saveAll',
  'build.compile',
  'build.generateSt',
  'build.downloadProgram',
  'build.viewAssembly',
  'online.simulation',
  'online.hardware',
  'online.connect',
  'online.disconnect',
  'online.deploy',
  'online.restartSimulator',
  'debug.rebuildAndRestart',
  'debug.run',
  'debug.pause',
  'debug.stop',
  'debug.step',
  'debug.reset',
  'debug.liveValues',
] as const satisfies readonly CommandId[];
export type ToolbarCommandId = (typeof TOOLBAR_COMMANDS)[number];

/**
 * Moves the focus to a control of the bar after a keyboard action, unless the user moved it elsewhere meanwhile (a palette or
 * dialog that opened): it moves when the focus is still where the action started, on nothing, or on the bar.
 */
export function focusIfStillOnBar(button: HTMLButtonElement | null, origin: Element | null) {
  const active = document.activeElement;
  const moved = active && active !== origin && active !== document.body && !button?.closest('[role="toolbar"]')?.contains(active);
  if (button && !moved) focusFromProgram(button);
}
