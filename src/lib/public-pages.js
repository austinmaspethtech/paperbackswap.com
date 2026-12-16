// Launch list C33: the pages search engines may list once the club is open to them on launch day.
// Everything else (Member Card, account, staff, checkout…) stays noindex for good.
export const SITE = 'https://www.paperbackswap.com';

export const PUBLIC_PAGES = [
  '/', '/find/', '/community/', '/help/', '/join/', '/kiosk/', '/gift/', '/first-week/', '/top-100/', '/honor-roll/',
  '/club-wish-list/', '/market/', '/box-o-books/', '/book-journal/', '/giving/', '/import/', '/stamps/', '/our-story/', '/book-clubs/', '/videos/', '/swap-map/', '/press/', '/books-for-kids/', '/library-sale/', '/terms/', '/privacy/', '/posting-rules/',
];

// Book pages are public too: the sample-catalog pages (/book/slug/) and every book by ISBN (/book/?isbn=…).
export function isPublicPath(pathname) {
  const p = pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
  return PUBLIC_PAGES.includes(p) || /^\/book\/([a-z0-9-]+\/)?$/.test(p);
}

// Kept out of search engines even when open (belt and braces with noindex on those pages).
export const ROBOTS_DISALLOW = ['/api/', '/staff', '/account', '/member-card', '/library-card', '/messages', '/history', '/wish-list', '/my-lists',
  '/bookshelf', '/postage', '/wrapper', '/test-checkout', '/password', '/forgot-password', '/close-account', '/email', '/sign-in', '/welcome-back', '/wish-granted', '/year-in-books', '/gatherings', '/album', '/swap-photos'];
