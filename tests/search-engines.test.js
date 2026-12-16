import { describe, it, expect } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { searchEnginesOn, robotsTxt, sitemap, indexable } from '../src/server/search-engines.js';

describe('launch-day search-engine switch', () => {
  it('stays closed unless switched on, and only ever opens on paperbackswap.com', () => {
    expect(searchEnginesOn({}, 'www.paperbackswap.com')).toBe(false);
    expect(searchEnginesOn({ SEARCH_ENGINES: 'on' }, 'paperbackswap-com.paperbackswap.workers.dev')).toBe(false);
    expect(searchEnginesOn({ SEARCH_ENGINES: 'on' }, 'staging.paperbackswap.com')).toBe(false);
    expect(searchEnginesOn({ SEARCH_ENGINES: 'on' }, 'www.paperbackswap.com')).toBe(true);
    expect(robotsTxt(false)).toBe('User-agent: *\nDisallow: /\n');
    const open = robotsTxt(true);
    expect(open).toContain('Disallow: /api/');
    expect(open).toContain('Disallow: /library-card');
    expect(open).toContain('Sitemap: https://www.paperbackswap.com/sitemap.xml');
    expect(open).not.toMatch(/Disallow: \/\n/);
  });

  it('indexes public pages and books only, never member pages', () => {
    const env = { SEARCH_ENGINES: 'on' };
    const at = (p) => indexable(env, new URL('https://www.paperbackswap.com' + p));
    for (const p of ['/', '/index.html', '/find/', '/help/index.html', '/book/', '/book/to-kill-a-mockingbird/']) expect(at(p)).toBe(true);
    for (const p of ['/library-card/', '/staff/index.html', '/account/', '/messages/', '/test-checkout/']) expect(at(p)).toBe(false);
  });

  it('builds the sitemap index, the pages list and book lists from the catalog', async () => {
    const h = await freshDb();
    const a = await h.work('Sample One');
    await h.work('Sample Two');
    expect(await sitemap(h.db, '/sitemap.xml')).toContain('https://www.paperbackswap.com/sitemap-books-1.xml');
    expect(await sitemap(h.db, '/sitemap-pages.xml')).toContain('<loc>https://www.paperbackswap.com/find/</loc>');
    const books = await sitemap(h.db, '/sitemap-books-1.xml');
    expect(books).toContain(`https://www.paperbackswap.com/book/?isbn=${a.isbn}`);
    expect(await sitemap(h.db, '/sitemap-books-2.xml')).toBeNull();
  });
});
