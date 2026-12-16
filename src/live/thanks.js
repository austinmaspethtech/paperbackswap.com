// The thank-you note form, shown after a book arrives (Library Card and the Wish Granted page).
import { api, say, esc } from '../lib/api.js';

/** A short form to thank the member who mailed a book, shown right after it’s marked received. */
export function thanksForm(requestId, who) {
  return `<form class="panel" data-thanks-form="${requestId}" style="margin-top:12px">
    <p><label for="tn-${requestId}"><strong>Leave ${esc(who)} a thank-you note?</strong> (optional, up to 500 characters)</label><br>
    <textarea id="tn-${requestId}" rows="3" maxlength="500" style="width:100%" placeholder="It arrived safe and sound. Thank you!"></textarea></p>
    <p><button class="btn btn-primary" type="submit">Send my note</button> <span role="status" aria-live="polite" data-tn-out></span></p></form>`;
}
export function wireThanksForm(root) {
  root.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-thanks-form]');
    if (!f) return;
    e.preventDefault();
    const out = f.querySelector('[data-tn-out]');
    const r = await api(`requests/${f.dataset.thanksForm}/thanks`, { method: 'POST', body: { note: f.querySelector('textarea').value } });
    if (r.ok) f.innerHTML = '<p>Your note is on its way. Thank you for saying thanks.</p>';
    else out.textContent = say(r);
  });
}
