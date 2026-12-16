// The human check (Cloudflare Turnstile), loaded only when the server asks for it: on joining, and after
// several wrong passwords. Known members never see it otherwise. If it can't load (old browsers, blockers),
// the page says so and offers the emailed code, so nobody is locked out.
import { api } from './api.js';

let options;
export async function authOptions() {
  options ||= api('auth/options').then((r) => (r.ok ? r.data : { humanCheckSiteKey: null, agreement: null }));
  return options;
}

let scriptPromise;
function loadScript() {
  scriptPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
    s.onerror = () => reject(new Error('blocked'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('timeout')), 15000);
  });
  return scriptPromise;
}

/**
 * Show the check inside `box`. Resolves with a getter for the latest token ('' until it's done),
 * or null when the check is switched off (test mode). Calls onFail(message) if it can't load.
 */
export async function showHumanCheck(box, onFail) {
  const { humanCheckSiteKey } = await authOptions();
  if (!humanCheckSiteKey) return null;
  let token = '';
  box.hidden = false;
  try {
    const t = await loadScript();
    if (!box.dataset.rendered) {
      box.dataset.rendered = '1';
      t.render(box, { sitekey: humanCheckSiteKey, theme: 'light', callback: (v) => { token = v; }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; } });
    }
  } catch {
    onFail?.('The “I’m not a robot” check couldn’t load in this browser.');
  }
  return () => token;
}
