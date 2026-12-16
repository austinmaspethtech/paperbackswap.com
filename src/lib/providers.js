// The payment, postage and email providers live on the server: src/server/providers.js (Stripe,
// EasyPost, Postmark, test mode only until launch), with keys listed in docs/keys.md.
// Pages never talk to a provider directly; they call /api/kiosk, /api/postage and /api/email.
export const PROVIDERS_MOVED = 'src/server/providers.js';
