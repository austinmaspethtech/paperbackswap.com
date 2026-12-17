// "Choose your problem": the swap troubleshooter on the Help page (launch list C25).
// Answers follow docs/questions.md 5–7 (the old Help Center and FAQ 257). Links are site paths.
import { DEADLINES as D } from '../lib/rules.js';

export const PROBLEMS = [
  {
    id: 'never-arrived',
    label: 'A book I requested never arrived',
    steps: [
      `Media Mail can take two weeks or more, so give it time. If the sender added a tracking number, it’s on your Member Card.`,
      `You can send the sender a message from your Member Card to ask when they mailed it.`,
      `If it still hasn’t come ${D.lostAfterDaysContiguous} days after it was marked mailed, counting that day as day one (${D.lostAfterDaysOutside} days if either of you is outside the lower 48 states), the club marks it lost and your Book Credit comes back to you on its own.`,
      `If it turns up after that, open My History and choose “It arrived after all”, so the sender earns their credit.`,
    ],
    links: [['See my Member Card', '/member-card/'], ['Open My History', '/history/']],
  },
  {
    id: 'canceled-after-mailing',
    label: 'The request was canceled after I mailed the book',
    steps: [
      `This happens when a request runs out of time before it’s marked mailed, or the requester cancels while the book is already in the mail.`,
      `Nothing is lost: when the book arrives, the requester can open My History and choose “It arrived after all”. Their credit then goes to you, just as if the swap had finished normally.`,
      `It helps to send them a message saying the book is on its way. If they got the book from someone else too, they don’t have to mark yours received.`,
    ],
    links: [['Send a message', '/messages/']],
  },
  {
    id: 'two-copies',
    label: 'I got two copies of the same book',
    steps: [
      `Mark the one from your open request received on your Member Card, as usual.`,
      `The other copy came from a request that was canceled. You don’t have to mark it received. If you’d like its sender to have a credit for their trouble, open My History and choose “It arrived after all” on that swap. It uses one of your Book Credits.`,
      `Either way, you can post the extra copy to your Bookshelf so it goes on to the next reader.`,
    ],
    links: [['Open My History', '/history/'], ['Post it to my Bookshelf', '/bookshelf/']],
  },
  {
    id: 'cant-mark-mailed',
    label: 'I can’t mark a book mailed',
    steps: [
      `The Mailed button is on your Member Card under “Books to mail”, beside the book.`,
      `If it’s gone, the request ran out of time: you have ${D.respondDays} days to say yes, then ${D.mailByDaysAfterAccept} days to mail it, and ${D.markMailedGraceDays} more days to mark it mailed. After that the request closes and the requester gets their credit back.`,
      `If you mailed it anyway, don’t worry. When it arrives, the requester can mark it received from My History and you’ll earn your credit. A quick message to them helps.`,
    ],
    links: [['See my Member Card', '/member-card/'], ['Send a message', '/messages/']],
  },
  {
    id: 'cant-mark-received',
    label: 'I can’t mark a book received',
    steps: [
      `Open requests are on your Member Card under “On the way to you”. The button shows once the sender has marked it mailed.`,
      `If the sender hasn’t marked it mailed yet, send them a message. They may have mailed it and forgotten to click.`,
      `If the swap was canceled or marked lost before the book came, open My History and choose “It arrived after all”.`,
      `If the book arrived damaged or in poor condition, use “It arrived with a problem” and the team will write back. If it’s a different book from the one you asked for, don’t mark it received: send the sender a message first.`,
    ],
    links: [['See my Member Card', '/member-card/'], ['Open My History', '/history/']],
  },
];
