// The posting agreement new members accept when joining. Draft wording from club-rules.md and the
// Help Center deadlines; Liese to confirm (docs/questions.md). Bump the version when the wording changes:
// each member's accepted version is saved with their account.
import { DEADLINES } from './rules.js';

export const AGREEMENT = {
  version: '2026-12-16',
  points: [
    'I am 18 or older and have a US mailing address (APO, FPO and DPO count).',
    'I will only post books I have in hand and am ready to mail, in readable condition: no missing pages, water damage, strong odors or heavy markings.',
    `When a member requests one of my books, I will answer within ${DEADLINES.respondDays} days, and once I say yes I will mail it within ${DEADLINES.mailByDaysAfterAccept} days.`,
    'I pay the postage on the books I send. The books I receive come to me postage-paid.',
    'I will mark books received when they arrive, and be kind in the forums and in messages.',
  ],
};
