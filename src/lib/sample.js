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
