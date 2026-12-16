// Launch list C33: the launch-day switch that opens the club to search engines.
// Off until Austin sets the Cloudflare variable SEARCH_ENGINES = "on" on PRODUCTION at cutover, and
// even then only for paperbackswap.com itself: the test address and staging stay hidden whatever is set.
import { SITE, PUBLIC_PAGES, ROBOTS_DISALLOW, isPublicPath } from '../lib/public-pages.js';

export const BOOKS_PER_SITEMAP = 40000;

export function searchEnginesOn(env = {}, host = '') {
  return env.SEARCH_ENGINES === 'on' && /^(www\.)?paperbackswap\.com$/i.test(host);
}

export function robotsTxt(on) {
  if (!on) return 'User-agent: *\nDisallow: /\n';
  return ['User-agent: *', ...ROBOTS_DISALLOW.map((p) => `Disallow: ${p}`), '', `Sitemap: ${SITE}/sitemap.xml`, ''].join('\n');
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const urlset = (urls) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${xml(u)}</loc></url>`).join('\n')}\n</urlset>\n`;

/** sitemap.xml (an index), sitemap-pages.xml, and sitemap-books-N.xml (every book with a copy or a wish). */
export async function sitemap(db, path) {
  if (path === '/sitemap.xml') {
    const [{ n }] = await db.query(`SELECT count(*)::int AS n FROM works`);
    const parts = ['sitemap-pages.xml', ...Array.from({ length: Math.ceil(n / BOOKS_PER_SITEMAP) }, (_, i) => `sitemap-books-${i + 1}.xml`)];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${parts.map((p) => `<sitemap><loc>${SITE}/${p}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`;
  }
  if (path === '/sitemap-pages.xml') return urlset(PUBLIC_PAGES.map((p) => SITE + p));
  const m = path.match(/^\/sitemap-books-(\d+)\.xml$/);
  if (m) {
    const page = Number(m[1]);
    const rows = await db.query(`SELECT (SELECT min(isbn) FROM editions e WHERE e.work_id = w.id) AS isbn FROM works w ORDER BY w.id LIMIT $1 OFFSET $2`,
      [BOOKS_PER_SITEMAP, (page - 1) * BOOKS_PER_SITEMAP]);
    if (!rows.length) return null;
    return urlset(rows.filter((r) => r.isbn).map((r) => `${SITE}/book/?isbn=${r.isbn}`));
  }
  return null;
}

/** Whether this page may be indexed right now (used to rewrite the page's robots meta tag and header). */
export const indexable = (env, url) => searchEnginesOn(env, url.hostname) && isPublicPath(url.pathname);
