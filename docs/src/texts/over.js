const isGroup = (value) => typeof value === 'object' && value !== null;

/** `texts` over `base`: every text of `base`, replaced where `texts` has it. */
export function over(base, texts) {
  if (!isGroup(base)) return texts ?? base;
  if (!isGroup(texts)) return base;
  const merged = Object.keys(base).map((key) => [key, over(base[key], texts[key])]);
  return Array.isArray(base) ? merged.map(([, value]) => value) : Object.fromEntries(merged);
}
