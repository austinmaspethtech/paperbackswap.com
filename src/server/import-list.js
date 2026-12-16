// Launch list C29: bring a Goodreads or StoryGraph list over. The browser reads the file
// (src/lib/reading-export.js); here we match each book to the catalog by ISBN, then by title and
// author, and after the member checks the preview, add to-read books to the Wish List and read
// books to Books I've Read.
import { ClubError, num, one } from './db.js';
import { toIsbn13 } from './metadata.js';
import { addWish } from './club.js';

const MAX_ROWS = 3000;
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const lastName = (a) => norm(a).split(' ').filter((w) => w.length > 1).pop() || '';

/** Match the file's books to the catalog. Nothing is saved. */
export async function previewImport(db, memberId, rows) {
  if (!Array.isArray(rows) || !rows.length) throw new ClubError('bad_request');
  const books = rows.slice(0, MAX_ROWS).map((r, i) => ({
    i, title: String(r?.title || '').slice(0, 300), author: String(r?.author || '').slice(0, 200),
    isbn: toIsbn13(r?.isbn) || null, shelf: ['to-read', 'read', 'reading'].includes(r?.shelf) ? r.shelf : 'to-read', ebook: !!r?.ebook,
  }));
  // 1. By ISBN.
  const isbns = [...new Set(books.map((b) => b.isbn).filter(Boolean))];
  const byIsbn = new Map();
  if (isbns.length) {
    for (const e of await db.query(`SELECT e.isbn, w.id, w.title, w.author FROM editions e JOIN works w ON w.id = e.work_id WHERE e.isbn = ANY($1::text[])`, [`{${isbns.join(',')}}`])) {
      byIsbn.set(e.isbn, { workId: num(e.id), title: e.title, author: e.author });
    }
  }
  // 2. By title and the author's last name (the catalog's search column keeps it index-friendly).
  const rest = books.filter((b) => !(b.isbn && byIsbn.has(b.isbn)) && norm(b.title).length >= 2);
  const byTitle = new Map();
  if (rest.length) {
    const titles = rest.map((b) => norm(b.title.split(':')[0]));
    const names = rest.map((b) => lastName(b.author));
    const found = await db.query(
      `SELECT x.k, w.id, w.title, w.author
       FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS x(t, a, k)
       JOIN LATERAL (
         SELECT w.id, w.title, w.author FROM works w
         WHERE w.search @@ plainto_tsquery('english', x.t) AND (x.a = '' OR lower(w.author) LIKE '%' || x.a || '%')
         ORDER BY length(w.title), w.id LIMIT 8) w ON true`,
      [`{${titles.map(pgText).join(',')}}`, `{${names.map(pgText).join(',')}}`]);
    // Same title (ignoring case, accents, punctuation and any subtitle).
    for (const f of found) {
      const b = rest[num(f.k) - 1];
      if (byTitle.has(b.i)) continue;
      if (norm(f.title.split(':')[0]) === titles[num(f.k) - 1] || norm(f.title) === norm(b.title)) byTitle.set(b.i, { workId: num(f.id), title: f.title, author: f.author });
    }
  }
  // What the member already has.
  const ids = [...new Set([...byIsbn.values(), ...byTitle.values()].map((m) => m.workId))];
  const [wished, read] = ids.length ? await Promise.all([
    db.query(`SELECT work_id FROM wishes WHERE member_id = $1 AND work_id = ANY($2::bigint[])`, [memberId, `{${ids.join(',')}}`]),
    db.query(`SELECT work_id FROM member_lists WHERE member_id = $1 AND list = 'read' AND work_id = ANY($2::bigint[])`, [memberId, `{${ids.join(',')}}`]),
  ]) : [[], []];
  const wishedSet = new Set(wished.map((r) => num(r.work_id)));
  const readSet = new Set(read.map((r) => num(r.work_id)));

  const matched = [], unmatched = [];
  const seen = new Set();
  for (const b of books) {
    const m = (b.isbn && byIsbn.get(b.isbn)) || byTitle.get(b.i);
    if (!m) {
      unmatched.push({ title: b.title, author: b.author, isbn: b.isbn, shelf: b.shelf,
        why: b.ebook ? 'ebook' : b.isbn ? 'not_in_catalog' : 'no_isbn' });
      continue;
    }
    const key = `${m.workId}:${b.shelf}`;
    if (seen.has(key)) continue;
    seen.add(key);
    matched.push({ workId: m.workId, title: m.title, author: m.author, shelf: b.shelf, by: b.isbn && byIsbn.has(b.isbn) ? 'isbn' : 'title',
      already: b.shelf === 'to-read' ? wishedSet.has(m.workId) : readSet.has(m.workId) });
  }
  return { matched, unmatched, total: books.length, cut: rows.length > MAX_ROWS };
}

// A Postgres array literal element, quoted.
function pgText(s) { return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`; }

/**
 * Add the checked books: to-read → Wish List (until it's full; the rest go to the Reminder List),
 * read → Books I've Read. Currently reading is left alone.
 */
export async function applyImport(db, memberId, items, now = new Date()) {
  if (!Array.isArray(items)) throw new ClubError('bad_request');
  const out = { wished: 0, reminders: 0, read: 0, skipped: 0 };
  for (const it of items.slice(0, 1000)) {
    const workId = num(it?.workId);
    if (!workId) { out.skipped++; continue; }
    if (it.shelf === 'read') {
      const r = await db.query(`INSERT INTO member_lists (member_id, work_id, list, added_at) SELECT $1, id, 'read', $3 FROM works WHERE id = $2 ON CONFLICT DO NOTHING RETURNING id`, [memberId, workId, now]);
      if (r.length) { out.read++; await db.query(`DELETE FROM member_lists WHERE member_id = $1 AND work_id = $2 AND list = 'tbr'`, [memberId, workId]); } else out.skipped++;
      continue;
    }
    if (it.shelf !== 'to-read') { out.skipped++; continue; }
    try {
      const r = await addWish(db, memberId, workId, now);
      if (r.wishId) out.wished++; else out.skipped++;
    } catch (e) {
      if (!(e instanceof ClubError) || e.message !== 'wish_limit') throw e;
      const r = await db.query(`INSERT INTO member_lists (member_id, work_id, list, added_at) VALUES ($1, $2, 'reminder', $3) ON CONFLICT DO NOTHING RETURNING id`, [memberId, workId, now]);
      if (r.length) out.reminders++; else out.skipped++;
    }
  }
  return out;
}
