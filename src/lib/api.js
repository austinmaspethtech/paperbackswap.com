// Talks to the club's server (/api) from the browser. On the preview, where there is no server,
// every call answers { ok: false, offline: true } and pages fall back to their sample data.
const root = () => document.documentElement.dataset.root || './';

export async function api(path, { method = 'GET', body } = {}) {
  try {
    const res = await fetch(root() + 'api/' + path.replace(/^\//, ''), {
      method,
      credentials: 'same-origin',
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const type = res.headers.get('content-type') || '';
    if (!type.includes('application/json')) return { ok: false, offline: true, status: res.status, data: {} };
    return { ok: res.ok, status: res.status, data: await res.json() };
  } catch {
    return { ok: false, offline: true, status: 0, data: {} };
  }
}

let mePromise;
/** The signed-in member and their at-a-glance numbers, or null. Asked once per page. */
export function me() {
  mePromise ||= api('me').then((r) => (r.ok ? r.data : null));
  return mePromise;
}

/** Librarian-voice messages for the server's error codes. */
export const SAY = {
  bad_email: 'That email doesn’t look quite right. Could you check it?',
  bad_code: 'That code didn’t match, or it has expired. You can ask for a new one.',
  too_many_codes: 'We’ve sent several codes in the last hour. Please wait a little, then try again.',
  sign_in: 'Please sign in first.',
  not_enough_credits: 'You’ll need a Book Credit to request this one. The quickest way to earn one is to mail a book someone’s waiting for.',
  not_enough_money: 'You need 99¢ of PBS Money for the Swap Fee. You can add some in the Kiosk.',
  copy_gone: 'Someone got to that copy first. Add it to your Wish List and we’ll offer you the next one.',
  copy_offered: 'That copy is being offered to the next member in line. Add it to your Wish List to save your place.',
  own_copy: 'That copy is on your own Bookshelf.',
  wish_limit: 'Your Wish List is full. Remove one to make room.',
  not_set_up: 'This part of the site isn’t switched on yet.',
  server: 'Something went wrong on our end. Please try again in a minute.',
};
export const say = (r) => SAY[r.data?.error] || SAY.server;
