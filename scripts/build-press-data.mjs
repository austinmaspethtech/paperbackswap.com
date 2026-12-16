// Builds src/data/press.json from a one-time read of the old Press & Media pages (Dec 16, 2026,
// Austin asked). Inputs live outside the repo (they hold the full article text, which we don't
// publish): node scripts/build-press-data.mjs <scrape.json> <links.json> <pasted-list.txt>
// For each piece we keep only the outlet, date, headline, byline, one or two sentences quoted
// word for word, and links. Quotes are checked to be exact substrings of the stored text.
import { readFileSync, writeFileSync } from 'node:fs';

const [scrapePath, linksPath, listPath] = process.argv.slice(2);
const scrape = JSON.parse(readFileSync(scrapePath, 'utf8'));
const links = linksPath ? JSON.parse(readFileSync(linksPath, 'utf8')) : {};
const list = listPath ? readFileSync(listPath, 'utf8') : '';

const PBS = /paper\s*back\s*swap|\bPBS\b/i;
const norm = (s) => s.replace(/[ \t ]+/g, ' ').trim();

// Obvious typos in outlet names on the old page (names only; quotes and headlines are never changed).
const OUTLET_FIX = {
  'The Christina Science Monito': 'The Christian Science Monitor',
  'The Chrisitan Science Monitor': 'The Christian Science Monitor',
  'Hartfort Courant.com': 'Hartford Courant.com',
  'Cutlure and Lifestyle': 'Culture and Lifestyle',
  'Simlify 101': 'Simplify 101',
  'CBS 4 Monring News - Project Green/Denver': 'CBS 4 Morning News - Project Green/Denver',
  'INDYSTAR.comindystar.com': 'IndyStar.com',
  'Better homes and Gardens': 'Better Homes and Gardens',
  'People Magazine': 'People',
  'Early Retirement Extrreme': 'Early Retirement Extreme',
  'The Daily Independant': 'The Daily Independent',
  'Shoesstring Magazine': 'Shoestring Magazine',
  'Blurridgenow,com': 'BlueRidgeNow.com',
  'Northen Colorado Woman Newspaper': 'Northern Colorado Woman Newspaper',
  'NBC 11 Alive - Altlanta, GA': 'NBC 11 Alive - Atlanta, GA',
  'ABC 15.com/Pheonix': 'ABC 15.com/Phoenix',
};

function sentences(body) {
  const out = [];
  body.split(/\n+/).forEach((para, pi) => {
    const p = norm(para);
    if (!p) return;
    for (const m of p.matchAll(/.+?(?:[.!?]["”’)]?(?=\s+["“‘(]?[A-Z0-9])|$)/g)) {
      const s = m[0].trim();
      if (s) out.push({ pi, s });
    }
  });
  return out;
}
const dropBullet = (s) => s.replace(/^(?:[*•\-–]\s*)+/, '').trim();
function pickQuote(body) {
  const ss = sentences(body || '');
  const ok = (s, lo, hi) => PBS.test(s) && s.length >= lo && s.length <= hi && !s.endsWith(':') && !/^https?:\/\/\S+$/.test(s);
  let i = ss.findIndex(({ s }) => ok(s, 50, 260));
  if (i < 0) i = ss.findIndex(({ s }) => ok(s, 30, 300));
  if (i < 0) return '';
  let q = dropBullet(ss[i].s);
  const next = ss[i + 1];
  if (q.length < 110 && next && next.pi === ss[i].pi && q.length + next.s.length <= 260) q += ' ' + next.s;
  const flat = norm(body.replace(/\n+/g, ' '));
  if (!flat.includes(q)) throw new Error('quote not found verbatim: ' + q.slice(0, 60));
  return q;
}

const iso = (mdY) => { const [m, d, y] = mdY.split('/').map(Number); return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; };
const httpOnly = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const waybackUrl = (w) => (w && typeof w === 'object' && /^https?:\/\/web\.archive\.org\//.test(w.url) ? w.url.replace(/^http:/, 'https:') : '');

const items = [];
for (const id of scrape.order) {
  const v = scrape.items[String(id)];
  const m = v.meta.match(/^(.*?)\s*\(([^)]*)\)\s*-\s*(\d+\/\d+\/\d{4})\s*by\s*([\s\S]*)$/);
  if (!m) throw new Error('unparsed meta for ' + id);
  const outlet = norm(m[1]);
  const author = norm(m[4].replace(/::\s*Media Content/i, ''));
  const ls = (links[id] || []).filter((l) => httpOnly(l.href));
  const article = ls.find((l) => l.where !== 'span' && new URL(l.href).pathname.length > 1) || ls.find((l) => new URL(l.href).pathname.length > 1);
  const home = ls.find((l) => l.where === 'span') || ls[0];
  const best = article || home;
  const video = v.media.map((s) => s.match(/youtube\.com\/embed\/([\w-]{6,20})/)).find(Boolean);
  const isSyndicatedPbs = /^PaperBackSwap\.com$/i.test(author);
  items.push({
    id,
    outlet: OUTLET_FIX[outlet] || outlet,
    kind: m[2] || 'Other',
    date: iso(m[3]),
    title: norm(v.title) || '',
    by: author && !/^staff$/i.test(author) ? author : '',
    quote: isSyndicatedPbs ? '' : pickQuote(v.body),
    url: best ? httpOnly(best.href) : '',
    urlIsArticle: Boolean(article),
    reachable: best ? Boolean(best.alive) : null,
    archived: best ? waybackUrl(best.wayback) : '',
    youtube: video ? video[1] : '',
    pbsRelease: isSyndicatedPbs,
  });
}

// Entries on the old list with no page of their own (outlet and date only).
for (const line of list.split('\n')) {
  const m = line.match(/^\* ([^[\]]+?) - (\d+\/\d+\/\d{4})\s*$/);
  if (!m) continue;
  const idx = list.indexOf(line);
  const following = list.slice(idx + line.length + 1).split('\n')[0] || '';
  if (/press_media_detail/.test(following)) continue;
  const t = following.match(/^\[([^\]]+)\]/);
  const raw = following.match(/^(https?:\/\/\S+)/);
  items.push({ id: null, outlet: norm(m[1]), kind: 'Other', date: iso(m[2]), title: t && !/paperbackswap\.com/i.test(t[1]) ? t[1] : '', by: '', quote: '', url: raw ? httpOnly(raw[1]) : '', urlIsArticle: Boolean(raw), reachable: null, archived: '', youtube: '', pbsRelease: false });
}
items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
writeFileSync(new URL('../src/data/press.json', import.meta.url), JSON.stringify(items, null, 0).replace(/\},\{/g, '},\n{') + '\n');
console.log(items.length, 'items,', items.filter((i) => i.quote).length, 'with quotes,', items.filter((i) => i.url).length, 'with links,', items.filter((i) => i.archived).length, 'with archived copies');
