// Browser-only state for the test site. Everything lives in localStorage; nothing is sent anywhere.
import { SAMPLE_MEMBER } from './sample.js';

const KEY = 'pbs-test-state-v1';

export function getState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return structuredClone(SAMPLE_MEMBER);
}

export function saveState(s) {
  // The real site never keeps sample clicks (and Base.astro clears any left from the prototype).
  if (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-live')) return s;
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export function update(fn) {
  return saveState(fn(getState()));
}

export function setMembership(m) {
  return update((s) => ({ ...s, membership: m, freeSwaps: m === 'limited' ? 30 : m === 'alacarte' ? 2 : 0 }));
}

export function reset() {
  localStorage.removeItem(KEY);
}
