// Librarian-voice messages for the Kiosk, gift certificate, Printable Postage and email-choice errors.
import { say } from './api.js';

export const KIOSK_SAY = {
  payments_off: 'Card payments aren’t switched on just now. You can still pay from your PBS Money.',
  credit_limit: 'Members can buy up to 30 Book Credits a month. That would go over, so try a smaller number.',
  upgrade_needs_limited: 'The move to Standard is for Limited members partway through their year.',
  not_enough_money_kiosk: 'You don’t have enough PBS Money for that. You can pay by card instead.',
  bad_amount: 'Please choose a whole-dollar amount from $5 to $100.',
  bad_email: 'That email doesn’t look quite right. Could you check it?',
  name_needed: 'Please add your name, so they know who it’s from.',
  bad_gift_code: 'That code didn’t match a gift certificate. Codes look like PBS-ABCD-EFGH-JKLM.',
  gift_used: 'That gift certificate has already been used.',
  too_many_tries: 'That’s a lot of tries in one hour. Please wait a little, then try again.',
  bad_weight: 'Please enter the weight in ounces, packed and ready to mail (at least 1).',
  no_return_address: 'Please add your own address on My Account first. It goes on the label as the return address.',
  no_address: 'The reader hasn’t added a mailing address yet. Please ask the team on the Help page.',
  postage_off: 'Printable Postage isn’t switched on just now. You can mail it at the post office and click Mailed.',
  no_rates: 'We couldn’t get postage prices just now. Please try again in a minute.',
  quote_expired: 'Those prices have expired. Please get new prices and try again.',
  label_exists: 'You’ve already printed a label for this book.',
  label_used: 'That label has already been scanned by the post office, so it can’t be voided.',
  not_enough_money_postage: 'You don’t have enough PBS Money for this label. Add some in the Kiosk, then come back.',
  ask_the_team: 'Your address was blocked after mail to it bounced. Please ask the team on the Help page and we’ll check it with you.',
  already_spent: 'Those have already been used, so they can’t be taken back. Adjust the balance by hand instead.',
  no_card_payment: 'Stripe hasn’t confirmed this card payment yet, so it can’t be refunded.',
  bad_link: 'That link has expired or isn’t complete. You can change your email choices after signing in.',
};

export const ksay = (r) => KIOSK_SAY[r.data?.error] || say(r);
export const money = (c) => `$${(Number(c) / 100).toFixed(2)}`;
