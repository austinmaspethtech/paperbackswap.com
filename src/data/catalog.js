// SAMPLE catalog. Book facts only (title, author, ISBN, format, genre).
// Most titles are real "most wished for" books from the PBS admin Wish List report (Dec 16, 2026);
// ISBNs marked fromAdmin came from that report. Others were entered by hand (standard US editions). Covers load from Open Library by ISBN.
// "wishers" and "copies" are invented sample counts. Replace this file with data/catalog.csv later.

export const books = [
  { slug: 'the-calamity-club', title: 'The Calamity Club', author: 'Kathryn Stockett', genre: 'Historical Fiction', format: 'Hardcover', isbns: ['9781954118812', '9780241796917'], fromAdmin: true, wishers: 469, copies: 0 },
  { slug: 'the-warmth-of-other-suns', title: 'The Warmth of Other Suns', author: 'Isabel Wilkerson', genre: 'History', format: 'Paperback', isbns: ['9780679763888'], fromAdmin: true, wishers: 201, copies: 1 },
  { slug: 'mad-mabel', title: 'Mad Mabel', author: 'Sally Hepworth', genre: 'Mystery & Thriller', format: 'Hardcover', isbns: ['9781250284549'], fromAdmin: true, wishers: 190, copies: 0 },
  { slug: 'house-of-leaves', title: 'House of Leaves', author: 'Mark Z. Danielewski', genre: 'Literary Fiction', format: 'Paperback', isbns: ['9780375703768'], fromAdmin: true, wishers: 187, copies: 0 },
  { slug: 'theo-of-golden', title: 'Theo of Golden', author: 'Allen Levi', genre: 'Literary Fiction', format: 'Paperback', isbns: ['9781668236512', '9798988702900', '9798988702917'], fromAdmin: true, wishers: 469, copies: 1 },
  { slug: 'the-backyard-homestead', title: 'The Backyard Homestead', author: 'Carleen Madigan', genre: 'Home & Garden', format: 'Paperback', isbns: ['9781603421386'], fromAdmin: true, wishers: 174, copies: 2 },
  { slug: 'the-correspondent', title: 'The Correspondent', author: 'Virginia Evans', genre: 'Literary Fiction', format: 'Paperback', isbns: ['9798295441547', '9780593798430'], fromAdmin: true, wishers: 312, copies: 0 },
  { slug: 'whistler', title: 'Whistler', author: 'Ann Patchett', genre: 'Literary Fiction', format: 'Hardcover', isbns: ['9780063511637'], fromAdmin: true, wishers: 165, copies: 1 },
  { slug: 'atomic-habits', title: 'Atomic Habits', author: 'James Clear', genre: 'Self-Help', format: 'Hardcover', isbns: ['9780735211292', '9781847941831'], fromAdmin: true, wishers: 320, copies: 3 },
  { slug: 'yesteryear', title: 'Yesteryear', author: 'Caro Claire Burke', genre: 'Literary Fiction', format: 'Hardcover', isbns: ['9780593804216'], fromAdmin: true, wishers: 146, copies: 0 },
  { slug: 'the-body-keeps-the-score', title: 'The Body Keeps the Score', author: 'Bessel van der Kolk', genre: 'Health', format: 'Paperback', isbns: ['9780143127741'], fromAdmin: true, wishers: 139, copies: 2 },
  { slug: 'homesteading', title: 'Homesteading: A Back to Basics Guide', author: 'Abigail Gehring', genre: 'Home & Garden', format: 'Paperback', isbns: ['9781602397477'], fromAdmin: true, wishers: 138, copies: 1 },
  { slug: 'salt-fat-acid-heat', title: 'Salt, Fat, Acid, Heat', author: 'Samin Nosrat', genre: 'Cookbooks', format: 'Hardcover', isbns: ['9781476753836'], fromAdmin: true, wishers: 135, copies: 1 },
  { slug: 'the-lost-book-of-herbal-remedies', title: 'The Lost Book of Herbal Remedies', author: 'Nicole Apelian', genre: 'Health', format: 'Paperback', isbns: ['9781732557109'], fromAdmin: true, wishers: 130, copies: 0 },
  { slug: 'pride-and-prejudice', title: 'Pride and Prejudice', author: 'Jane Austen', genre: 'Classics', format: 'Paperback', isbns: ['9780141439518'], wishers: 12, copies: 9 },
  { slug: 'to-kill-a-mockingbird', title: 'To Kill a Mockingbird', author: 'Harper Lee', genre: 'Classics', format: 'Paperback', isbns: ['9780061120084'], wishers: 18, copies: 7 },
  { slug: 'the-help', title: 'The Help', author: 'Kathryn Stockett', genre: 'Historical Fiction', format: 'Paperback', isbns: ['9780425232200'], wishers: 6, copies: 14 },
  { slug: 'outlander', title: 'Outlander', author: 'Diana Gabaldon', genre: 'Romance', format: 'Paperback', isbns: ['9780440212560'], wishers: 22, copies: 5 },
  { slug: 'the-hobbit', title: 'The Hobbit', author: 'J.R.R. Tolkien', genre: 'Fantasy', format: 'Paperback', isbns: ['9780547928227'], wishers: 15, copies: 4 },
  { slug: 'where-the-crawdads-sing', title: 'Where the Crawdads Sing', author: 'Delia Owens', genre: 'Literary Fiction', format: 'Hardcover', isbns: ['9780735219106'], wishers: 9, copies: 11 },
];

export const genres = [...new Set(books.map((b) => b.genre))].sort();
export const bySlug = (slug) => books.find((b) => b.slug === slug);
