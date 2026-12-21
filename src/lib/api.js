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
    const out = { ok: res.ok, status: res.status, data: await res.json() };
    // Anything that changed something: refresh the at-a-glance numbers everywhere on the page.
    if (method === 'POST' && res.ok && !/^\/?(sign-in|sign-out|help\/ask)/.test(path)) refreshMe();
    return out;
  } catch {
    return { ok: false, offline: true, status: 0, data: {} };
  }
}

/** True on the real site (server behind it); false in the static preview, which uses sample data. */
export const isLive = () => document.documentElement.dataset.live === 'true';

let mePromise;
/** The signed-in member and their at-a-glance numbers, or null. Asked once per page. */
export function me() {
  mePromise ||= api('me').then((r) => (r.ok ? r.data : null));
  return mePromise;
}

/**
 * Ask the server for fresh numbers and tell the page ('pbs:me' event with the member, or null).
 * The strip, Member Card totals and book pages listen for it.
 */
let refreshTimer;
export function refreshMe() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    const r = await api('me');
    const m = r.ok ? r.data : null;
    mePromise = Promise.resolve(m);
    document.dispatchEvent(new CustomEvent('pbs:me', { detail: m }));
  }, 50);
}
/** Run fn(member) now and again whenever the numbers change. */
export function onMe(fn) {
  me().then(fn);
  document.addEventListener('pbs:me', (e) => fn(e.detail));
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Librarian-voice messages for the server's error codes. */
export const SAY = {
  bad_email: 'That email or nickname doesn’t look quite right. Could you check it?',
  school_details: 'Please give the school’s name, its town, and the two-letter state.',
  too_many_nominations: 'Thank you for all the nominations. Please give the team a few days to look at them before adding more.',
  school_not_approved: 'That school isn’t approved yet. Approve it first, or send the books to a PBS hub.',
  ship_to_needed: 'Please add the full mailing details (name and address) for the member.',
  already_reviewed: 'Someone on the team has already looked at this account.',
  keep_which: 'Please choose the account to keep (the member number of the person’s existing account).',
  has_open_swaps: 'This account has swaps in progress. Settle them first, then close it as a duplicate.',
  nickname_set: 'You already have a nickname. You can change it on My Account.',
  bad_code: 'That code didn’t match, or it has expired. You can ask for a new one.',
  too_many_codes: 'We’ve sent several codes in the last hour. Please wait a little, then try again.',
  sign_in: 'Please sign in first.',
  not_enough_credits: 'You’ll need a Book Credit to request this one. The quickest way to earn one is to mail a book someone’s waiting for.',
  not_enough_money: 'You need 99¢ of PBS Money for the Swap Fee. You can add some in the Kiosk.',
  copy_gone: 'Someone got to that copy first. Add it to your Wish List and we’ll offer you the next one.',
  copy_offered: 'That copy is being offered to the next member in line. Add it to your Wish List to save your place.',
  label_locked: 'This label can’t be voided here. Please ask the team on the Help page for the postage refund.',
  own_copy: 'That copy is on your own Bookshelf.',
  too_late_to_add: 'The first hour is over, so this request has gone to the sender. You can request that book separately.',
  other_sender: 'That book belongs to a different member. Add books from the same member only.',
  already_requested: 'You already have a request open for that book.',
  wish_limit: 'Your Wish List is full. Remove one to make room.',
  not_set_up: 'This part of the site isn’t switched on yet.',
  server: 'Something went wrong on our end. Please try again in a minute.',
  search_too_wide: 'Please type some words or choose a genre first, so we know what to watch for.',
  too_many_searches: 'You have 25 saved searches, the most we keep. Please remove one first.',
  read_only: 'The club is paused for a little while as we move to the new site, so nothing can be changed right now. Everything will be just as you left it.',
  bad_isbn: 'That doesn’t look like an ISBN. It’s the 10 or 13 digits on the back cover or copyright page.',
  unknown_isbn: 'We couldn’t find that ISBN in any book list. Check the digits, or post it by title and author under “No ISBN?”.',
  copy_requested: 'Someone has requested that copy, so it has to stay until the swap is done.',
  too_late: 'That swap closed more than six months ago, so it can’t be changed here. Ask the team on the Help page.',
  need_nickname: 'Choose a nickname first (just above), so members know who you are without your full name.',
  no_such_member: 'We couldn’t find a member with that nickname.',
  too_many_friends: 'Your Friends list is full (500). Remove someone to add someone new.',
  too_many_watches: 'You’re watching 200 topics. Stop watching one to add another.',
  note_locked: 'Someone has requested that copy, so its condition note stays as it was when they asked.',
  need_title_author: 'Type the title and the author (at least two letters each).',
  offer_closed: 'That offer has closed. The book went to the next member in line.',
  not_now_used: 'You’ve already used Not Now for this book. You can accept it or decline it.',
  read_only_forums: 'A la Carte members can read the forums. Standard and Limited members can post.',
  topic_locked: 'This topic is closed to new replies.',
  too_short: 'Please write a little more.',
  too_many_questions: 'We’ve got your questions. Please give us a little time to answer.',
  staff_only: 'This page is for PaperBackSwap staff.',
  note_needed: 'Please add a short reason. It goes in the staff log.',
  too_soon: 'That was done less than a week ago. Please give it a few more days.',
  would_go_negative: 'That would take the balance below zero.',
  note_no_contact: 'Please leave out email addresses, phone numbers and web links. Say only what you need, such as “no strong perfume smell.”',
  note_no_discussion: 'A condition can’t ask the sender to contact you or talk it over. State it plainly, such as “Paperbacks only.”',
  bad_amount: 'That amount isn’t allowed.',
  no_refund_due: 'The refund window has passed or the refund schedule gives nothing back. Staff can still refund with “Refund in full anyway”.',
  address_printed: 'The sender has already opened or printed your address, so this can’t be canceled here. Please send them a message.',
  members_only: 'This forum is for signed-in members. Please sign in to read it.',
  bad_status: 'That step isn’t possible for this request right now.',
  not_yours: 'That one belongs to another member.',
  not_found: 'We couldn’t find that. It may have been removed.',
  not_yourself: 'Staff can’t change their own account status.',
  needs_box_o_books: 'Box-O-Books is $8 a year. It arrives in the Kiosk soon.',
  needs_book_journal: 'The Book Journal is $8 a year. It arrives in the Kiosk soon.',
  already_offered: 'You’ve already offered a box for this one.',
  not_mailed_yet: 'Leave feedback once their box has been mailed to you.',
  sold_out: 'Sorry, that one just sold out.',
  not_enough_money_market: 'You don’t have enough PBS Money for this order. Add some in the Kiosk.',
  sender_away: 'The member who has that copy is away just now. Add it to your Wish List and we’ll offer you the next copy.',
  name_needed: 'Please fill in your first and last name.',
  bad_nickname: 'Nicknames can use letters, numbers, spaces, dots, dashes and underscores, 2 to 30 of them.',
  school_has_gifts: 'This school already has gifts, so it can’t be closed or declined until its books are bought.',
  school_not_open: 'That school isn’t taking gifts right now.',
  bad_target: 'A target should be between $5 and $10,000.',
  nothing_changed: 'That is already the nickname.',
  nickname_locked: 'Nicknames are permanent. To change yours, please contact us and a team member will do it.',
  nickname_taken: 'Another member already uses that nickname. Could you pick another?',
  address_incomplete: 'Please fill in the street address and the city.',
  bad_state: 'Please use the two-letter state code, like GA or NY. For APO and FPO, use AA, AE or AP.',
  bad_zip: 'Please use a 5-digit ZIP code, or ZIP+4 like 30301-1234.',
  list_full: 'That list is full. Remove a few to make room.',
  bad_rating: 'Please choose 1 to 5 stars.',
  bad_request: 'Something in that form wasn’t quite right. Please check it and try again.',
  not_a_member: 'Your account isn’t active right now. Please ask the team on the Help page.',
  no_such_member: 'We couldn’t find a member with that nickname. Check the spelling, or message them from a swap on your Member Card.',
  too_many_invites: 'You’ve invited a lot of friends lately (5 a day, 20 a month). Please try again later.',
  bad_note: 'Please leave web addresses out of the note.',
  not_open: 'Tell a Friend isn’t open yet.',
  too_many_messages: 'You’ve sent a lot of messages this hour. Please wait a little, then try again.',
  no_address: 'That member hasn’t added a mailing address yet.',
  which_member: 'More than one member’s nickname starts that way. Pick one from the list as you type.',
  not_enough_to_give: 'That’s more than you have on your Member Card. Try a smaller amount.',
  // Sign-in, joining and closing an account
  bad_password: 'That email and password didn’t match. If you haven’t set a password on the new site yet, or your old one doesn’t work, use “Email me a code instead”.',
  use_code: 'That’s a lot of tries. For your safety, please sign in with an emailed code for now.',
  human_check: 'Please tick the “I’m not a robot” box first.',
  slow_down: 'We’ve had a lot of tries from your connection. Please wait a little, then try again.',
  password_short: 'Please use at least 8 characters. A short sentence you’ll remember works well.',
  password_long: 'That password is longer than we can take. Please use 128 characters or fewer.',
  password_common: 'That password is one people guess first. Please choose something more your own.',
  password_personal: 'Please don’t use your email or nickname in your password.',
  bad_current_password: 'That isn’t your current password. You can reset it from the Sign In page.',
  must_be_adult: 'PaperBackSwap members must be 18 or older. Please tick the box to confirm.',
  us_only: 'PaperBackSwap swaps by US mail, so members need a US mailing address (APO, FPO and DPO count).',
  must_agree: 'Please read the PaperBackSwap promise and tick the box to agree.',
  pick_membership: 'Please choose a membership. A la Carte is free to start.',
  already_member: 'That email already belongs to a member. Please sign in instead.',
  type_close: 'Please type the word CLOSE to confirm.',
  swaps_open: 'You have swaps in progress. Please finish them first, so nobody is left waiting for a book.',
  balances_changed: 'Your balances changed a moment ago. Please look over what you’d leave behind once more.',
  own_review: 'That’s your own review. Other members can mark it helpful.',
  bad_photo: 'That picture couldn’t be used. Try a JPEG, PNG or WebP photo.',
  too_many_photos: 'That’s as many photos as we can take for now: 3 a post and 10 a day.',
  bad_date: 'Please use a date like 2027-06-30.',
  choose_first: 'Choose that spotlight first, then add its picture.',
  note_length: 'Please write a few words, up to 500 characters.',
  not_arrived: 'You can leave a thank-you note once the book has arrived.',
  thanks_too_late: 'It’s been a while since this book arrived, so the thank-you note window has closed.',
  already_thanked: 'You’ve already left a thank-you note for this one. Thank you!',
  story_length: 'Please write at least a couple of sentences, up to 1,500 characters.',
  attribution_needed: 'Please tell us how to sign your story, like “JuneBug, Kentucky”.',
  story_waiting: 'Thank you! Your last story is still with the team. You can send another once they’ve read it.',
  profile_incomplete: 'Please fill in a name, a role and a few words about them.',
  bad_year: 'Please pick a year from the list.',
  own_kudos: 'That’s you! Tip your hat to another member.',
  not_established: 'Once you’ve been in the club a month and finished a swap, you can tip your hat to other members.',
  kudos_given: 'You’ve already tipped your hat to this member this year. Thank you!',
  not_eligible: 'This member isn’t at that standing yet.',
  monthly_cap: 'That’s as many thank-you credits as the club gives this month.',
  already_given: 'Already done for this member.',
  guestbook_once: 'You’ve signed today. Come back tomorrow.',
  consent_needed: 'Please tick the box to confirm everyone in the photo agreed to share it.',
  not_arrived_yet: 'You can add an “it arrived” photo once the book is marked received.',
  swap_not_mailed: 'You can add a drop-off photo once the book is marked mailed.',
  photo_needed: 'Please add at least one photo.',
  bad_video: 'That doesn’t look like a YouTube video link. Try copying it from the Share button.',
  title_needed: 'Please give your video a short title.',
  own_video_only: 'Please share only videos you made yourself.',
  videos_waiting: 'You have a few videos waiting for the team already. You can send more once they’ve had a look.',
  already_sent: 'You’ve already sent that one. Thank you!',
  public_place_only: 'Gatherings are for public places like libraries, cafés and bookstores, never a home.',
  gathering_incomplete: 'Please fill in a name, the place, the city and the state.',
  venue_name_only: 'Please give the name of the place (like “Main Street Library”) rather than a street address.',
  gatherings_waiting: 'You have gatherings waiting for the team already.',
  gathering_past: 'That gathering has already happened.',
  gathering_not_yet: 'Photos can be added once the gathering has happened.',
  alt_needed: 'Please describe the picture in a few words, for members who can’t see it.',
  own_post: 'That’s your own post. Other members can thank you for it.',
  not_on_honor_roll: 'That member hasn’t chosen to be on the Honor Roll, so they can’t be Member of the Week.',
};
export const say = (r) => SAY[r.data?.error] || SAY.server;

/** Escape text before putting it into HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** "Dec 14" style dates in the member's own time zone, with the year when it isn't this year ("Nov 16, 2027"). */
export const when = (iso, withTime = false) => {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  const opts = { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}), ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) };
  return d.toLocaleString('en-US', opts);
};
