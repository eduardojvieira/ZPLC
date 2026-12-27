/**
 * ZPLC nearest names
 *
 * SPDX-License-Identifier: MIT
 *
 * The message of a name that does not exist lists the valid names closest to it, by edit distance (a name is written
 * with any case in IEC 61131-3, so the case does not count).
 */

/** The Levenshtein distance of two names, ignoring case. */
export function editDistance(a: string, b: string): number {
    const x = a.toUpperCase();
    const y = b.toUpperCase();
    let previous = Array.from({ length: y.length + 1 }, (_, index) => index);
    for (let i = 1; i <= x.length; i++) {
        const row = [i];
        for (let j = 1; j <= y.length; j++) {
            row.push(Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1)));
        }
        previous = row;
    }
    return previous[y.length]!;
}

/**
 * Up to `limit` of `candidates` nearest to `name`, the closest first and, among equals, in alphabetical order. A name
 * farther than a third of its length, or with no letter in common, is not near: nothing is listed for a name that resembles none.
 */
export function nearestNames(name: string, candidates: Iterable<string>, limit = 3): string[] {
    const reach = Math.ceil(name.length / 3);
    const near = new Map<string, { name: string; distance: number }>();
    for (const candidate of candidates) {
        const distance = editDistance(name, candidate);
        if (distance <= reach && distance > 0 && distance < name.length && !near.has(candidate.toUpperCase()))
            near.set(candidate.toUpperCase(), { name: candidate, distance });
    }
    return [...near.values()]
        .sort((a, b) => a.distance - b.distance || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
        .slice(0, limit)
        .map((entry) => entry.name);
}
