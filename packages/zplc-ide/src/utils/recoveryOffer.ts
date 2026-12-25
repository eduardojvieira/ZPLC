/**
 * What the user is offered after a crash (IDE-006): one row per modified file whose kept content is worth restoring.
 * Pure: the component reads the files and does the restoring.
 */
import type { RecoveryEntry } from '../../electron/recoveryStoreProtocol';
import type { Locale } from '../i18n/locale';
import { translate } from '../i18n/translate';
import { formatTime } from '../i18n/vocabulary';

export interface OfferRow {
  path: string;
  name: string;
  content: string;
  savedAt: number;
  /** What the disk held when the copy was made (`RecoveryEntry.disk`). */
  disk?: string | null;
}
export interface Offer {
  rows: OfferRow[];
  /** Paths whose entry is of no use: remove them without asking. */ drop: string[];
}

/**
 * `disk` holds the current content of each file the entries name: a missing key means it could not be read (the entry
 * stays for the next start), and `null` that the file is no longer in the project. An entry equal to the file was saved
 * before the crash; one for a file that is gone has nowhere to be restored to. Neither is worth a question. `document` tells the files
 * that can be restored without being on disk: a scene that was never saved.
 */
export function offerRows(
  entries: readonly RecoveryEntry[],
  disk: ReadonlyMap<string, string | null>,
  document: (path: string) => boolean = () => false,
): Offer {
  const rows: OfferRow[] = [];
  const drop: string[] = [];
  for (const entry of [...entries].sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))) {
    const current = disk.get(entry.path);
    if (current === undefined) continue; // not readable now: neither offered nor removed, so that the next start can try again
    if (current === null ? document(entry.path) : current !== entry.content)
      rows.push({
        path: entry.path,
        name: entry.path.split('/').at(-1) ?? entry.path,
        content: entry.content,
        savedAt: entry.savedAt,
        disk: entry.disk,
      });
    else drop.push(entry.path);
  }
  return { rows, drop };
}

const isSameDay = (moment: Date, today: Date) =>
  moment.getFullYear() === today.getFullYear() && moment.getMonth() === today.getMonth() && moment.getDate() === today.getDate();

/** The clock time of a moment on the same day as `now`, the date and time of an earlier one, in the app's `locale`. */
export function formatKeptAt(savedAt: number, locale: Locale, now: number = Date.now()): string {
  const moment = new Date(savedAt);
  return isSameDay(moment, new Date(now))
    ? new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(moment)
    : formatTime(moment, locale);
}

/** The line under a file name: where it is and when its content was kept, "at" a time of today and "on" an earlier date. */
export function keptAtLine(path: string, savedAt: number, locale: Locale, now: number = Date.now()): string {
  const time = formatKeptAt(savedAt, locale, now);
  return isSameDay(new Date(savedAt), new Date(now))
    ? translate(locale, 'recovery.keptAt', { path, time })
    : translate(locale, 'recovery.keptOn', { path, date: time });
}
