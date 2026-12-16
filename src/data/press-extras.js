// Press & Media page extras (Dec 16, 2026, from the old site's Press & Media and video pages).

// The four covers the old Press & Media page showed. Scans of magazine covers: the magazines own
// them. Kept because the old page already showed them; permission check listed in docs/features/press.md.
export const COVERS = [
  { id: 311, img: '/press/people-2009-02-23.jpg', w: 255, h: 335, outlet: 'People', when: 'February 23, 2009' },
  { id: 310, img: '/press/real-simple-2009-03.jpg', w: 255, h: 326, outlet: 'Real Simple', when: 'March 2009' },
  { id: 309, img: '/press/o-magazine-2009-03.jpg', w: 331, h: 400, outlet: 'O, The Oprah Magazine', when: 'March 2009' },
  { id: 365, img: '/press/better-homes-2009-06.jpg', w: 255, h: 346, outlet: 'Better Homes and Gardens', when: 'June 2009' },
];

// "Featured in": national outlets that really covered the club. Each one points at an entry in
// press.json (or a TV clip below) so nothing here is a guess. Plain text, no trademark logos.
export const FEATURED_IN = [
  { name: 'USA Today', ids: [32, 540] },
  { name: 'CNN', ids: [179, 227, 446, 573] },
  { name: 'Fox News', ids: [201] },
  { name: 'The New York Times', ids: [73] },
  { name: 'The Wall Street Journal', ids: [248] },
  { name: 'The Washington Post', ids: [284] },
  { name: 'NBC Today', ids: [203, 347, 451] },
  { name: 'Good Morning America', ids: [323] },
  { name: 'People', ids: [311] },
  { name: 'O, The Oprah Magazine', ids: [309] },
  { name: 'Real Simple', ids: [105, 310, 417] },
  { name: 'Better Homes and Gardens', ids: [365] },
  { name: 'Los Angeles Times', ids: [87, 279, 286] },
  { name: "Reader's Digest", ids: [258] },
];

// TV clips the old site hosted itself (paperbackswap.com/videos/). Station names are the old
// page's labels; dates come from the file names where they had one. They stay on the old server
// for now: copy them to our own storage (R2) before cutover, with the stations' permission.
const OLD = 'https://www.paperbackswap.com/pub/press_media/videos/';
export const TV_CLIPS = [
  { station: 'NBC Today', date: '2007-10-23', file: 'nbc_today_416x240_10_23_2007.mp4' },
  { station: 'CNN', date: '2007-09-27', file: 'cnn_416x240_09_27_2007.mp4' },
  { station: 'WSB-TV Atlanta', date: '2008-01-02', file: 'wsbtv_atlanta_426x240_01_02_2008.mp4' },
  { station: 'WHDH Boston', date: '2005-06-22', file: 'nbc7_whdh_boston_320x240_06_22_2005.mp4' },
  { station: 'CBS Atlanta', date: '2009-12-07', file: 'cbs_atlanta_12_7_09_430x240.mp4' },
  { station: 'ABC 6 Philadelphia', date: '2008-11-03', file: 'abc6_philadelphia_600x338_11_03_2008.mp4' },
  { station: 'CBS 13 Sacramento', date: '2007-11-08', file: 'cbs13_sacramento_320x240_11_08_2007.mp4' },
  { station: 'ABC 15 Phoenix', date: '2006-08-28', file: 'abc15_knxv_pheonix_320x240_08_28_2006.mp4' },
  { station: 'Fox 6 Milwaukee', date: '', file: 'fox6_milwaukee_money_saver.mp4' },
  { station: 'ABC 3 West Virginia', date: '', file: 'abc3_west_virginia_saving_you_money.mp4' },
  { station: 'ABC 15 Phoenix, Smart Shopper', date: '', file: 'abc15_phoenix_smart_shopper.mp4' },
].map((c) => ({ ...c, url: OLD + c.file }));
