/**
 * The filter of the command palette (UX-015): the person types a few letters of a command and the matches come first.
 * A command matches when its title has the words of the query (or its category and title, so that `build` lists the
 * Build menu); a match at the start of a word ranks higher. Letters scattered over a title are no match: `timer` is not
 * "Show or hide the primary sidebar". Pure, so it is tested without the dialog.
 */
import type { Declaration } from '../project/projectDeclarations';
import type { GlobalVariable } from '../project/globalVariables';
import type { Translator } from '../i18n';
import type { ConfigEditorKind } from '../navigator/configEditors';
import type { FileTreeNode, ZPLCProjectConfig } from '../types';
import type { PaletteGroup } from './paletteSources/contracts';
import type { AppSettings } from '../utils/appSettings';

export interface PaletteEntry {
  id: string;
  title: string;
  category: string;
  /** Other words a person types for it: "zoom" for the size of the font. */
  words?: string;
}

/** Letters without case and accents: `configuracion` finds "Configuración". */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const startsWord = (text: string, at: number): boolean => at === 0 || /[\s\-./()“«_]/.test(text[at - 1]!);

/** Whether the letters abbreviate the text: each one starts a word or is in the word of the letter before it (`cmp`, `np`). */
function abbreviates(letters: string, text: string): boolean {
  let ends: number[] = [];
  for (const [index, letter] of [...letters].entries()) {
    const next: number[] = [];
    let inWord = false;
    for (let at = 0; at < text.length; at++) {
      const start = startsWord(text, at);
      if (start) inWord = false;
      if (text[at] === letter && (inWord || (start && (index === 0 || ends[0]! < at)))) next.push(at);
      if (ends.includes(at)) inWord = true;
    }
    if (next.length === 0) return false;
    ends = next;
  }
  return true;
}

/** How well a text has the words of a query, whole and in any order; 0 when a word is missing. */
function wordScore(words: readonly string[], text: string): number {
  let score = 0;
  for (const word of words) {
    let at = text.indexOf(word);
    if (at < 0) return 0;
    while (at >= 0 && !startsWord(text, at)) at = text.indexOf(word, at + 1);
    score = Math.max(score, at === 0 ? 3 : at > 0 ? 2 : 1);
  }
  return score + (text === words.join(' ') ? 3 : text.includes(words.join(' ')) ? 1 : 0);
}

/** Above this a row has what was typed; up to it, the row only abbreviates to it. */
const ABBREVIATION = 1;

/** The score of a query against an entry, 0 when it does not match: its title, then its other words, then its category. */
function entryScore(query: string, entry: PaletteEntry): number {
  const words = fold(query).trim().split(/\s+/);
  const title = fold(entry.title).replace(/…$/, '');
  const inTitle = wordScore(words, title);
  if (inTitle) return 30 + inTitle;
  if (entry.words && wordScore(words, fold(entry.words))) return 20;
  if (wordScore(words, fold(`${entry.category} ${entry.title}`))) return 10;
  return abbreviates(words.join(''), title) ? ABBREVIATION : 0;
}

/**
 * The entries that match, best first; with no query, all of them in the order given. The order of equal scores is kept. A row that
 * only abbreviates to the query is listed when no row has what was typed.
 */
export function filterEntries<E extends PaletteEntry>(query: string, entries: readonly E[]): E[] {
  if (query.trim() === '') return [...entries];
  const scored = entries.map((entry) => ({ entry, score: entryScore(query, entry) })).sort((a, b) => b.score - a.score);
  const least = (scored[0]?.score ?? 0) > ABBREVIATION ? ABBREVIATION : 0;
  return scored.filter(({ score }) => score > least).map(({ entry }) => entry);
}

/** The index the arrow keys move to; they wrap around the ends. */
export function nextIndex(current: number, delta: 1 | -1, length: number): number {
  return length === 0 ? 0 : (current + delta + length) % length;
}

/** The kinds of thing the palette finds, in the order its groups come. */
export const GROUP_ORDER: readonly PaletteGroup[] = ['commands', 'files', 'objects', 'io', 'editors', 'lessons', 'preferences', 'scenes'];
/** A group shows this many rows until the person asks for all of them. */
export const GROUP_LIMIT = 8;

export interface GroupedEntry extends PaletteEntry {
  group: PaletteGroup;
}
export interface RankedGroup<E> {
  group: PaletteGroup;
  entries: E[];
  /** How many matched, before the limit. */
  total: number;
}

/** The groups that have a match, in the fixed order; with no query only the commands (a short list on open). */
export function rankGroups<E extends GroupedEntry>(
  query: string,
  entries: readonly E[],
  expanded: ReadonlySet<PaletteGroup> = new Set(),
): RankedGroup<E>[] {
  const searching = query.trim() !== '';
  const ranked: RankedGroup<E>[] = [];
  const found = filterEntries(query, entries);
  for (const group of searching ? GROUP_ORDER : (['commands'] as const)) {
    const matches = found.filter((entry) => entry.group === group);
    if (matches.length === 0) continue;
    const all = !searching || expanded.has(group);
    ranked.push({ group, entries: all ? matches : matches.slice(0, GROUP_LIMIT), total: matches.length });
  }
  return ranked;
}

/** What the providers read, taken once when the palette opens; the actions are what choosing an item does. */
export interface PaletteSnapshot {
  fileTree: FileTreeNode | null;
  /** The scenes of the project folder, by path: the file tree lists none. */
  scenePaths?: readonly string[];
  declarations: readonly Declaration[];
  globals: readonly GlobalVariable[];
  config: ZPLCProjectConfig | null;
  lessons: readonly { id: string; title: string }[];
  t: Translator['t'];
  open: {
    source: (path: string, line: number, column: number) => void;
    editor: (kind: ConfigEditorKind) => void;
    lesson: (id: string) => void;
    preference: (key: keyof AppSettings) => void;
    scenes: () => void;
  };
}
