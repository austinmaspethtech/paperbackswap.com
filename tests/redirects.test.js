import { describe, it, expect } from 'vitest';
import { legacyRedirect } from '../src/server/redirects.js';

const go = (p) => legacyRedirect('https://www.paperbackswap.com' + p);

describe('old paperbackswap.com links', () => {
  it('sends known pages home and help pages to Help', () => {
    expect(go('/home.php')).toEqual({ to: '/', status: 301 });
    expect(go('/landing')).toEqual({ to: '/', status: 301 });
    expect(go('/misc/whats_new.php')).toEqual({ to: '/', status: 301 });
    expect(go('/help/help_item.php?id=257')).toEqual({ to: '/help/', status: 301 });
  });
  it('sends old book pages to the same book by ISBN', () => {
    expect(go('/To-Kill-a-Mockingbird-Harper-Lee/book/0060935464/')).toEqual({ to: '/book/?isbn=0060935464', status: 301 });
    expect(go('/Hobbit/book/9780547928227')).toEqual({ to: '/book/?isbn=9780547928227', status: 301 });
  });
  it('keeps the words of an old search', () => {
    expect(go('/book/browser.php?keywords=harper+lee')).toEqual({ to: '/find/?q=harper%20lee', status: 302 });
  });
  it('makes a best guess for other old pages, and leaves new pages alone', () => {
    expect(go('/members/my_wish_list.php')).toEqual({ to: '/wish-list/', status: 302 });
    expect(go('/forums/topic.php?t=1')).toEqual({ to: '/community/', status: 302 });
    expect(go('/something/odd.php')).toEqual({ to: '/', status: 302 });
    expect(go('/find/')).toBeNull();
    expect(go('/book/pride-and-prejudice/')).toBeNull();
    expect(go('/help/')).toBeNull();
    expect(go('/assets/Base.css')).toBeNull();
  });
  it('sends old Press & Media, testimonial and video pages to the new Press & Media page', () => {
    expect(go('/press_media/press_media_detail.php?id=617')).toEqual({ to: '/press/#p-617', status: 301 });
    expect(go('/press_media/index.php')).toEqual({ to: '/press/', status: 301 });
    expect(go('/press_media/press_media_detail.php?id=x')).toEqual({ to: '/press/', status: 301 });
    expect(go('/testimonials/index.php')).toEqual({ to: '/press/#members', status: 301 });
    expect(go('/videos/index.php')).toEqual({ to: '/press/#tv', status: 301 });
    expect(go('/videos/')).toBeNull();
    expect(go('/press/')).toBeNull();
  });
});
