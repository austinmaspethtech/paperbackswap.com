// The club, grown up: limits, the Home stats band, YouTube links and page tips. Shared by server and pages.
// See docs/features/club-life.md.

export const LIFE = {
  guestbookEveryHours: 24,       // one Guestbook line a day
  videosWaiting: 3,              // videos a member can have waiting for the team
  gatheringMaxDaysAhead: 180,
  hereNowMinutes: 15,            // "members here now" = signed in and active in the last 15 minutes
  seenEveryMinutes: 5,
  activeMemberDays: 90,          // "active" on the region view = signed in within 90 days (builder's guess: docs/questions.md)
  swapMapDelayHours: 3,          // the Live Swap Map runs at least 3 hours behind, in whole hours
};

/**
 * The figures under "The power of our community" on Home. From Austin (Dec 16, 2026), for the club as a
 * whole since it began. Staff can change them on the Staff Desk; each becomes a live count after the import
 * where the data allows (books available = copies on shelves; members = active members).
 */
export const HOME_STATS = [
  { id: 'savings', value: '$82M', label: 'Member savings', says: 'Kept in readers’ pockets instead of paid at retail prices' },
  { id: 'books', value: '656K+', label: 'Books available', says: 'A library made of members’ shelves, growing every day' },
  { id: 'members', value: '10K+', label: 'Members Online', says: 'Swapping, sharing and talking books' },
];

/** The 11-character video id from a YouTube link (watch, youtu.be, shorts or embed), or null. */
export function youtubeId(url) {
  const s = String(url || '').trim();
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(shorts|embed|live)\/([^/?#]+)/); if (m) id = m[2]; }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}
/** Where a video plays, without cookies, only after the member presses play. */
export const embedUrl = (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
/** The still picture shown before pressing play (YouTube's own, loaded only once the member asks to see videos). */
export const thumbUrl = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** "Good morning" by the member's own clock. */
export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
/** A club anniversary today? Returns the number of years, or 0. */
export function anniversaryYears(joinedOn, date = new Date()) {
  if (!joinedOn) return 0;
  const [y, m, d] = String(joinedOn).slice(0, 10).split('-').map(Number);
  if (date.getMonth() + 1 !== m || date.getDate() !== d) return 0;
  return Math.max(0, date.getFullYear() - y);
}

/**
 * Page tips: one small note on a member's first visits to a key page, from the Tour Guides.
 * Shown only when page tips are on (My Account), each one until closed.
 */
export const TIPS = {
  '/': 'Welcome in. Search for any book above, or browse what members have just posted. Your numbers are in the strip at the top.',
  '/find/': 'Type part of a title, an author or an ISBN. Small typos are fine. Add anything that isn’t on a shelf yet to your Wish List.',
  '/wish-list/': 'Your place in line is kept by the date you added each book. When a copy is posted, we’ll offer it to you for 48 hours.',
  '/member-card/': 'Everything waiting on you is here: requests to answer, books to mail and books on the way. Your Book Passport fills with Stamps as you swap.',
  '/bookshelf/': 'Post books by ISBN, or scan the barcode with your phone. Each book a member asks for and receives earns you a Book Credit.',
  '/community/': 'Say hello in the forums, join a Book Club, sign the Guestbook, or see what members are planning nearby.',
  '/stamps/': 'Stamps are thanks, not points. They have no cash value, and nothing here is a race.',
};

/** The Book Clubs as first opened (migration 204). The preview shows these; the real site reads the forums table. */
export const BOOK_CLUBS = [
  { slug: 'club-mysteries', name: 'Mystery Book Club', blurb: 'Cozies, police procedurals and whodunits. A monthly pick and plenty of guessing.' },
  { slug: 'club-romance', name: 'Romance Book Club', blurb: 'Historical, contemporary and everything sweet or steamy in between.' },
  { slug: 'club-series', name: 'Classic Series Club', blurb: 'Hardy Boys, Nancy Drew, Bobbsey Twins and the series we grew up with.' },
  { slug: 'club-historical', name: 'Historical Fiction Club', blurb: 'Stories set in the past, from ancient Rome to the home front.' },
  { slug: 'club-scifi', name: 'Science Fiction and Fantasy Club', blurb: 'Other worlds, far futures and long series.' },
  { slug: 'club-classics', name: 'Classics Book Club', blurb: 'The books we meant to read in school, read for pleasure this time.' },
];
