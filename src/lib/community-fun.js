// Reactions, smilies and photo limits for the forums and reviews, and the Welcome Back thank-you.
// Pure values and helpers shared by the server and the pages. See docs/features/community-fun.md.

/** The emoji reactions. A fixed, friendly set: the words are what screen readers say. */
export const REACTIONS = [
  { id: 'like', emoji: '👍', label: 'Like' },
  { id: 'love', emoji: '❤️', label: 'Love it' },
  { id: 'laugh', emoji: '😂', label: 'Made me laugh' },
  { id: 'wow', emoji: '😮', label: 'Wow' },
  { id: 'sad', emoji: '😢', label: 'Sad' },
  { id: 'books', emoji: '📚', label: 'Adding it to my Wish List' },
];
export const REACTION_IDS = new Set(REACTIONS.map((r) => r.id));

/**
 * The club's own animated smilies (public/smilies/*.svg). Typed as :name: in a post, or picked
 * from the Smilies button. Made for PaperBackSwap, so they're always family-friendly and
 * nothing a member types is sent to an outside GIF service.
 */
export const SMILIES = [
  { id: 'wave', label: 'Bookworm waving' },
  { id: 'hug', label: 'Hugging a book' },
  { id: 'dance', label: 'Happy dance' },
  { id: 'lol', label: 'Laughing' },
  { id: 'wow', label: 'Amazed' },
  { id: 'cry', label: 'Crying' },
  { id: 'thanks', label: 'Thank you' },
  { id: 'clap', label: 'Applause' },
  { id: 'coffee', label: 'Coffee and a book' },
  { id: 'sleepy', label: 'Up too late reading' },
  { id: 'mail', label: 'Book in the mail' },
  { id: 'heart', label: 'Heart' },
];
export const SMILIE_IDS = new Set(SMILIES.map((s) => s.id));

/** Text with :name: smilies turned into images. `escaped` must already be HTML-escaped. */
export function withSmilies(escaped, root = '/') {
  return String(escaped).replace(/:([a-z]{2,10}):/g, (all, id) => {
    const s = SMILIES.find((x) => x.id === id);
    return s ? `<img class="smilie" src="${root}smilies/${id}.svg" alt="${s.label}" title="${s.label}" width="40" height="40">` : all;
  });
}

/** Photos in forum posts: sizes and how many. Members' photos wait for the team before others see them. */
export const PHOTOS = {
  maxBytes: 600000,        // after the browser shrinks it
  maxSide: 1200,           // pixels, longest side, done in the browser
  perPost: 3,
  perMemberPerDay: 10,
  types: ['image/jpeg', 'image/png', 'image/webp'],
};

/**
 * Welcome back: the first time an imported member signs in. Everyone imported gets the Welcome Back
 * Stamp. Members whose imported membership is a current paid one (Standard or Limited) also get
 * `credits` Book Credit(s), once per account. A la Carte and lapsed members get the Stamp only.
 */
export const WELCOME_BACK = { credits: 1, paidLevels: ['standard', 'limited'], daysAfterLaunch: 90 };

/**
 * The last day the Welcome Back credit is given (YYYY-MM-DD), or null for no end yet.
 * A date staff set wins. Otherwise it's 90 days after launch, counted from the day the Sample data
 * was cleared for the real import. Before that there's no end (the test site).
 */
export function welcomeBackUntil({ setting = null, launchedAt = null } = {}) {
  if (setting && /^\d{4}-\d{2}-\d{2}$/.test(setting)) return setting;
  if (!launchedAt) return null;
  const d = new Date(launchedAt);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + WELCOME_BACK.daysAfterLaunch * 864e5).toISOString().slice(0, 10);
}
