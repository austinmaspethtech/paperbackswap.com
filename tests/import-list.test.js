import { describe, it, expect, beforeEach } from 'vitest';
import { freshDb } from './helpers/pgdb.js';
import { readExport, parseCsv, cleanTitle } from '../src/lib/reading-export.js';
import { previewImport, applyImport } from '../src/server/import-list.js';

let h;
beforeEach(async () => { h = await freshDb(); });

const GOODREADS = `Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies
1,"Sample Saga (Sample Saga, #1)",Sample Author,"Author, Sample",,"=""""","=""ISBNONE""",0,4.1,Sample Press,Paperback,300,2001,2001,,2024/01/01,to-read,to-read (#1),to-read,,,,0,0
2,"Sample Read Book: A Novel",Pat Writer,"Writer, Pat",,"=""""","=""""",5,4.0,Sample Press,Hardcover,200,1999,1999,2023/05/01,2023/01/01,,,read,"Loved it, truly",,,1,0
3,Sample Kindle Only,Kim Ebook,,,"=""""","=""""",0,3,,Kindle Edition,100,2020,2020,,2024/02/02,to-read,,to-read,,,,0,0
4,Sample Not Posted,Nobody Yet,,,"=""""","=""9780306406157""",0,3,,Paperback,100,2020,2020,,2024/02/02,to-read,,to-read,,,,0,0
`;
const STORYGRAPH = `Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?
"Sample Saga","Sample Author, Other Person",,,paperback,to-read,2024/01/01,,,0,,,,,,,,,,,,,No
`;

describe('Goodreads and StoryGraph import (C29)', () => {
  it('reads both exports, quotes and all', () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
    expect(cleanTitle('Outlander (Outlander, #1)')).toBe('Outlander');
    const g = readExport(GOODREADS.replace('ISBNONE', ''));
    expect(g.source).toBe('Goodreads');
    expect(g.books.map((b) => [b.title, b.shelf, b.ebook])).toEqual([['Sample Saga', 'to-read', false], ['Sample Read Book: A Novel', 'read', false], ['Sample Kindle Only', 'to-read', true], ['Sample Not Posted', 'to-read', false]]);
    expect(g.books[3].isbn).toBe('9780306406157');
    const s = readExport(STORYGRAPH);
    expect(s).toMatchObject({ source: 'StoryGraph', books: [{ title: 'Sample Saga', author: 'Sample Author', shelf: 'to-read' }] });
    expect(() => readExport('name,email\nx,y')).toThrow('not_an_export');
  });

  it('matches by ISBN and by title, previews, then adds', async () => {
    const a = await h.member('a');
    const saga = await h.work('Sample Saga', 'paperback', 'Sample Author');
    const read = await h.work('Sample Read Book', 'hardcover', 'Pat Writer');
    const byIsbn = await h.work('Something Else Entirely', 'paperback', 'Isbn Person');
    const { books } = readExport(GOODREADS.replace('ISBNONE', ''));
    books.push({ title: 'Wrong Title', author: 'Isbn Person', isbn: byIsbn.isbn, shelf: 'to-read' });
    const p = await previewImport(h.db, a, books);
    expect(p.matched.map((m) => [m.workId, m.shelf, m.by])).toEqual([[saga.workId, 'to-read', 'title'], [read.workId, 'read', 'title'], [byIsbn.workId, 'to-read', 'isbn']]);
    expect(p.unmatched.map((u) => u.why)).toEqual(['ebook', 'not_in_catalog']);
    const r = await applyImport(h.db, a, p.matched.map((m) => ({ workId: m.workId, shelf: m.shelf })));
    expect(r).toEqual({ wished: 2, reminders: 0, read: 1, skipped: 0 });
    const again = await previewImport(h.db, a, books);
    expect(again.matched.every((m) => m.already)).toBe(true);
  });

  it('sends wishes past the limit to the Reminder List', async () => {
    const a = await h.member('a', { level: 'alacarte' });
    const items = [];
    for (let i = 0; i < 3; i++) items.push({ workId: (await h.work(`Sample Many ${i}`)).workId, shelf: 'to-read' });
    // Fill the A la Carte Wish List to one short of its limit.
    const { MEMBERSHIPS } = await import('../src/lib/rules.js');
    const limit = MEMBERSHIPS.alacarte.wishLimit;
    await h.db.query(`INSERT INTO works (title, author) SELECT 'Sample Filler ' || g, 'Sample' FROM generate_series(1, $1::int) g`, [limit - 1]);
    await h.db.query(`INSERT INTO wishes (member_id, work_id, added_at) SELECT $1, id, now() FROM works WHERE title LIKE 'Sample Filler %'`, [a]);
    const r = await applyImport(h.db, a, items);
    expect(r).toEqual({ wished: 1, reminders: 2, read: 0, skipped: 0 });
  });
});
