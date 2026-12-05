// The captures that the landing page shows (PUB-003): pictures of the application taken from the release candidate by
// `bun run docs:screenshots` (`-- --editors`, `-- --learn`, `-- --site`). While a capture is pending its marker stands here and
// the page shows no picture of it, as before the capture run. The docs commit of the cut swaps each marker for one entry,
// `<name>: '<file>',` (specs/014-zplc-2-1-release-quality/cut-plan.md), and nothing else changes in this file.
export const CAPTURED = {
  // capture-pending: editors/st-en.png (PUB-003)
  // capture-pending: editors/st-en-dark.png (PUB-003)
  // capture-pending: editors/st-es.png (PUB-003)
  // capture-pending: editors/st-es-dark.png (PUB-003)
  // capture-pending: editors/il-en.png (PUB-003)
  // capture-pending: editors/il-en-dark.png (PUB-003)
  // capture-pending: editors/il-es.png (PUB-003)
  // capture-pending: editors/il-es-dark.png (PUB-003)
  // capture-pending: editors/ld-en.png (PUB-003)
  // capture-pending: editors/ld-en-dark.png (PUB-003)
  // capture-pending: editors/ld-es.png (PUB-003)
  // capture-pending: editors/ld-es-dark.png (PUB-003)
  // capture-pending: editors/fbd-en.png (PUB-003)
  // capture-pending: editors/fbd-en-dark.png (PUB-003)
  // capture-pending: editors/fbd-es.png (PUB-003)
  // capture-pending: editors/fbd-es-dark.png (PUB-003)
  // capture-pending: editors/sfc-en.png (PUB-003)
  // capture-pending: editors/sfc-en-dark.png (PUB-003)
  // capture-pending: editors/sfc-es.png (PUB-003)
  // capture-pending: editors/sfc-es-dark.png (PUB-003)
  // capture-pending: learn/lesson-checked-en.png (PUB-003)
  // capture-pending: learn/lesson-checked-en-dark.png (PUB-003)
  // capture-pending: learn/lesson-checked-es.png (PUB-003)
  // capture-pending: learn/lesson-checked-es-dark.png (PUB-003)
  // capture-pending: landing/plant-at-speed-en.png (PUB-003)
  // capture-pending: landing/plant-at-speed-es.png (PUB-003)
  // capture-pending: landing/plant-in-motion-en.webp (PUB-003)
  // capture-pending: landing/plant-in-motion-es.webp (PUB-003)
};

/** The file of a capture once it is taken, else undefined. */
const taken = (captured, file) => (Object.values(captured).includes(file) ? file : undefined);
/** A capture in the light and the dark theme of the page, shown only when both are taken. */
function pair(captured, base) {
  const light = taken(captured, `${base}.png`);
  const dark = taken(captured, `${base}-dark.png`);
  return light && dark ? { light, dark } : undefined;
}

/** The captures of one language of the page: each one undefined while it is pending. */
export function landingCaptures(lang, captured = CAPTURED) {
  return {
    editor: (id) => pair(captured, `editors/${id}-${lang}`),
    lessonChecked: pair(captured, `learn/lesson-checked-${lang}`),
    plantAtSpeed: taken(captured, `landing/plant-at-speed-${lang}.png`),
    plantInMotion: taken(captured, `landing/plant-in-motion-${lang}.webp`),
  };
}
