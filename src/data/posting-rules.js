// What may be posted (from the old Help page "Is my book okay to post here?", help_item.php?id=451, read Dec 16, 2026).
// Liese to confirm before launch (docs/questions.md #49).
export const POST_OK = [
  ['Paperbacks and hardcovers', 'Both are worth 1 Book Credit. Dust jackets aren’t required.'],
  ['Audiobooks on CD or cassette', 'Original and playable, of a book that was also published in print and read aloud by a narrator. A CD audiobook is worth 2 credits, a cassette 1. Pack them safely; the case isn’t required.'],
  ['Playaways', 'Treated as audiobooks. Include the headphones (not the battery) and add “(Playaway)” to the title.'],
  ['Ex-library books', 'Library stamps are fine. If it isn’t marked “withdrawn,” check with the library that it’s really theirs to give.'],
  ['Signed books or books with a note', 'Fine when the writing is on the flyleaf, title page or inside covers.'],
  ['Book club and Reader’s Digest editions', 'Fine. If the edition has no ISBN of its own, post it without an ISBN rather than under another edition’s number.'],
  ['Books with no ISBN', 'Fine if they have at least 50 pages. Use “No ISBN?” on My Bookshelf.'],
  ['Books with a CD or other media', 'Fine if everything is included and posted together. The media can’t be posted on its own.'],
  ['Several books in one volume', 'Fine, and worth 1 credit per bound volume.'],
  ['BookCrossing books', 'Fine, stickers and all. The new reader doesn’t have to journal it.'],
];
export const POST_NOT_OK = [
  'Advance Reader Copies, uncorrected proofs and other advance copies',
  'Print-on-demand books',
  'Magazines, single-issue comic books, calendars and coloring books',
  'Leaflets and booklets without an ISBN (non-children’s books under 50 pages)',
  'Promotional first-chapter samplers',
  'Books that need something else to be usable, such as a missing decoder or game piece',
  'Anything that isn’t a book',
];
// Liese, Dec 17: the condition summary members tick when they post a book (bookshelf page). It is not asked at joining.
export const CONDITION = [
  'The book is not an Advance Reader Copy (ARC)',
  'It has no writing or highlighting on the text pages',
  'It has no damage from liquid',
  'It is not excessively worn',
];
