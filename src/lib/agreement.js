// The posting agreement new members accept when joining. Draft wording from club-rules.md and the
// Help Center deadlines; confirmed by Liese on Dec 17. Bump the version when the wording changes:
// each member's accepted version is saved with their account.
import { DEADLINES } from './rules.js';

export const AGREEMENT = {
  version: '2026-12-17',
  // Liese, Dec 17: five declarations at joining. Courtesy is in the Terms; a book's condition comes up when
  // a member posts it, not here.
  points: [
    'I am 18 or older.',
    'I live in an area served by US mail (APO, FPO and DPO count).',
    'I have not had a PaperBackSwap account before.',
    `I will mail the books I post when a member requests them (answering within ${DEADLINES.respondDays} days, and mailing within ${DEADLINES.mailByDaysAfterAccept} days of saying yes).`,
    'I will mark books received promptly when they arrive.',
  ],
};
