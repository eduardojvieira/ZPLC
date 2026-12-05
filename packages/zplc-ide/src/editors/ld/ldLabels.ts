/** The size of a variable label in a Ladder cell: DESIGN.md's text floor, `--font-size-caption` (UX-006). */
export const LABEL_FONT_SIZE = 11;

/** The most characters a variable label shows under a contact or a coil: 10 monospace characters at 11 px fit the 80 px cell. */
export const MAX_LABEL = 10;

/** A variable name as it fits its cell: cut with an ellipsis when it is longer than `max`. */
export const fitLabel = (name: string, max = MAX_LABEL): string => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
