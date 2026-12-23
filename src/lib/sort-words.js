// Shared word-order helpers for My Bookshelf pages and My History sorting.

/** Sort key for a title: lower case, accents folded, leading punctuation and The/A/An dropped. */
export function sortKey(title) {
  const t = String(title || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/^[^\p{L}\p{N}]+/u, '');
  return t.replace(/^(the|a|an)\s+/, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
}

/** Dictionary guide word: the first word of the sort key (capitalized), cut at 10 letters. */
export function guideWord(title) {
  const w = sortKey(title).split(/\s+/)[0].replace(/[^\p{L}\p{N}']+$/u, '').slice(0, 10);
  return w ? w[0].toUpperCase() + w.slice(1) : '#';
}

/** Comparator for History rows (`person`, `title`); rows without a value go last. */
export function historyOrder(by) {
  const LAST = '\uffff';
  const person = (r) => (r.person || LAST).toLowerCase();
  const title = (r) => (r.title ? sortKey(r.title) : LAST);
  return by === 'person' ? (a, b) => person(a).localeCompare(person(b)) || title(a).localeCompare(title(b))
    : by === 'title' ? (a, b) => title(a).localeCompare(title(b)) : () => 0;
}
