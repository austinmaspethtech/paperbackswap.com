// Reads a Goodreads or StoryGraph export (CSV) in the browser (launch list C29). Nothing is sent
// anywhere until the member checks the list: only title, author, ISBN and shelf go to our server.

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

// Goodreads writes ISBNs as ="0441013597" so spreadsheets keep the leading zero.
const cleanIsbn = (v) => String(v || '').replace(/^="?|"$/g, '').replace(/[^0-9Xx]/g, '').toUpperCase();
// "Outlander (Outlander, #1)" → "Outlander"
export const cleanTitle = (t) => String(t || '').replace(/\s*\([^()]*#\s*\d+(\.\d+)?\)\s*$/, '').replace(/\s+/g, ' ').trim();

const SHELF = { 'to-read': 'to-read', 'want-to-read': 'to-read', read: 'read', 'currently-reading': 'reading', 'did-not-finish': 'skip' };

/**
 * The books in an export: [{ title, author, isbn, shelf }] where shelf is 'to-read', 'read' or
 * 'reading'. Returns { source, books } or throws 'not_an_export'.
 */
export function readExport(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('not_an_export');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names) => names.map((n) => head.indexOf(n)).find((i) => i >= 0) ?? -1;
  const goodreads = head.includes('exclusive shelf');
  const storygraph = head.includes('read status');
  if (!goodreads && !storygraph) throw new Error('not_an_export');
  const t = col('title'), a = col('author', 'authors'), i13 = col('isbn13'), i10 = col('isbn', 'isbn/uid');
  const sh = col('exclusive shelf', 'read status'), fmt = col('format', 'binding');
  if (t < 0) throw new Error('not_an_export');
  const books = [];
  for (const r of rows.slice(1)) {
    const shelf = SHELF[String(r[sh] || '').trim().toLowerCase()] || 'to-read';
    if (shelf === 'skip') continue;
    const format = String(r[fmt] || '').toLowerCase();
    const isbn = cleanIsbn(r[i13]) || cleanIsbn(r[i10]);
    books.push({
      title: cleanTitle(r[t]).slice(0, 300), author: String(r[a] || '').split(',')[0].trim().slice(0, 200),
      isbn: /^(\d{9}[\dX]|\d{13})$/.test(isbn) ? isbn : '', shelf,
      ebook: /kindle|ebook|digital/.test(format),
    });
  }
  return { source: goodreads ? 'Goodreads' : 'StoryGraph', books: books.filter((b) => b.title) };
}
