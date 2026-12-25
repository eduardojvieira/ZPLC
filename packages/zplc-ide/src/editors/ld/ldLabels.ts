/** How the file writes that an input takes the power of the rung; a person reads and types `ld.rungPower`. */
export const RUNG_POWER = 'CONNECTED';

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

/** The characters of one line under a contact or a coil: 11 of them are 73 px of the 80 of the cell, a space clear of the next label. */
export const LABEL_LINE = 11;

/** Whether a word ends before `at`: after a `_` or a `.`, at a space, or where a capital begins the next one. */
const wordEnds = (name: string, at: number): boolean => /^(?:[_.].|.\s|[a-z\d][A-Z])/.test(name.slice(at - 1, at + 1));

/** A name whole, on one line or on two. One that two lines do not hold keeps its start and its end. */
export function wrapLabel(name: string, max = LABEL_LINE): string[] {
  if (name.length <= max) return [name];
  let cut = max;
  while (cut > name.length - max && cut > 1 && !wordEnds(name, cut)) cut -= 1;
  if (name.length > 2 * max || !wordEnds(name, cut)) cut = max;
  const rest = name.slice(cut).trimStart();
  return [name.slice(0, cut), rest.length > max ? `…${rest.slice(1 - max)}` : rest];
}

/**
 * A live value as it fits its room. A number is never cut, which would show another number: one too long is written in the E
 * notation of an IEC REAL literal, as many digits as fit (`12285000` in five characters is `1.2E7`). Other text is cut as a name.
 */
export function fitValue(text: string, max: number): string {
  if (text.length <= max || !/^-?\d+(\.\d+)?$/.test(text)) return fitLabel(text, max);
  const value = Number(text);
  const written = (digits: number) => value.toExponential(digits).replace('e+', 'E').replace('e-', 'E-');
  for (let digits = Math.min(max, 20); digits > 0; digits -= 1) if (written(digits).length <= max) return written(digits);
  // the shortest exact-order form, even when it is wider than the room: a wrong number is worse than a tight one
  return written(0);
}

/** A box's inner room for text: 3 px from each inner edge of a 76 px box, and 3 px at least between two texts of a row. */
export const BOX_TEXT_ROOM = 70;
export const BOX_TEXT_GAP = 3;
/** Monospace characters of 11 px text, 0.602 em each, that fit `width` px. */
export const charactersIn = (width: number): number => Math.floor(width / (LABEL_FONT_SIZE * 0.602));
/** The characters two texts of one row share: 10 in the 70 px room. */
export const ROW_PAIR = charactersIn(BOX_TEXT_ROOM - BOX_TEXT_GAP);
