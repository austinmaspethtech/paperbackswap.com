// One place that says where a cover picture comes from. On the live site, our own /covers/ address
// (kept in Cloudflare R2 once the bucket exists, see src/server/backfill.js); in the preview, Open Library.
// S is about 45px wide, M about 180px (lists), L about 500px (the book page).
import { isLive } from './api.js';

export function coverSrc(isbn, size = 'M') {
  if (!isbn) return '';
  const root = document.documentElement.dataset.root || './';
  return isLive() ? `${root}covers/${isbn}-${size}.jpg` : `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`;
}
