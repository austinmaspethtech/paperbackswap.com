// Provider adapters. Pages talk to these, never to a vendor directly, so a provider can be swapped.
// Placeholders for the test site: Stripe (test mode) for payments, EasyPost (test mode) for USPS labels.
// Nothing here makes a network call. Keys are never stored in the repo: when real test keys exist,
// Austin adds them as environment variables (STRIPE_SECRET_KEY, EASYPOST_API_KEY) on the server side.

export const payments = {
  provider: 'stripe-test (placeholder)',
  /** Start a checkout for a Kiosk item. Returns a placeholder result on the test site. */
  async checkout({ item, amount }) {
    return { ok: false, comingLater: true, message: `Paying for ${item} ($${amount.toFixed(2)}) is coming later.` };
  },
};

export const postage = {
  provider: 'easypost-test (placeholder)',
  /** Quote USPS postage for a book of the given weight in ounces. */
  async quote({ ounces }) {
    return { ok: false, comingLater: true, service: ounces <= 15.99 ? 'USPS Ground Advantage' : 'USPS Media Mail', message: 'Printable Postage is coming later.' };
  },
  /** Buy a label for a request. */
  async buyLabel() {
    return { ok: false, comingLater: true, message: 'Printable Postage is coming later.' };
  },
};
