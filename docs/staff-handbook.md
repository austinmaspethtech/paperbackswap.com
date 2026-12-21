# Staff Desk handbook

For PaperBackSwap staff (Liese and the team). Launch list C35. Plain steps for the everyday jobs. The Staff Desk is at **/staff/**; payments and email are at **/staff-money/**. Both open only for staff accounts. Every change you make goes in the **Staff log** with your name and the reason you typed, and nothing in the log can be edited or deleted.

Before launch you'll practise on the private staging site with a copy of the real club, with payments and postage still in test mode.

## Ground rules
- Always type a real reason. "Member asked" is fine; "fix" is not. The member's next helper reads it.
- Never ask a member for their password or a sign-in code. Staff can't see codes, by design. To help someone who can't sign in, check their email address on their record and tell them to use "Email me a code" or "Forgot your password?".
- Money questions: look at the member's **Ledger** first. Every credit and cent is a line there with a reason.
- If something looks wrong across many members (balances, emails not going out), don't fix members one by one. Tell Austin, and if needed turn on **Read-only mode** (below).

## The club today
The first panel: active members, books on shelves, requests waiting for a yes, books waiting to be mailed, books in the mail, open Wish List offers, open questions, and PBS Money held for members. Below it, **Nightly ledger check**: "All balanced" is normal. "Needs a look" lists what doesn't add up, with request or member numbers; staff also get an email. Nothing is changed automatically: pass it to Austin.

## Find a member
Search by email, nickname, name or member number. Their record shows:
- **Adjust a balance**: Book Credits, Free Swaps or PBS Money (in dollars, like 3.00). Use a minus sign to take away. Typical uses: a credit back after a book arrived damaged, a goodwill credit, fixing a mistake. The member sees the change on My History in plain words.
- **Account status**: Active, Frozen (can't sign in; their books are paused) or Closed. Freeze for suspected fraud or abuse while you look into it. Write why.
- **Give a yearly service**: Box-O-Books or the Book Journal, for a year (prizes, apologies, volunteers).
- **Requests**: every swap they're part of, as requester or sender. **Settle** moves a stuck swap by hand (for example, marked received when both members confirm by message). The page tells you what will happen to credits before you confirm.
- **Ledger**: every entry, newest first.
- **Staff notes**: notes only staff see.

## Questions from members
Questions and problem reports ("arrived with a problem", reported messages) land here. Reply in the box: the member reads your answer on their Help page under "Your questions" and gets an email that an answer is waiting. For a problem report you can give the requester **1 credit back** from the same screen. Close the question once answered.

## Forums
Hide a post or topic that breaks the rules (it stays in the record), lock a topic, and see what members reported. Members can edit and remove their own posts. **Photos waiting for a look**: photos on forum posts stay hidden until a staff member approves them. Turn down anything personal (addresses, children's faces, documents) or off-topic.

## Spotlights
Pick Book of the Day, Week or Month, Hot Topic, Review of the Week, and Member of the Week (only members who chose to be on the Honor Roll; it adds 1 Book Credit). Each pick needs a line for the home page.

## PBS Market and Box-O-Books
Stock Market items, mark orders shipped or refund them. Box-O-Books listings and trades are visible here.

## Welcome Back credit
Members from the old site get a Welcome Back Stamp and, until the date shown, 1 Book Credit the first time they sign in to the new site (Standard and Limited members). You can change the last day here.

## Read-only mode
For moving day or an emergency. While it's on, every page shows a banner, members can browse and sign in but nothing changes, and deadlines stand still (nothing expires or goes "lost"). Type a message for members, press **Turn read-only on**, confirm. Turn it off the same way. If the panel says it's set by the READ_ONLY variable, only Austin can turn it off (in Cloudflare).

## Payments and email (/staff-money/)
- **Connections**: whether Stripe, EasyPost and Postmark are connected and whether they're in test or live mode. No keys are ever shown.
- **Kiosk payments**: every purchase. **Refund** asks for a reason, takes back what wasn't used (credits, PBS Money, the membership, an unused gift certificate), refunds the card or PBS Money, emails the member and logs it.
- **Email outbox**: every email the club sent or held, with a readable copy. Sign-in, reset and gift codes are never shown. "Held" means test mode or a Sample address; "skipped" shows why (member turned that email off, account closed, nothing left to say).
- **Blocked addresses**: addresses that bounced or marked us as spam. Unblock only after the member confirms the address works, and write why.

## Common situations
| A member says… | Do this |
|---|---|
| "My book never arrived" | Find the request. If it's still "mailed", the system marks it lost after 26 days and gives the credit back automatically. Earlier, ask the sender by message; settle by hand only when both agree. |
| "It shows received but never came" | The system marks a book received if USPS scanned it delivered or the requester was away 14 days. Open the member record, find the request (it says "marked received by the system"), and press **Undo auto-received** with a reason. The sender's credit is taken back (their balance can go below zero if they spent it) and the request returns to "mailed", counted on the staff home as "Auto-received, disputed, to settle". Then settle it by hand: received, received with a problem, or lost. The system leaves it alone until you do. |
| "It arrived damaged" | They mark "arrived with a problem"; it lands in Questions. Reply, and give 1 credit back if it's fair. The sender keeps their credit (club rule, to confirm). |
| "I was charged but got nothing" | Kiosk payments: find it. If it says paid, check their Ledger; if it's missing there, tell Austin (don't adjust by hand). |
| "I can't sign in" | Check the email on their record and its status (Frozen?). Tell them to use an emailed code. Never read out a code. |
| "Someone is rude in messages" | Reported messages arrive in Questions. Hide, warn, or freeze for repeat abuse, with a reason. |
| "Please close my account" | They can do it themselves at Close My Account. If you do it, check their Ledger first: credits and PBS Money left behind are lost. |
