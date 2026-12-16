// Invented sample data, all labeled "Sample" on the site. No real members.
export const SAMPLE_MEMBER = {
  name: 'Margaret E.',
  town: 'Hendersonville, NC',
  since: 2009,
  membership: 'standard',
  credits: 6,
  freeSwaps: 0,
  pbsMoney: 4.5,
  booksMailed: 212,
  booksReceived: 198,
  wishesGranted: 41,
  stamps: ['First swap', '100 books mailed', 'Tour Guide', '15 years in the club'],
  bookshelf: ['to-kill-a-mockingbird', 'the-help', 'where-the-crawdads-sing', 'pride-and-prejudice', 'the-hobbit'],
  toMail: [{ slug: 'the-help', to: 'Ruth K. (Sample) of Bozeman, MT', requestedOn: '2026-12-14' }],
  onTheWay: [{ slug: 'whistler', from: 'Dale P. (Sample) of Tulsa, OK', mailedOn: '2026-12-11' }],
  wishes: [
    { id: 'w1', slug: 'the-calamity-club', addedAt: '2025-06-02' },
    { id: 'w2', slug: 'the-correspondent', addedAt: '2025-09-18' },
    { id: 'w3', slug: 'mad-mabel', addedAt: '2026-01-07' },
    { id: 'w4', slug: 'house-of-leaves', addedAt: '2026-04-22' },
    { id: 'w5', slug: 'the-warmth-of-other-suns', addedAt: '2026-08-30' },
  ],
  // Invented: how many other members wished for each book before Margaret did.
  ahead: { 'the-calamity-club': 132, 'the-correspondent': 87, 'mad-mabel': 61, 'house-of-leaves': 140, 'the-warmth-of-other-suns': 0 },
};

export const SAMPLE_MEMBERS = [
  { name: 'Ruth K.', town: 'Bozeman, MT', since: 2011, stamps: ['Honor Roll'] },
  { name: 'Dale P.', town: 'Tulsa, OK', since: 2014, stamps: ['Tour Guide'] },
  { name: 'Lorraine B.', town: 'Bangor, ME', since: 2006, stamps: ['Member of the Month'] },
  { name: 'Hector V.', town: 'Las Cruces, NM', since: 2019, stamps: ['First swap'] },
  { name: 'June A.', town: 'Paducah, KY', since: 2008, stamps: ['Friends of PBS'] },
];

export const SAMPLE_POSTS = [
  { who: 'Lorraine B.', topic: 'What are you reading this week?', text: 'Finally got my wish for The Warmth of Other Suns after eleven months. Worth every day of the wait.', replies: 34 },
  { who: 'Hector V.', topic: 'Best books for a long road trip', text: 'Audio CDs are worth the two credits for us. Anything by a good narrator.', replies: 19 },
  { who: 'June A.', topic: 'Wrapping tips for hardcovers', text: 'Two layers of brown paper and a cereal box panel on each side. Never had one arrive bent.', replies: 27 },
];

export const CLUB_NUMBERS = [
  ['22.4 million', 'books swapped since 2004'],
  ['558,000+', 'books on members’ shelves today'],
  ['25,000', 'active members'],
  ['9.5 days', 'average trip for a book'],
];

// Sample counts behind Margaret's Stamps and Book Passport (preview only).
export const SAMPLE_STAMP_STATS = { mailed: 212, received: 198, wishesGranted: 41, reviews: 14, helpful: 23, thanks: 31, posts: 64, saidHello: 1, gifts: 1, memberOfWeek: 0, years: 17 };

// Sample Honor Roll for the preview. Invented nicknames.
export const SAMPLE_HONOR = {
  mailed: [['LorraineReads', 38], ['RuthInMontana', 31], ['DaleSwaps', 24], ['JuneBug', 19], ['HectorV', 12]],
  helpful: [['JuneBug', 41], ['LorraineReads', 27], ['PaperMoon', 15]],
  thanks: [['DaleSwaps', 52], ['RuthInMontana', 33], ['HectorV', 20]],
  reviews: [['PaperMoon', 9], ['JuneBug', 6], ['LorraineReads', 4]],
  received: [['RuthInMontana', 22], ['HectorV', 17], ['JuneBug', 11]],
  passports: [['LorraineReads', 21], ['DaleSwaps', 17], ['JuneBug', 14], ['RuthInMontana', 11], ['HectorV', 6]],
};

// Sample spotlights for the preview's home page.
export const SAMPLE_SPOTLIGHTS = {
  memberOfWeek: { nickname: 'LorraineReads', note: 'Mailed 38 books this month, every one wrapped like a gift.' },
  bookOfDay: { slug: 'the-hobbit', note: 'A copy is on a member’s shelf right now.' },
  bookOfWeek: { slug: 'where-the-crawdads-sing', note: 'Requested 14 times this week.' },
  bookOfMonth: { slug: 'the-warmth-of-other-suns', note: 'Rated 4.8 of 5 by 12 members this month.' },
  hotTopic: { title: 'What are you reading this week?', note: '23 members talking this week.' },
  reviewOfWeek: { by: 'JuneBug', slug: 'the-help', excerpt: 'I put off reading this for years and I’m sorry I did. The voices are what stay with you. Aibileen especially. I passed it to my sister the day I finished.', helpful: 17 },
};

// Club Stories and Meet the Staff in the preview. Invented, labeled Sample, never shown on the real site.
export const SAMPLE_STORIES = [
  { by: 'JuneBug, Kentucky', body: 'I spent ten years looking for the last book in a series my grandmother loved. It was on my Wish List for 14 months, and one morning there it was. I cried a little at the mailbox.' },
  { by: 'Porchreader, Oregon', body: 'Our house is half the size it was, and my shelves are finally manageable. I mail a book, I get a book. My kids think the mail carrier is our friend now.' },
  { by: 'DeweyDecimal, Georgia', body: 'A member in Maine tucked a pressed flower in the book she sent me. I keep it in my reading journal. That’s the club for me.' },
];
export const SAMPLE_STAFF = [
  { name: 'Ruth', role: 'Member Help', kind: 'staff', blurb: 'Answers your Help questions most weekdays. Ask her about mailing in the rain.', favorite: 'Anything by Maeve Binchy', since: 2009 },
  { name: 'Walt', role: 'Book Catalog', kind: 'staff', blurb: 'Fixes covers, merges editions and keeps the catalog tidy.', favorite: 'Lonesome Dove', since: 2012 },
  { name: 'BookLady52', role: 'Tour Guide', kind: 'tour_guide', blurb: 'Welcomes new members in the forums and loves a good cozy mystery.', favorite: 'The No. 1 Ladies’ Detective Agency', since: 2014 },
];

// Sample club map for Margaret (preview only): invented states, counts and books.
const SB = [['The Thursday Murder Club', '9781984880963'], ['Where the Crawdads Sing', '9780735219090'], ['The Lincoln Highway', '9780735222359'], ['Lessons in Chemistry', '9780385547345']];
const sampleList = (n, k) => Array.from({ length: Math.min(n, 3) }, (_, i) => ({ title: SB[(i + k) % SB.length][0], isbn: SB[(i + k) % SB.length][1] }));
export const SAMPLE_MAP = {
  home: 'NC',
  sent: [['NY', 14], ['CA', 11], ['FL', 9], ['TX', 8], ['OH', 6], ['WA', 5], ['IL', 5], ['GA', 4], ['AZ', 3], ['MN', 3], ['ME', 2], ['MT', 2], ['AE', 1]].map(([state, books], k) => ({ state, books, list: sampleList(books, k) })),
  received: [['TN', 9], ['VA', 7], ['PA', 6], ['KS', 4], ['OR', 3], ['MI', 3], ['CO', 2], ['NM', 1], ['NC', 2]].map(([state, books], k) => ({ state, books, list: sampleList(books, k + 1) })),
  sentStates: 12, receivedStates: 9, of: 50,
};
