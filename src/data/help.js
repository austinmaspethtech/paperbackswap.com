// The Help center: answers grouped by topic, built from the club rules in src/lib/rules.js and
// docs/legacy/rules-and-deadlines.md. Answers that depend on rules still being confirmed say so.
import { DEADLINES, MEMBERSHIPS, PRICES, NEW_MEMBER_BONUS } from '../lib/rules.js';
import { STANDING } from '../lib/rewards.js';
import { LIFE } from '../lib/club-life.js';

const fee = `${Math.round(PRICES.swapFee * 100)}¢`;
const cents = (d) => `${Math.round(d * 100)}¢`;
const dollars = (d) => `$${d.toFixed(2)}`;

export const HELP = [
  ['Getting started', [
    ['How does PaperBackSwap work?', 'Post the books you’re done with. When a member requests one, you mail it and pay that postage. When it arrives you earn a Book Credit, and you can spend it on any book in the club, mailed to you free by its owner.', 'start join basics'],
    ['What do I get for joining?', `${NEW_MEMBER_BONUS.credits} Welcome Credits, set aside on your Member Card the day you join. They’re yours to spend once you’ve posted ${NEW_MEMBER_BONUS.postAtLeast} books and the first book you mail has arrived. That way the club’s credits always stand for books really mailed. Your First Week page walks you through it.`, 'bonus new member welcome credits join'],
    ['What are Stamps and the Book Passport?', 'Stamps go on your Member Card for the things that make the club work: mailing books, writing reviews other members find helpful, and being a good neighbor in the forums. Each Stamp is dated and placed in your Book Passport, like a stamp from somewhere you’ve been. Stamps are for fun and thanks. They aren’t worth credits or money and can’t be traded.', 'stamps passport book passport badges honor roll standing'],
    ['Who can join?', 'Adults 18 and over with a US mailing address, including APO, FPO and DPO military addresses. Each person has one account. If you were a member before, please don’t join again: sign in with your old email or nickname, or ask the team below to open your old account, and you’ll keep your history and your place in line.', 'join country military apo fpo one account former member rejoin second account'],
    ['What’s the Golden Book Rule?', 'Only post a book you’d be happy to get in your own mailbox: no missing pages, water damage, smoke smell or heavy marking.', 'condition rule'],
    ['Do I need a nickname?', 'Yes. Every member has one, and it’s how other members know you in the forums, on the Honor Roll and in swaps. It must be unique (capitals don’t count), and you can sign in with it instead of your email. Members coming over from the old site choose one the first time they sign in.', 'nickname name username screen name sign in'],
    ['What do the standing levels mean?', `Your Member Card shows your standing in the club: ${STANDING.map((x) => x.name).join(', ')}. It grows with the swaps you finish, the different members who have thanked you, and your years in the club. It’s recognition only and never costs or earns credits.`, 'standing level trusted senior distinguished friend of the club member card'],
    ['Is there a guide for my first week?', 'Yes, Your First Week walks you through posting your first books, making your Wish List and mailing your first swap. Tour Guides (members who volunteer to help) answer questions in the Say hello forum.', 'first week new member tour guide help start'],
  ]],
  ['Finding and requesting books', [
    ['How do I request a book?', 'Find it, then choose Order This Book. It uses 1 Book Credit (2 for an audiobook on CD). The member who has it mails it to you and pays the postage.', 'order request'],
    ['What if nobody has the book I want?', 'Add it to your Wish List. When someone posts it, the first member in line gets the first chance at it. Books nobody has posted yet show on the Club Wish List.', 'wish list missing'],
    ['How does my place in line work?', 'First come, first served, by the date you added the wish. Your membership changes how many wishes you can have, not your place. Holds and Vacation Hold keep your place for when you return.', 'line place queue'],
    ['When a book I wished for is posted, what happens?', `You get the first chance at it for ${DEADLINES.wishOfferHours} hours. Say yes and it’s requested; say Not Now once and you keep your place; say no and the wish comes off your list. Or turn on auto-request and it’s requested for you when you have the credits.`, 'offer 48 hours auto request not now'],
    ['What are the Reminder List and TBR Pile?', 'The Reminder List emails you when someone posts a book, without putting you in line for it. The TBR Pile is books you mean to read. Both are on My Book Lists, and only you can see them.', 'reminder tbr lists'],
    ['Can I cancel a request?', 'Yes, until the sender mails it. Your Book Credit comes back to you straight away. Use Cancel my request on your Member Card. If the sender has already said yes, please send them a quick message too, so they don’t wrap it.', 'cancel request'],
    ['How many books can be on my Wish List?', `Up to ${MEMBERSHIPS.standard.wishLimit} for Standard members, ${MEMBERSHIPS.limited.wishLimit} for Limited and ${MEMBERSHIPS.alacarte.wishLimit} for A la Carte. If your membership changes to one with a smaller list, your oldest wishes stay in line and the newest move to your Reminder List.`, 'wish list limit how many 500 200 100'],
    ['Does an audiobook cost more?', 'An audiobook on CD uses 2 Book Credits, because it costs more to mail. Paperbacks and hardcovers use 1.', 'audiobook audio cd credits two'],
    ['What is Grant a Special Wish?', 'On Find Books, choose Show: Grant a Special Wish to see the books members have waited longest for, where nobody has a copy to send. If one is on your shelf, post it: it goes straight to the member who has waited longest.', 'special wish longest wait grant find'],
    ['What are Unique Wishes, and what is the Library Sale Helper?', 'Unique Wishes are books only one or two members want and nobody has. The Library Sale Helper (from My Wish List) lets you scan or type an ISBN at a book sale or thrift shop to see right away whether members are wishing for it.', 'unique wishes library sale helper thrift scan isbn'],
    ['What are Requestor Conditions?', 'Notes like smoke-free or pet-free home, set on My Account. They show to the member on the other side of a swap and on book pages, so you can choose copies that suit you.', 'requestor conditions smoke free pet free allergies'],
  ]],
  ['Posting books', [
    ['How do I post a book?', 'On My Bookshelf, type the ISBN from the back cover, or press Scan to use your phone’s camera on the barcode. We find the title and cover for you. Books with no ISBN (older books) can be posted with the title and author.', 'post bookshelf isbn scan barcode add book list'],
    ['Which books can I post?', 'Paperbacks, hardcovers and audiobooks you own, in a condition you’d be happy to receive (the Golden Book Rule): no missing or loose pages, water damage, mold, smoke or pet smell, or heavy marking. Ex-library books, signed books and book club editions are fine. Not allowed: advance reader copies and proofs, print-on-demand books, magazines and single comics, and anything that isn’t a book. The Posting Rules page has the full list.', 'post rules allowed arc advance reader library ex-library condition print on demand magazines'],
    ['How do I describe a book’s condition?', 'Add a short note when you post it (for example “cover creased” or “some highlighting”). The member sees it before they request.', 'condition note describe'],
    ['How do I take a book off my shelf?', 'On My Bookshelf, choose Remove beside it. A book someone has already requested stays until the swap is finished or canceled.', 'remove take down shelf delete'],
    ['Can I pause my books without leaving?', 'Yes: Vacation Hold on My Account pauses requests for all your books and keeps your Wish List place.', 'pause hold shelf'],
  ]],
  ['Mailing books', [
    ['How long do I have to answer a request?', `${DEADLINES.respondDays} full days to say yes. After saying “I can mail it,” ${DEADLINES.mailByDaysAfterAccept} days to mail it, and ${DEADLINES.markMailedGraceDays} more to mark it mailed. About a week in all.`, 'deadline answer respond'],
    ['How should I wrap and mail a book?', 'Wrap it so it stays dry and flat: a padded mailer or a plastic sleeve inside paper works well. Most members mail by Media Mail at the post office. Click Mailed on your Member Card once it’s sent so the member knows it’s coming.', 'wrap wrapper media mail post office package'],
    ['When do I get my Book Credit?', 'When the member who asked for it marks it received. If it seems to be taking a while, send them a friendly message from the swap on your Member Card; members sometimes just forget to click. If a book hasn’t been marked received 26 days after you mailed it, it’s marked lost: the member gets their credit back and you don’t earn one, unless it turns up and they mark it received later.', 'credit earn received forgot'],
    ['What if I can’t mail a book I said yes to?', 'Use “I can’t mail it after all” on your Member Card. The member gets their credit back and the book comes off your shelf.', 'cant mail cancel sender'],
    ['Do I need a tracking number?', 'No. You can add one when you click Mailed, and the member will see it.', 'tracking'],
    ['Can I print postage on the site?', `Yes. Once you’ve said “I can mail it,” choose Print postage on your Member Card, weigh the package and pay from your PBS Money: the postage plus a ${Math.round(PRICES.postagePrintingFee * 100)}¢ printing fee. The tracking number is added for you.`, 'postage label print'],
    ['Are there any free postage fees?', `Standard members get one ${cents(PRICES.postagePrintingFee)} printing fee waived each month, and Limited members one each quarter. Limited and A la Carte members also earn a Free Swap for each package mailed with Printable Postage.`, 'courtesy fee postage free swap label'],
    ['I printed a label I can’t use.', 'Void it from the postage page before it’s scanned by the post office, and the postage and fee go back to your PBS Money.', 'void label refund postage'],
    ['How do I say thank you to the member who sent me a book?', 'When you mark a book received, you can write a thank-you note and tick “did an extra great job” for a lovely copy, carefully wrapped. Notes show on the sender’s Member Card.', 'thank you note great job received'],
  ]],
  ['When something goes wrong', [
    ['A book never arrived. What now?', `If it hasn’t arrived ${DEADLINES.lostAfterDaysContiguous} days after it was marked mailed (${DEADLINES.lostAfterDaysOutside} days if either of you is outside the contiguous US), the club marks it lost for you. Your Book Credit comes back, and a wished-for book goes back on your Wish List in your old place. If it turns up later, mark it received from My History (“It arrived after all”) so the sender gets their credit.`, 'lost never arrived missing mail late'],
    ['A book arrived damaged, smelly or wrong.', 'On your Member Card, choose “It arrived with a problem,” say what happened, and the team will look into it and write back on this page.', 'problem damaged smell smoke wrong book pages'],
    ['My request was canceled after the book was mailed.', 'If the book arrives anyway, find it in My History and choose “It arrived after all.” Your credit goes to the sender, just as if it had arrived on time. If you’d already received another copy, you don’t have to. Anything else, ask the team below.', 'canceled after mailed arrived late'],
    ['I received two copies of a book.', 'Lucky you. Keep one and post the other to your Bookshelf. If you think it’s a mistake, ask the team.', 'two copies duplicate'],
    ['I can’t click Mailed or Received.', 'Refresh the page and try again. If the button still doesn’t work, ask the team below with the book’s title.', 'button stuck mark mailed received'],
  ]],
  ['Your account', [
    ['How do I go on vacation?', 'Turn on Vacation Hold on My Account. Nobody can request your books while you’re away, and your place in every Wish List line is kept. Turn it off when you’re back.', 'vacation away hold pause'],
    ['How do I change my address or name?', 'On My Account. Members only see your address once they’ve agreed to mail you a book.', 'address name change move'],
    ['How do I change my email?', 'Please ask the team below; for your safety a person makes that change.', 'email change'],
    ['Where can I see my credits coming and going?', 'My History lists every Book Credit, Free Swap and cent of PBS Money, and every swap you’ve finished.', 'history transactions archive records'],
    ['How do I sign in?', 'With your nickname or your email, and your password. Forgot it? Choose “Email me a code instead” and we’ll send a 6-digit code to your email, or reset your password from the Sign In page.', 'sign in login password code nickname forgot'],
    ['How do I choose which emails I get?', 'On Email Choices you can turn off any kind of email, or use the unsubscribe link at the bottom of an email. Swap emails you need (a book to mail, a deadline) can’t be turned off while you’re a member.', 'email choices unsubscribe notifications too many emails'],
    ['How do I close my account?', 'On Close My Account. It shows any Book Credits and PBS Money you’d leave behind, waits until your swaps in progress are finished, and asks for your password. Closing can’t be undone, so if you just need a break, try Vacation Hold.', 'close account cancel delete leave quit'],
    ['Can I make the text bigger or the page darker?', 'Yes. Use A, A+ and A++ at the top of any page for bigger text, and Reading Lamp for a dark page at night, with a soft lamp glow at the edges. Both are remembered on this device.', 'text size bigger font reading lamp dark mode accessibility'],
  ]],
  ['Membership and money', [
    ['What does membership cost?', `Standard is $${MEMBERSHIPS.standard.price} a year with no Swap Fees. Limited is $${MEMBERSHIPS.limited.price} a year with ${MEMBERSHIPS.limited.freeRequests} requests free of the Swap Fee, then ${fee} each. A la Carte is free with a ${fee} Swap Fee per request.`, 'price cost membership standard limited a la carte'],
    ['What is PBS Money?', 'A balance on your Member Card for Swap Fees, Printable Postage and the PBS Market. You add it in the Kiosk.', 'pbs money wallet balance'],
    ['Can I buy Book Credits?', `Yes, $${PRICES.credit.toFixed(2)} each, or $${PRICES.creditBulk.toFixed(2)} each when you buy ${PRICES.creditBulkMin} or more, up to ${PRICES.creditMonthlyMax} a month, in the Kiosk.`, 'buy credits kiosk'],
    ['What are Free Swaps?', 'Requests with no Swap Fee. Limited members start each membership year with them, and they’re used automatically before PBS Money.', 'free swap'],
    ['Can I give credits to a good cause?', 'Yes. Giving lists the causes, and you can give Book Credits or PBS Money, in memory or honor of someone if you like.', 'give donate charity school military memory'],
    ['How do memberships renew?', 'You renew in the Kiosk; nothing renews by itself. We email you 30 days and 7 days before your year ends. A renewal starts the day after your current year ends, so you never lose days by renewing early.', 'renew renewal expire reminder'],
    ['Can I move from Limited to Standard?', `Yes, for ${dollars(PRICES.limitedToStandardUpgrade)} in the Kiosk, for the rest of your membership year.`, 'upgrade limited standard'],
    ['Is there a fee in the Kiosk?', `A flat ${cents(PRICES.kioskFee)} on each purchase, including the PBS Market. You see it before you pay.`, 'kiosk fee transaction'],
    ['Can I give a gift membership or credits?', 'Yes, Gift Certificates: Book Credits, a year of Limited or Standard, or PBS Money. Your friend gets an email with a code to add it to their Member Card.', 'gift certificate present friend'],
    ['What are Box-O-Books and the Book Journal?', `Two extras at ${dollars(PRICES.boxOBooksYear)} a year each. Box-O-Books is box-for-box trading with other members, with no credits involved: you list a box, someone offers theirs, each of you mails your own, and you both leave feedback. The Book Journal is a private log of what you’ve read.`, 'box o books box trade book journal reading log'],
    ['What is the PBS Market?', 'New and overstock books the club sells, paid with PBS Money. We email you a tracking number when your order ships.', 'market buy new books shop'],
  ]],
  ['Giving', [
    ['What is Books for Kids?', 'Members pledge children’s books they have at home, and the team matches each pledge with a school or reading program. You mail the box yourself, mark it mailed, and we let you know when it arrives. School addresses are never shown publicly.', 'books for kids children donate school pledge'],
    ['How many children’s books can I pledge?', 'From 1 to 200 books in a pledge, with up to 3 pledges open at a time.', 'pledge how many kids'],
    ['Can I suggest a school?', 'Yes, on the Books for Kids page. The team checks each school before any books go there.', 'nominate school suggest kids'],
  ]],
  ['Community', [
    ['Who can post in the forums?', 'Standard and Limited members can post and send personal messages. A la Carte members can read the forums and message their swap partners. Courtesy is expected, and advertising of any kind isn’t allowed.', 'forums post community messages'],
    ['What is the Honor Roll?', 'The members who mailed the most books this year. You choose whether to be listed on My Account, and it shows your nickname only.', 'honor roll top'],
    ['Can I write a review?', 'Yes, on any book’s page: a rating for the book and a few words, no spoilers please. Reviews help other members find their next favorite. (We rate books, never members.)', 'review rating stars'],
    ['What are Book Clubs and Gatherings?', 'Book Clubs are forums for members who share an interest. Gatherings are meetups members plan in public places like libraries and cafés; only signed-in members see them, and street addresses aren’t posted.', 'book clubs gatherings meet up local'],
    ['What is the Live Swap Map?', `A map of books traveling between states. It shows states only, never towns or people, and runs at least ${LIFE.swapMapDelayHours} hours behind. You can leave your swaps off it on My Account.`, 'swap map live map privacy states'],
    ['Can I share photos?', 'Yes: in forum posts, the Photo Album and Happy Swaps (“it arrived!” and “dropping it off” pictures). Each photo is checked by the team before it shows, and the location data in it is removed. Please only share photos where everyone shown has agreed.', 'photos pictures album happy swaps upload'],
    ['Can I send a private message?', 'Yes, from a member’s page or from a swap on your Member Card. If a message makes you uncomfortable, use Report and the team will look at it.', 'message private personal report'],
    ['How can I volunteer?', 'The club has Tour Guides (who help new members), Book Data volunteers (who fix titles, authors and editions) and Game Moderators (who look after the Games forum). If you’d like to help, ask the team below.', 'volunteer tour guide book data moderator help'],
  ]],
  ['Privacy and safety', [
    ['Who can see my address?', 'Only a member who has agreed to mail you a book, or whose book you’ve agreed to mail, once the swap is under way. It is never shown on your member page.', 'address privacy who sees'],
    ['Who can see my real name?', 'Other members see your nickname. Your full name goes on the mailing label for the member mailing you a book.', 'real name privacy nickname'],
    ['Does the club sell my information?', 'No. The Privacy Policy explains what we keep and why. Payments are handled by our card processor; we never see or keep your full card number.', 'privacy sell data card policy'],
    ['Can I have more than one account?', 'No, one account per person. If you were a member before, ask the team to reopen your old account rather than joining again; you keep your history and your place in line.', 'one account duplicate second account'],
  ]],
];
