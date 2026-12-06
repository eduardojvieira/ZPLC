/** The size of a variable label in a Ladder cell: DESIGN.md's text floor, `--font-size-caption` (UX-006). */
export const LABEL_FONT_SIZE = 11;

/** The most characters a variable label shows under a contact or a coil: 10 monospace characters at 11 px fit the 80 px cell. */
export const MAX_LABEL = 10;

/**
 * A variable name as it fits its room: one longer than `max` keeps its start and its end around an ellipsis, so two names that
 * differ near the end (`Valve_Out1A`, `Valve_Out2A`) stay apart (UXV F-032).
 */
export const fitLabel = (name: string, max = MAX_LABEL): string =>
  name.length > max ? `${name.slice(0, Math.ceil((max - 1) / 2))}…${name.slice(name.length - Math.floor((max - 1) / 2))}` : name;
