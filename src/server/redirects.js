// Old paperbackswap.com addresses → new pages, so bookmarks, emails and search results keep working
// after the switch. Patterns are a best guess from the known old URLs (home.php, help/help_item.php,
// /landing, misc/whats_new.php, and book pages like /Title-Author/book/ISBN/). (unconfirmed)
// Confirm against the old server's most-visited URLs before cutover (docs/questions.md #28).
// Returns { to, status } or null. 301 = we're sure; 302 = best guess.

const ISBN_IN_PATH = /\/book\/([0-9]{9}[0-9Xx]|97[89][0-9]{10})\/?$/;

const KEYWORDS = [
  [/wish_?list|wishlist/i, '/wish-list/'],
  [/club_?wish/i, '/club-wish-list/'],
  [/bookshelf|post_?book|my_?books/i, '/bookshelf/'],
  [/kiosk|buy_?credits|membership|renew/i, '/kiosk/'],
  [/market|mab/i, '/market/'],
  [/box_?o_?books/i, '/box-o-books/'],
  [/journal/i, '/book-journal/'],
  [/forum|discussion|community|blog/i, '/community/'],
  [/login|log_?in|sign_?in|signin/i, '/sign-in/'],
  [/request|transaction|archive|account|my_?pbs|library|member/i, '/member-card/'],
  [/help|faq|contact/i, '/help/'],
  [/search|browse|find/i, '/find/'],
];

export function legacyRedirect(url) {
  const u = new URL(url);
  const path = u.pathname;
  const lower = path.toLowerCase();

  // Book pages: /Some-Title-Author/book/0060935464/
  const book = path.match(ISBN_IN_PATH);
  if (book) return { to: `/book/?isbn=${book[1].toUpperCase()}`, status: 301 };

  if (lower === '/home.php' || lower === '/index.php' || lower === '/default.php') return { to: '/', status: 301 };
  if (lower === '/landing' || lower.startsWith('/landing/') || lower === '/misc/whats_new.php') return { to: '/', status: 301 };
  if (lower.startsWith('/help/')) return lower === '/help/' ? null : { to: '/help/', status: 301 };

  // Press & Media (Dec 16): each old story page has an anchor on the new page.
  if (lower.startsWith('/press_media/')) {
    const id = Number(u.searchParams.get('id'));
    return { to: Number.isInteger(id) && id > 0 ? `/press/#p-${id}` : '/press/', status: 301 };
  }
  if (lower === '/press.php') return { to: '/press/#reporters', status: 301 };
  if (lower.startsWith('/testimonials/')) return { to: '/press/#members', status: 301 };
  // Only the old site's .php video pages; /videos/ itself is the new Member Videos page.
  if (lower.startsWith('/videos/') && lower.endsWith('.php')) return { to: '/press/#tv', status: 301 };

  // Old searches keep their words: ?keywords=, ?k=, ?q=, ?s=
  if (/search|browse/.test(lower)) {
    const q = u.searchParams.get('keywords') || u.searchParams.get('k') || u.searchParams.get('q') || u.searchParams.get('s');
    return { to: q ? `/find/?q=${encodeURIComponent(q)}` : '/find/', status: 302 };
  }

  if (!lower.endsWith('.php') && !lower.includes('.php/')) return null;
  for (const [re, to] of KEYWORDS) if (re.test(lower)) return { to, status: 302 };
  return { to: '/', status: 302 };
}
