// Plain words for the server's codes, shared by member pages and the Staff Desk.
export const STATUS = {
  requested: 'waiting for a yes', accepted: 'waiting to be mailed', mailed: 'in the mail',
  received: 'arrived', received_with_problem: 'arrived with a problem', declined: 'declined', expired: 'expired (no answer in time)',
  canceled_by_requester: 'canceled by the requester', canceled_by_sender: 'canceled by the sender', lost: 'lost in the mail',
};
export const REASON = {
  opening_balance: 'Balance brought over', sample_opening_balance: 'Sample starting balance', request_hold: 'Requested a book',
  request_return: 'Request closed, credit returned', late_arrival: 'Book arrived after all', mailed_credit: 'Book mailed arrived', auto_receive_undone: 'Credit held while the PBS team looks into a book', instant_credit: 'Instant Credit for a book you mailed', swap_fee: 'Swap Fee', free_swap_used: 'Free Swap used',
  sample_reset_balance: 'Sample balance reset', kiosk_purchase: 'Kiosk purchase', kiosk_refund: 'Kiosk refund', money_top_up: 'PBS Money added', refund: 'Refund', duplicate_merge: 'Moved from a duplicate account',
  purchase: 'Kiosk purchase', staff_adjustment: 'Adjusted by staff', market_purchase: 'PBS Market order', kiosk_fee: 'Kiosk fee',
  market_refund: 'PBS Market refund', donation: 'Gift to a cause', school_gift: 'Gift to a school', new_member_bonus: 'Welcome Credits', swap_fee_refund: 'Swap Fee back', free_swap_returned: 'Free Swap back', free_swaps_expired: 'Free Swaps ended with your membership year', membership_free_swaps: 'Limited Free Swaps',
  new_member_bonus_swaps: 'Welcome Free Swaps', member_of_week: 'Member of the Week', welcome_back: 'Welcome back thank-you',
  postage_refund: 'Postage label voided and refunded', printable_postage: 'Printable Postage', postage_free_swap: 'Free Swap earned with Printable Postage', gift_certificate: 'Gift certificate', standing_thanks: 'Thank-you credit from staff',
};
export const LEVEL = { standard: 'Standard', limited: 'Limited', alacarte: 'A la Carte' };
export const MEMBER_STATUS = { active: 'Active', frozen: 'Frozen', closed: 'Closed' };

/** Plain words for staff log entries like "adjust_balance credit +1" or "request 4 -> lost". */
export function actionWords(a) {
  return String(a || '')
    .replace(/^adjust_balance money_cents ([+-]?)(\d+)/, (_, s, n) => `${s === '-' ? 'took away' : 'added'} $${(Number(n) / 100).toFixed(2)} PBS Money`)
    .replace(/^adjust_balance credit ([+-]?)(\d+)/, (_, s, n) => `${s === '-' ? 'took away' : 'added'} ${n} Book Credit${n === '1' ? '' : 's'}`)
    .replace(/^adjust_balance free_swap ([+-]?)(\d+)/, (_, s, n) => `${s === '-' ? 'took away' : 'added'} ${n} Free Swap${n === '1' ? '' : 's'}`)
    .replace(/request (\d+) -> (\w+)/, (_, id, to) => `request ${id}: ${STATUS[to] || to}`)
    .replace(/ticket (\d+) -> (\w+)/, 'question $1: $2')
    .replace(/_/g, ' ');
}
