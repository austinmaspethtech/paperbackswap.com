// Security headers for every page (C31). The Worker adds them to static pages too, in case the
// assets service doesn't apply public/_headers (keep the two in step).
// The human check (Cloudflare Turnstile) needs challenges.cloudflare.com for its script and frame.
// 'unsafe-inline' scripts are still needed for the small inline script in Base.astro and the cover
// images' onerror; moving those into files would let us drop it (docs/security-review.md).
// 'wasm-unsafe-eval' lets the Bookshelf barcode scanner run its WebAssembly reader (C24); camera=(self) lets it ask for the camera.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "connect-src 'self'",
  'frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const PAGE_HEADERS = {
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'strict-transport-security': 'max-age=31536000',
  'content-security-policy': CSP,
};

/**
 * How long browsers may keep a static file (speed budget, C37). Built scripts and styles have a hash
 * in their name, so they never change: keep them a year. Logos, smilies, pictures and the
 * barcode reader: a week. Pages: always check for a newer copy (the ETag makes that a quick 304).
 */
export function cacheControlFor(pathname = '/') {
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  if (/^\/(brand|smilies|vendor)\//.test(pathname) || /\.(wasm|svg|png|jpe?g|gif|webp|ico)$/i.test(pathname)) return 'public, max-age=604800';
  return 'public, max-age=0, must-revalidate';
}

/** A copy of an asset response with the page headers (and its cache time) added. */
export function withPageHeaders(res, pathname = null) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(PAGE_HEADERS)) out.headers.set(k, v);
  if (pathname != null && res.status === 200) out.headers.set('cache-control', cacheControlFor(pathname));
  return out;
}
