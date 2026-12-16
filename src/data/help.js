// The Help center: answers grouped by topic, built from the club rules in src/lib/rules.js and
// docs/legacy/rules-and-deadlines.md. Answers that depend on rules still being confirmed say so.
import { DEADLINES, MEMBERSHIPS, PRICES, NEW_MEMBER_BONUS } from '../lib/rules.js';

const fee = `${Math.round(PRICES.swapFee * 100)}¢`;

export const HELP = [
  ['Getting started', [
    ['How does PaperBackSwap work?', 'Post the books you’re done with. When a member requests one, you mail it and pay that postage. When it arrives you earn a Book Credit, and you can spend it on any book in the club, mailed to you free by its owner.', 'start join basics'],
    ['What do I get for joining?', `${NEW_MEMBER_BONUS.credits} Welcome Credits, set aside on your Member Card the day you join. They’re yours to spend once you’ve posted ${NEW_MEMBER_BONUS.postAtLeast} books and the first book you mail has arrived. That way the club’s credits always stand for books really mailed. Your First Week page walks you through it.`, 'bonus new member welcome credits join'],
    ['What are Stamps and the Book Passport?', 'Stamps go on your Member Card for the things that make the club work: mailing books, writing reviews other members find helpful, and being a good neighbor in the forums. Each Stamp is dated and placed in your Book Passport, like a stamp from somewhere you’ve been. Stamps are for fun and thanks. They aren’t worth credits or money and can’t be traded.', 'stamps passport book passport badges honor roll standing'],
    ['Who can join?', 'Readers in the United States, including APO, FPO and DPO military addresses.', 'join country military apo fpo'],
    ['What’s the Golden Book Rule?', 'Only post a book you’d be happy to get in your own mailbox: no missing pages, water damage, smoke smell or heavy marking.', 'condition rule'],
  ]],
  ['Finding and requesting books', [
    ['How do I request a book?', 'Find it, then choose Order This Book. It uses 1 Book Credit (2 for an audiobook on CD). The member who has it mails it to you and pays the postage.', 'order request'],
    ['What if nobody has the book I want?', 'Add it to your Wish List. When someone posts it, the first member in line gets the first chance at it. Books nobody has posted yet show on the Club Wish List.', 'wish list missing'],
    ['How does my place in line work?', 'First come, first served, by the date you added the wish. Your membership changes how many wishes you can have, not your place. Holds and Vacation Hold keep your place for when you return.', 'line place queue'],
    ['When a book I wished for is posted, what happens?', `You get the first chance at it for ${DEADLINES.wishOfferHours} hours. Say yes and it’s requested; say Not Now once and you keep your place; say no and the wish comes off your list. Or turn on auto-request and it’s requested for you when you have the credits.`, 'offer 48 hours auto request not now'],
    ['What are the Reminder List and TBR Pile?', 'The Reminder List emails you when someone posts a book, without putting you in line for it. The TBR Pile is books you mean to read. Both are on My Book Lists, and only you can see them.', 'reminder tbr lists'],
    ['Can I cancel a request?', 'Yes, until the sender mails it. Your Book Credit comes back to you straight away. Use Cancel my request on your Member Card.', 'cancel request'],
  ]],
  ['Mailing books', [
    ['How long do I have to answer a request?', `${DEADLINES.respondDays} full days to say yes. After saying “I can mail it,” ${DEADLINES.mailByDaysAfterAccept} days to mail it, and ${DEADLINES.markMailedGraceDays} more to mark it mailed. About a week in all.`, 'deadline answer respond'],
    ['How should I wrap and mail a book?', 'Wrap it so it stays dry and flat: a padded mailer or a plastic sleeve inside paper works well. Most members mail by Media Mail at the post office. Click Mailed on your Member Card once it’s sent so the member knows it’s coming.', 'wrap wrapper media mail post office package'],
    ['When do I get my Book Credit?', 'When the member marks it received. If they forget, the club releases it after the book would normally have arrived.', 'credit earn received'],
    ['What if I can’t mail a book I said yes to?', 'Use “I can’t mail it after all” on your Member Card. The member gets their credit back and the book comes off your shelf.', 'cant mail cancel sender'],
    ['Do I need a tracking number?', 'No. You can add one when you click Mailed, and the member will see it.', 'tracking'],
    ['Can I print postage on the site?', `Printable Postage is coming. It will cost the postage plus a ${Math.round(PRICES.postagePrintingFee * 100)}¢ printing fee from your PBS Money.`, 'postage label print'],
  ]],
  ['When something goes wrong', [
    ['A book never arrived. What now?', `If it hasn’t arrived ${DEADLINES.lostAfterDaysContiguous} days after it was mailed (${DEADLINES.lostAfterDaysOutside} if either of you is outside the lower 48), it’s marked lost and your Book Credit comes back. If you’re worried sooner, ask the team below.`, 'lost never arrived missing mail'],
    ['A book arrived damaged, smelly or wrong.', 'On your Member Card, choose “It arrived with a problem,” say what happened, and the team will look into it and write back on this page.', 'problem damaged smell smoke wrong book pages'],
    ['My request was canceled after the book was mailed.', 'Please ask the team below with the book’s title. They can see the whole swap and put it right.', 'canceled after mailed'],
    ['I received two copies of a book.', 'Lucky you. Keep one and post the other to your Bookshelf. If you think it’s a mistake, ask the team.', 'two copies duplicate'],
    ['I can’t click Mailed or Received.', 'Refresh the page and try again. If the button still doesn’t work, ask the team below with the book’s title.', 'button stuck mark mailed received'],
  ]],
  ['Your account', [
    ['How do I go on vacation?', 'Turn on Vacation Hold on My Account. Nobody can request your books while you’re away, and your place in every Wish List line is kept. Turn it off when you’re back.', 'vacation away hold pause'],
    ['How do I change my address or name?', 'On My Account. Members only see your address once they’ve agreed to mail you a book.', 'address name change move'],
    ['How do I change my email?', 'Please ask the team below; for your safety a person makes that change.', 'email change'],
    ['Where can I see my credits coming and going?', 'My History lists every Book Credit, Free Swap and cent of PBS Money, and every swap you’ve finished.', 'history transactions archive records'],
    ['How do I sign in?', 'Type your email on the Sign In page and we’ll email you a 6-digit code. There’s no password to remember.', 'sign in login password code'],
  ]],
  ['Membership and money', [
    ['What does membership cost?', `Standard is $${MEMBERSHIPS.standard.price} a year with no Swap Fees. Limited is $${MEMBERSHIPS.limited.price} a year with ${MEMBERSHIPS.limited.freeRequests} requests free of the Swap Fee, then ${fee} each. A la Carte is free with a ${fee} Swap Fee per request.`, 'price cost membership standard limited a la carte'],
    ['What is PBS Money?', 'A balance on your Member Card for Swap Fees, Printable Postage and the PBS Market. You add it in the Kiosk.', 'pbs money wallet balance'],
    ['Can I buy Book Credits?', `Yes, $${PRICES.credit.toFixed(2)} each, or $${PRICES.creditBulk.toFixed(2)} each when you buy ${PRICES.creditBulkMin} or more, up to ${PRICES.creditMonthlyMax} a month, in the Kiosk.`, 'buy credits kiosk'],
    ['What are Free Swaps?', 'Requests with no Swap Fee. Limited members have them, and they’re used automatically before PBS Money.', 'free swap'],
    ['Can I give credits to a good cause?', 'Yes. Giving lists the causes, and you can give Book Credits or PBS Money, in memory or honor of someone if you like.', 'give donate charity school military memory'],
  ]],
  ['Community', [
    ['Who can post in the forums?', 'Standard and Limited members can post. A la Carte members can read every forum.', 'forums post community'],
    ['What is the Honor Roll?', 'The members who mailed the most books this year. You choose whether to be listed on My Account, and it shows your nickname only.', 'honor roll top'],
    ['Can I write a review?', 'Yes, on any book’s page: a star rating and a few words, no spoilers please.', 'review rating stars'],
  ]],
];
