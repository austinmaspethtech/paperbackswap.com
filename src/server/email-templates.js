// Every email the club sends, in the Librarian's voice (docs/librarian-voice.md §5):
// the subject names the book, each email has one job and one button, plain text and HTML both,
// and the same sign-off. Templates get `x` (details looked up from the database by email.js) and
// return { subject, lines, button } — or null when there's nothing to send any more.

import { PRICES } from '../lib/rules.js';

// Codes are dropped from the outbox once the email has gone, and the Staff Desk never sees them
// (outboxForStaff renders without them); this shows in their place.
const CODE_GONE = '(code not kept)';

export const SIGN_OFF = ['Happy reading,', 'The PaperBackSwap Librarian'];

// Which emails a member can turn off, and the members column that holds the choice.
// Anything not listed is essential: it can't be turned off, only stopped by a bounce or block.
export const CATEGORY = {
  wish_offer: 'offer_email',
  book_mailed: 'swap_email', wish_granted: 'swap_email', did_it_arrive: 'swap_email', book_received: 'swap_email', thank_you_note: 'swap_email',
  reminder_posted: 'reminder_email', saved_search_match: 'reminder_email', edition_posted: 'offer_email',
  new_message: 'message_email', topic_reply: 'message_email',
  daily_digest: 'digest_email',
  friend_joined: 'swap_email',
};
export const CHOICES = {
  offer_email: 'Wish List offers (a copy is waiting for you for 48 hours)',
  swap_email: 'Swap updates: a book is on its way, did it arrive, your book arrived',
  reminder_email: 'Reminder List and saved-search alerts when someone posts a book you’re watching',
  message_email: 'A note when another member sends you a personal message, or replies in a forum topic you watch',
  digest_email: 'The Daily Digest: one morning email with everything waiting for you',
};

const money = (cents) => `$${(Number(cents) / 100).toFixed(2)}`;
const longDay = (d) => (d ? new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }) : '');
const from = (who, place) => (place ? `${who} in ${place}` : who);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

const ITEM = {
  standard: 'a year of Standard membership', limited: 'a year of Limited membership', upgrade: 'the move from Limited to Standard',
  credits: 'Book Credits', money: 'PBS Money', box_o_books: 'a year of Box-O-Books', book_journal: 'a year of the Book Journal', gift: 'a gift certificate',
};
export const GIFT_LABEL = {
  credits_5: '5 Book Credits', credits_10: '10 Book Credits', limited_year: 'a year of Limited membership',
  standard_year: 'a year of Standard membership', money: 'PBS Money',
};
export function paymentLine(p) {
  if (p.item === 'credits') return plural(p.quantity, 'Book Credit');
  if (p.item === 'money') return `${money(p.price_cents)} of PBS Money`;
  if (p.item === 'gift') return `A gift certificate for ${p.details?.kind === 'money' ? `${money(p.details.moneyCents)} of PBS Money` : GIFT_LABEL[p.details?.kind] || 'the club'}`;
  return ITEM[p.item] ? ITEM[p.item][0].toUpperCase() + ITEM[p.item].slice(1) : p.item;
}

export const TEMPLATES = {
  sign_in_code: ({ data }) => ({
    subject: 'Your PaperBackSwap sign-in code', // never the code itself: subjects show on lock screens and in the staff outbox
    lines: [`Here’s your sign-in code: ${data.code || CODE_GONE}`, `It works for ${data.minutes || 15} minutes. If you didn’t ask for it, you can ignore this email. Nobody can sign in without the code.`],
  }),

  join_code: ({ data }) => ({
    subject: 'Your PaperBackSwap joining code',
    lines: [`Here’s the code to finish joining PaperBackSwap: ${data.code || CODE_GONE}`, `It works for ${data.minutes || 15} minutes. If you didn’t ask to join, you can ignore this email.`],
  }),

  join_already_member: ({ data }) => ({
    subject: 'You already have a PaperBackSwap account',
    lines: data.closed
      ? ['Someone (we hope you) asked to join PaperBackSwap with this email address. This address belongs to an account that has been closed.', 'If you’d like it opened again, please ask the team on the Help page.']
      : ['Someone (we hope you) asked to join PaperBackSwap with this email address, but you’re already a member.', 'You can sign in with your password, or ask for a sign-in code.'],
    button: data.closed ? { label: 'Ask the team', path: '/help/' } : { label: 'Sign in', path: '/sign-in/' },
  }),

  password_reset_code: ({ data }) => ({
    subject: 'Your PaperBackSwap password reset code',
    lines: [`Here’s the code to choose a new password: ${data.code || CODE_GONE}`, `It works for ${data.minutes || 15} minutes. If you didn’t ask for it, you can ignore this email. Your password hasn’t changed.`],
  }),

  password_changed: () => ({
    subject: 'Your PaperBackSwap password was changed',
    lines: ['Your password was just changed.', 'If that was you, there’s nothing more to do. If it wasn’t, please reset your password now and let the team know on the Help page.'],
    button: { label: 'Reset my password', path: '/forgot-password/' },
  }),

  account_closed: ({ data }) => {
    const lb = data.leftBehind || {};
    const left = [lb.credits ? plural(lb.credits, 'Book Credit') : null, lb.moneyCents ? `${money(lb.moneyCents)} of PBS Money` : null, lb.freeSwaps ? plural(lb.freeSwaps, 'Free Swap') : null].filter(Boolean);
    return {
      subject: 'Your PaperBackSwap account is closed',
      lines: ['Your account is closed, as you asked. Your books are off the shelves and nobody can request from you.',
        ...(left.length ? [`You left ${left.join(', ')} on your Member Card.`] : []),
        'Thank you for every book you passed along. If you change your mind, the team can open it again from the Help page.'],
    };
  },

  welcome: ({ x, data }) => ({
    subject: `Welcome to PaperBackSwap, ${data.nickname || x.firstName}`,
    lines: [`We’re glad you’re here, ${data.nickname || x.firstName}.`, 'Post a few books you’re done with, and add the ones you’ve been looking for to your Wish List. When you post 10 books, we’ll add 2 Book Credits to your Member Card.'],
    button: { label: 'Post your first books', path: '/bookshelf/' },
  }),

  request_to_answer: ({ x }) => x.r && x.r.status === 'requested' && ({
    subject: `${x.r.requester} would like ${x.r.title}`,
    lines: [`${from(x.r.requester, x.r.requesterPlace)} requested ${x.r.title} from your Bookshelf.`, ...(x.r.requesterNote ? [`Their note to you: “${x.r.requesterNote}”`] : []), 'Please let them know within 4 days whether you can mail it. If you can’t find it, that’s all right. Just say so and it goes to the next member.'],
    button: { label: 'Answer the request', path: '/member-card/' },
  }),

  login_reminder: ({ x }) => x.r && x.r.status === 'mailed' && ({
    subject: `Please log in: did ${x.r.title} arrive?`,
    lines: [`${x.r.sender} mailed ${x.r.title} to you on ${longDay(x.r.mailedAt)}, and it hasn’t been marked received.`, 'We haven’t seen you sign in for a while. Please log in so we know your account is active, and tell us whether it arrived.', 'If we don’t see you before the day we have to decide whether it was lost, we will mark it received for you in your absence, so the sender gets their credit.'],
    button: { label: 'Log in and check', path: '/member-card/' },
  }),

  please_mail: ({ x }) => x.r && x.r.status === 'accepted' && ({
    subject: `${x.r.requester} is waiting for ${x.r.title}`,
    lines: [`${from(x.r.requester, x.r.requesterPlace)} is waiting for ${x.r.title}.`, `Please mail it by ${longDay(x.r.mailBy)}, then click Mailed on your Member Card so they know it’s coming.`],
    button: { label: 'Print the Wrapper', path: `/wrapper/?request=${x.r.id}` },
  }),

  book_mailed: ({ x }) => x.r && ({
    subject: `${x.r.title} is on its way`,
    lines: [`${x.r.title} is on its way from ${x.r.senderPlace || x.r.sender}.`, x.r.tracking ? `Tracking number: ${x.r.tracking}.` : 'Media Mail can take a week or two.', ...(x.r.mailNote ? [`${x.r.sender}’s note: “${x.r.mailNote}”`] : []), 'When it arrives, one click on your Member Card lets the sender know.'],
    button: { label: 'See your request', path: '/member-card/' },
  }),

  wish_granted: ({ x }) => x.r && ({
    subject: `Wish granted: ${x.r.title} is coming to you`,
    lines: [`${x.r.title} is on its way from ${x.r.senderPlace || x.r.sender}.`, x.r.tracking ? `Tracking number: ${x.r.tracking}.` : 'Media Mail can take a week or two.'],
    button: { label: 'See your request', path: '/member-card/' },
  }),

  did_it_arrive: ({ x, data }) => x.r && x.r.status === 'mailed' && ({
    subject: data.step > 1 ? `Still waiting to hear: did ${x.r.title} arrive?` : `Did ${x.r.title} arrive?`,
    lines: [`${x.r.sender} mailed ${x.r.title} on ${longDay(x.r.mailedAt)}.`, `One click lets ${x.r.sender} know it made it, and they earn their credit.`],
    button: { label: 'Yes, it arrived', path: '/member-card/' },
  }),

  book_received: ({ x, data }) => x.r && ({
    subject: `${x.r.title} arrived`,
    lines: [...(data.problem
      ? [`${x.r.requester} marked ${x.r.title} received, and told us about a problem with it. Your Book Credit is on your Member Card. Someone from the team may be in touch.`]
      : x.r.arrivedLate ? [`Good news: ${x.r.title} reached ${x.r.requester} after all, and they’ve marked it received. Your Book Credit is on your Member Card.`, 'Thank you for passing it on.']
      : [`${x.r.requester} marked ${x.r.title} received. Your Book Credit is on your Member Card.`, 'Thank you for passing it on.']),
      ...(x.r.greatJob ? [`${x.r.requester} says you did an extra great job with this one. Thank you for taking such care.`] : []),
    ],
    button: { label: 'See your Member Card', path: '/member-card/' },
  }),

  thank_you_note: ({ x }) => x.r && ({
    subject: `${x.r.requester} left you a thank-you note`,
    lines: [`${x.r.requester} wrote you a short note about ${x.r.title}, the book you mailed them.`, 'It’s waiting on your Member Card.'],
    button: { label: 'Read your note', path: '/member-card/' },
  }),

  request_canceled: ({ x, data }) => x.r && ({
    subject: `Your request for ${x.r.title} was canceled`,
    lines: [
      data.why === 'expired' ? `The sender didn’t answer in time, so your request for ${x.r.title} was canceled.`
        : data.why === 'requester_asked' ? `The sender canceled your request for ${x.r.title} because you asked them to. If you didn’t ask, please tell the team on the Help page.`
        : `The sender couldn’t mail ${x.r.title}, so your request was canceled.`,
      'Your Book Credit is back on your Member Card, along with your Swap Fee or Free Swap if you used one. If the book was on your Wish List it’s back there in its old place, and we’ll offer you the next copy.',
    ],
    button: { label: 'See your Wish List', path: '/wish-list/' },
  }),

  request_withdrawn: ({ x }) => x.r && ({
    subject: `${x.r.requester} canceled the request for ${x.r.title}`,
    lines: [`${x.r.requester} canceled the request for ${x.r.title}, so there’s nothing to mail.`, 'It’s still on your Bookshelf for the next member.'],
    button: { label: 'See your Bookshelf', path: '/bookshelf/' },
  }),

  book_lost: ({ x, data }) => x.r && ({
    subject: `${x.r.title} hasn’t arrived`,
    lines: data.side === 'sender'
      ? [`${x.r.title}, mailed to ${x.r.requester}, hasn’t been marked received, so the club has marked it lost in the mail and ${x.r.requester}’s Book Credit has gone back to them.`, `If it turns up, ${x.r.requester} can mark it received from My History, and you’ll earn your Book Credit then. Thank you for mailing it.`]
      : [`${x.r.title} hasn’t arrived, so the club has marked it lost in the mail.`, 'Your Book Credit is back on your Member Card. If it turns up after all, mark it received from My History so the sender earns their credit.'],
    button: { label: 'See your Member Card', path: '/member-card/' },
  }),

  wish_offer: ({ x }) => x.offer && x.offer.status === 'open' && ({
    subject: `A copy of ${x.offer.title} is waiting for you`,
    lines: [`You’re first in line for ${x.offer.title}, and a copy has been posted.`, `It’s yours if you’d like it. We’ll hold it for you until ${longDay(x.offer.expiresAt)} (48 hours). If you don’t answer by then, we’ll put the book on hold for you (you keep your place in line) and offer the copy to the next reader.`],
    button: { label: 'See the offer', path: '/wish-list/' },
  }),

  reminder_posted: ({ data }) => ({
    subject: `${data.title} was just posted`,
    lines: [`A member just posted ${data.title}, which is on your Reminder List.`, 'Copies often go to members on the Wish List first, so it may not stay long.'],
    button: { label: 'See the book', path: `/book/?isbn=${data.isbn}` },
  }),

  new_message: ({ x }) => x.message && ({
    subject: `A message from ${x.message.from}`,
    lines: [`${x.message.from} sent you a personal message on PaperBackSwap${x.message.title ? ` about ${x.message.title}` : ''}.`, ...(x.message.subject ? [`Subject: “${String(x.message.subject).replace(/\s+/g, ' ').trim().slice(0, 120)}”`] : []), 'To keep your email private, the message itself is on the site.', 'A thank-you for a book you mailed arrives as its own email, “left you a thank-you note”. This one is a personal message.'],
    button: { label: 'Read it', path: '/messages/' },
  }),

  help_reply: ({ data }) => ({
    subject: `Re: ${data.subject || 'your question'}`,
    lines: ['The team has answered your question.', 'You’ll find the answer on the Help page under “Your questions.”'],
    button: { label: 'Read the answer', path: '/help/' },
  }),

  saved_search_match: ({ data }) => data.matches?.length && ({
    subject: data.matches.length === 1 && data.matches[0].books.length === 1
      ? `Just posted: ${data.matches[0].books[0].title}` : 'New books for your saved searches',
    lines: [
      'Members have just posted books that match your saved searches:',
      ...data.matches.flatMap((m) => [`${m.label}:`, ...m.books.map((b) => `  ${b.title} by ${b.author}`)]),
      'Copies go fast. If you’d like one, request it soon, or add it to your Wish List to keep your place in line.',
    ],
    button: { label: 'See my saved searches', path: '/find/?saved=1' },
  }),

  // C26: a reply in a topic the member watches (one email until they look again).
  topic_reply: ({ data }) => ({
    subject: `New reply: ${data.title}`,
    lines: [`${data.by} replied in “${data.title}”, a topic you’re watching.`, 'We won’t email again about this topic until you’ve read it.'],
    button: { label: 'Read the reply', path: `/community/?topic=${data.topicId}` },
  }),

  // C23: a wish limited to some editions, and another edition was posted.
  edition_posted: ({ data }) => ({
    subject: `Another edition of ${data.title} was just posted`,
    lines: [
      `A member just posted a ${data.format} of ${data.title} by ${data.author}.`,
      `Your Wish List asks only for ${(data.wanted || []).join(' or ') || 'other editions'}, so we haven’t offered it to you. If this one would do, you can request it now, or change which editions your wish will take.`,
    ],
    button: { label: 'See the book', path: `/book/?isbn=${data.isbn}` },
  }),

  // Books for Schools: PBS bought new books for a school the member gave to.
  kids_books_delivered: ({ data }) => ({
    subject: `New books are on their way to ${data.school}`,
    lines: [`The school you gave to, ${data.school}, reached its goal. PBS bought new books and sent them.`, 'Thank you for helping young readers.'],
    button: { label: 'Books for Schools', path: '/books-for-kids/' },
  }),
  // C28: Market orders and the Box-O-Books desk.
  market_shipped: ({ data }) => ({
    subject: `Your PBS Market order is on its way`,
    lines: [
      `We mailed your order${data.title ? `: ${data.title}${data.quantity > 1 ? ` (${data.quantity})` : ''}` : ''}.`,
      data.tracking ? `${data.carrier || 'Tracking'} number: ${data.tracking}` : 'It went by regular mail, so there is no tracking number.',
      'Happy reading!',
    ],
    button: { label: 'Your Market orders', path: '/market/' },
  }),
  box_nudge: ({ data }) => ({
    subject: 'Checking in on your Box-O-Books trade',
    lines: [
      `Your Box-O-Books trade for “${data.listing}” has been quiet for a while.`,
      data.step || 'Could you take a look and let the other member know where things stand?',
      ...(data.note ? [`A note from the team: ${data.note}`] : []),
    ],
    button: { label: 'Box-O-Books', path: '/box-o-books/' },
  }),
  box_match: ({ data }) => ({
    subject: 'A Box-O-Books member you might trade with',
    lines: [
      `Your box “${data.mine}” hasn’t had an offer yet.`,
      `${data.otherBy} has a box listed too: “${data.other}”. If it sounds good, make them an offer for a box-for-box trade.`,
    ],
    button: { label: 'See the boxes', path: '/box-o-books/' },
  }),

  // Staff only: the nightly ledger check found something (src/server/ledger-check.js).
  ledger_alert: ({ data }) => ({
    subject: 'Staff: the nightly ledger check found something to look at',
    lines: ['Last night’s ledger check found entries that don’t add up:',
      ...(data.problems || []).map((p) => `${p.about}: ${p.count} (for example ${p.examples.join(', ')})`),
      'Nothing has been changed. The details are on the Staff Desk.'],
    button: { label: 'Open the Staff Desk', path: '/staff/' },
  }),

  receipt: ({ x }) => x.payment && ({
    subject: `Your PaperBackSwap receipt: ${paymentLine(x.payment)}`,
    lines: [
      `Thank you. Here’s your receipt, number ${x.payment.id}.`,
      `${paymentLine(x.payment)}: ${money(x.payment.price_cents)}`,
      ...(x.payment.fee_cents ? [`Kiosk fee: ${money(x.payment.fee_cents)}`] : []),
      `Total: ${money(x.payment.total_cents)}, paid ${x.payment.method === 'pbs_money' ? 'from your PBS Money' : x.payment.method === 'test_card' ? 'with a test card (no money changed hands)' : 'by card'} on ${longDay(x.payment.paid_at)}.`,
      ...(x.gift ? [`We emailed the gift certificate to ${x.gift.to_email}. Its code is ${x.giftCode || `the one ending ${x.gift.code_last4}`}, in case you’d like to print it or hand it over yourself.`] : []),
    ],
    button: { label: 'See your Kiosk receipts', path: '/kiosk/' },
  }),

  refund: ({ x }) => x.payment && ({
    subject: `Refund for receipt ${x.payment.id}`,
    lines: [`We’ve refunded ${money(x.payment.refunded_cents ?? x.payment.total_cents)} for ${paymentLine(x.payment).toLowerCase()}.`, x.payment.method === 'pbs_money' ? 'It’s back in your PBS Money.' : 'Card refunds can take 5 to 10 days to show on your statement.'],
    button: { label: 'See your Kiosk receipts', path: '/kiosk/' },
  }),

  gift_certificate: ({ x, data }) => x.gift && x.gift.status === 'active' && ({
    subject: `${x.gift.from_name} sent you a PaperBackSwap gift certificate`,
    lines: [
      `${x.gift.to_name ? `${x.gift.to_name}, ` : ''}${x.gift.from_name} sent you a gift certificate for ${x.gift.kind === 'money' ? `${money(x.gift.money_cents)} of PBS Money` : GIFT_LABEL[x.gift.kind]}.`,
      ...(x.gift.note ? [`Their note: “${x.gift.note}”`] : []),
      `Your code: ${data.code || `the one ending ${x.gift.code_last4}`}`,
      'PaperBackSwap is a book club by mail. Members post the books they’re done with and request the ones they’d like to read. Sign in or join, then enter the code on the Gift Certificates page.',
    ],
    button: { label: 'Use your gift certificate', path: '/gift/' },
  }),

  renew_30: ({ x }) => x.membership && ({
    subject: `Your ${x.membership.label} membership ends on ${longDay(x.membership.endsOn)}`,
    lines: [`Your ${x.membership.label} membership runs until ${longDay(x.membership.endsOn)}.`, `To keep it, renew in the Kiosk any time before then. It’s ${money(x.membership.priceCents)} for another year, starting the day after this one ends.`, ...(x.membership.level === 'limited' ? ['Renewing Limited brings 30 new Free Swaps. Any you haven’t used by then end with the year.'] : [])],
    button: { label: 'Renew in the Kiosk', path: '/kiosk/' },
  }),
  renew_7: ({ x }) => x.membership && ({
    subject: `One week left on your ${x.membership.label} membership`,
    lines: [`Your ${x.membership.label} membership ends on ${longDay(x.membership.endsOn)}.`, 'After that your account becomes A la Carte: a 99¢ Swap Fee with each request and room for 100 wishes.', ...(x.membership.level === 'limited' ? ['Free Swaps you haven’t used by then end with the year. Renewing gives you 30 more.'] : []), 'Nothing else is lost.'],
    button: { label: 'Renew in the Kiosk', path: '/kiosk/' },
  }),
  free_swaps_expired: ({ data }) => data.count > 0 && ({
    subject: `${plural(data.count, 'Free Swap')} ended with your membership year`,
    lines: [`Your Limited year is over, and ${plural(data.count, 'Free Swap')} you hadn’t used ended with it. Free Swaps go with the year they come with.`, 'Renewing Limited gives you 30 more. Until then each request is the usual 99¢ Swap Fee.'],
    button: { label: 'Renew in the Kiosk', path: '/kiosk/' },
  }),
  membership_ended: ({ x }) => x.membership && ({
    subject: `Your ${x.membership.label} membership has ended`,
    lines: [
      `Your ${x.membership.label} membership ended on ${longDay(x.membership.endsOn)}, so your account is now A la Carte. Your credits, books and history are all still here.`,
      ...(x.parked ? [`A la Carte has room for 100 wishes, so your ${plural(x.parked, 'newest wish', 'newest wishes')} moved to your Reminder List. Renew within 14 days and they go back in their old place in line.`] : []),
    ],
    button: { label: 'Renew in the Kiosk', path: '/kiosk/' },
  }),
  wishes_parked: ({ data }) => ({
    subject: `${plural(data.count, 'wish', 'wishes')} moved to your Reminder List`,
    lines: [`Your membership now has room for ${data.limit} wishes, so your ${plural(data.count, 'newest wish', 'newest wishes')} moved to your Reminder List.`, 'Renew within 14 days and they go back in their old place in line.'],
    button: { label: 'See your Kiosk', path: '/kiosk/' },
  }),

  postage_refund: ({ x }) => x.label && ({
    subject: `Postage refund for ${x.label.title}`,
    lines: [`The unused label for ${x.label.title} was voided, and ${money(x.label.postage_cents + x.label.fee_cents)} is back in your PBS Money.`],
    button: { label: 'See your Member Card', path: '/member-card/' },
  }),

  friend_invite: ({ data }) => ({
    subject: `${data.from} thinks you’d like PaperBackSwap`,
    lines: [`${data.from} is a member of PaperBackSwap, a book club by mail, and thought of you.`, ...(data.note ? [`Their note: “${data.note}”`] : []),
      'Members post the books they’re done with and request the ones they’d like to read. Mailing a book costs the price of postage, and you earn a Book Credit every time one of yours arrives.',
      'This is the only email you’ll get from us about this, plus one reminder in a week. Nothing else unless you join.'],
    button: { label: 'See how it works', path: '/first-week/' },
  }),

  friend_invite_reminder: ({ data }) => ({
    subject: `A quick reminder from ${data.from}: PaperBackSwap`,
    lines: [`${data.from} asked us to send you the details about PaperBackSwap once more. This is the last note about it.`, 'If it isn’t for you, nothing more to do.'],
    button: { label: 'Take a look', path: '/join/' },
  }),

  friend_joined: ({ data }) => ({
    subject: `${data.friend} joined PaperBackSwap`,
    lines: [`${data.friend} joined the club after you told them about it. Thank you for spreading the word.`],
    button: { label: 'Visit your Member Card', path: '/member-card/' },
  }),

  daily_digest: ({ data }) => data.items?.length && ({
    subject: `Your PaperBackSwap Daily Digest: ${data.items[0]}`,
    lines: ['Good morning. Here’s what’s waiting for you today:', ...data.items.map((s) => `• ${s}`)],
    button: { label: 'See your Member Card', path: '/member-card/' },
  }),
};

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Builds the plain-text and HTML bodies. Colors and font from design.md (steel-blue header, light-blue frame, Trebuchet; no yellow). */
export function renderEmail(t, { site, unsubscribeUrl, choicesUrl, test }) {
  const button = t.button ? { label: t.button.label, url: site.replace(/\/$/, '') + t.button.path } : null;
  const footer = [
    unsubscribeUrl ? `Don’t want these emails? Turn them off: ${unsubscribeUrl}` : `Your email choices: ${choicesUrl}`,
    'PaperBackSwap, a book club by mail.',
  ];
  const testNote = test ? ['[Test site: this email came from the new PaperBackSwap test site.]', ''] : [];
  const text = [...testNote, ...t.lines, '', ...(button ? [`${button.label}: ${button.url}`, ''] : []), ...SIGN_OFF, '', '--', ...footer].join('\n');
  const p = (s) => `<p style="margin:0 0 14px;font-size:18px;line-height:1.5;color:#000">${escHtml(s)}</p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:0;background:#F9FAFB">
<div style="max-width:600px;margin:0 auto;padding:16px;font-family:'Trebuchet MS',Arial,sans-serif">
<div style="background:#336699;border-radius:8px 8px 0 0;padding:12px 18px;font-size:20px;font-weight:bold;color:#FFFFFF">PaperBackSwap</div>
<div style="background:#FFFFFF;border:2px solid #99CCFF;border-top:0;border-radius:0 0 8px 8px;padding:20px 18px">
${test ? `<p style="margin:0 0 14px;font-size:15px;color:#595959">Test site: this email came from the new PaperBackSwap test site.</p>` : ''}
${t.lines.map(p).join('\n')}
${button ? `<p style="margin:22px 0"><a href="${escHtml(button.url)}" style="background:#0066CC;color:#FFFFFF;text-decoration:none;font-size:18px;font-weight:bold;padding:12px 22px;border-radius:8px;display:inline-block">${escHtml(button.label)}</a></p>` : ''}
${p(SIGN_OFF[0])}${p(SIGN_OFF[1])}
</div>
<p style="font-size:15px;color:#595959;line-height:1.5;margin:14px 4px">${unsubscribeUrl ? `Don’t want these emails? <a href="${escHtml(unsubscribeUrl)}" style="color:#004A94">Turn them off</a>.` : `<a href="${escHtml(choicesUrl)}" style="color:#004A94">Your email choices</a>.`}<br>PaperBackSwap, a book club by mail.</p>
</div></body></html>`;
  return { text, html };
}

export const KIOSK_FEE_CENTS = Math.round(PRICES.kioskFee * 100);
