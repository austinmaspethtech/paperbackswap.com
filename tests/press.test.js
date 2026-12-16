import { describe, it, expect } from 'vitest';
import press from '../src/data/press.json';
import testimonials from '../src/data/testimonials.json';
import { FEATURED_IN, COVERS, TV_CLIPS } from '../src/data/press-extras.js';
import { PRESS_RELEASES } from '../src/data/press-releases.js';

describe('Press & Media data', () => {
  const ids = press.filter((p) => p.id).map((p) => p.id);
  it('has every story once, newest first, with outlet and date', () => {
    expect(press.length).toBeGreaterThan(550);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of press) {
      expect(p.outlet).toBeTruthy();
      expect(p.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const dates = press.map((p) => p.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
  it('keeps quotes short (a sentence or two), never whole articles', () => {
    for (const p of press) expect(p.quote.length).toBeLessThanOrEqual(300);
  });
  it('only links to http(s) addresses, and archived copies only to the Wayback Machine', () => {
    for (const p of press) {
      if (p.url) expect(p.url).toMatch(/^https?:\/\//);
      if (p.archived) expect(p.archived).toMatch(/^https:\/\/web\.archive\.org\//);
      if (p.youtube) expect(p.youtube).toMatch(/^[\w-]{6,20}$/);
    }
  });
  it('names in "Featured in" and the covers all point at real stories', () => {
    for (const f of FEATURED_IN) for (const id of f.ids) expect(ids).toContain(id);
    for (const c of COVERS) expect(ids).toContain(c.id);
  });
  it('has the TV clips, press releases and testimonials', () => {
    expect(TV_CLIPS.length).toBe(11);
    expect(PRESS_RELEASES.length).toBe(4);
    expect(testimonials.length).toBe(25);
    for (const t of testimonials) { expect(t.by).toBeTruthy(); expect(t.text.length).toBeGreaterThan(0); }
  });
  it('Home carousel leaves out testimonials that quote a price (QA round 7 #7)', async () => {
    const src = (await import('node:fs')).readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
    expect(src).toMatch(/!\/\[\$¢\]\/\.test/);
    const shown = testimonials.filter((t) => t.text.join(' ').length <= 450 && !/[$¢]/.test(t.text.join(' ')));
    expect(shown.some((t) => /50¢/.test(t.text.join(' ')))).toBe(false);
    expect(shown.length).toBeGreaterThan(5);
  });
});
