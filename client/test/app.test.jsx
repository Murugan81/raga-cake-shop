import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { mockApi } from './fixtures.js';

function renderApp(path = '/', api = mockApi()) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(api);
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}
const nav = () => within(screen.getByRole('navigation', { name: 'Page navigation' }));
const tabs = () => within(screen.getByRole('navigation', { name: 'Main' }));

describe('home', () => {
  test('welcome screen: animated name, spinning cake, hours; WhatsApp and Call at the end', async () => {
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: 'Test Cake Studio' })).toBeTruthy();
    expect(screen.getByTestId('spinning-cake')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).children).toHaveLength(1); // no welcome_lines -> the name, one line
    expect(screen.getAllByText(/Open all days · 9:30 AM – 10:00 PM/).length).toBeGreaterThan(0);
    const contact = screen.getByRole('heading', { name: 'Any doubt? Talk to us' }).parentElement;
    expect(within(contact).getByRole('link', { name: /^WhatsApp$/ }).getAttribute('href')).toBe('https://wa.me/919000000000?text=Hello!%20');
    expect(within(contact).getByRole('link', { name: /^Call$/ }).getAttribute('href')).toBe('tel:+919000000000');
    // no floating chat buttons on the welcome screen; they are on the other pages
    expect(screen.queryByRole('link', { name: /Any doubt\? Chat with us/ })).toBeNull();
    await userEvent.click(tabs().getByRole('link', { name: 'Menu' }));
    expect(await screen.findByRole('link', { name: /Any doubt\? Chat with us/ })).toBeTruthy();
  });

  test('cake boxes: types, customize, new arrivals, today ready (centred last box)', async () => {
    renderApp();
    const box = async (name) => (await screen.findByRole('link', { name }));
    expect((await box(/Regular Cakes/)).getAttribute('href')).toBe('/menu?type=REGULAR');
    expect((await box(/New arrivals.*1 new cake/)).getAttribute('href')).toBe('/menu?type=new');
    const ready = await box(/Today ready cakes.*4 cakes ready now/);
    expect(ready.getAttribute('href')).toBe('/menu?type=ready');
    expect(ready.className).toMatch(/col-span-2/); // 5 boxes -> last one in the centre
    expect(ready.className).toMatch(/tile/);
  });

  test('menu: New arrivals and Ready today sections', async () => {
    renderApp('/menu?type=new');
    expect(await screen.findByRole('tab', { name: 'New arrivals', selected: true })).toBeTruthy();
    const panel = () => screen.getByRole('tabpanel');
    expect(within(panel()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Pineapple']);
    expect(within(panel()).getByText('NEW')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: 'Ready today' }));
    expect(within(panel()).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Black Forest', 'Vanilla', 'Pineapple', 'Red Velvet']);
    expect(within(panel()).getByText(/Ready in the shop now/)).toBeTruthy();
  });

  test('welcome_lines from the config: one animated line each', async () => {
    const { shop } = await import('./fixtures.js');
    renderApp('/', mockApi({ '/api/shop': { ...shop, welcome_lines: ['TOP', 'BAKE HOUSE'] } }));
    const h1 = await screen.findByRole('heading', { level: 1, name: 'TOP BAKE HOUSE' });
    expect([...h1.children].map((line) => line.textContent)).toEqual(['TOP', 'BAKEHOUSE']); // words are separate blocks
    expect(h1.querySelectorAll('.shop-title-letter')).toHaveLength(12);
  });

  test('shows an error with "Try again" when offline, and recovers', async () => {
    let fail = true;
    const ok = mockApi();
    renderApp('/', async (url) => (fail ? Promise.reject(new TypeError('offline')) : ok(url)));
    expect(await screen.findByText(/Could not load the shop/)).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Test Cake Studio' })).toBeTruthy();
  });
});

describe('navigation bar: back, forward, home, top/bottom, refresh', () => {
  test('back and forward follow the page history; home goes to the welcome screen', async () => {
    const user = userEvent.setup();
    renderApp();
    await screen.findByRole('heading', { name: 'Test Cake Studio' });
    const back = () => nav().getByRole('button', { name: 'Back' });
    const fwd = () => nav().getByRole('button', { name: 'Forward' });
    const home = () => nav().getByRole('button', { name: 'Home' });
    expect(back().disabled).toBe(true);
    expect(fwd().disabled).toBe(true);
    expect(home().disabled).toBe(true);

    await user.click(tabs().getByRole('link', { name: 'Menu' }));
    await screen.findByRole('heading', { name: 'Menu' });
    expect(back().disabled).toBe(false);
    expect(fwd().disabled).toBe(true);

    await user.click(back());
    await screen.findByRole('heading', { name: 'Test Cake Studio' });
    await waitFor(() => expect(fwd().disabled).toBe(false));

    await user.click(fwd());
    await screen.findByRole('heading', { name: 'Menu' });
    await waitFor(() => expect(fwd().disabled).toBe(true));

    await user.click(home());
    await screen.findByRole('heading', { name: 'Test Cake Studio' });
    expect(window.location.pathname).toBe('/');
  });

  test('scroll to top / bottom', async () => {
    renderApp();
    await screen.findByRole('heading', { name: 'Test Cake Studio' });
    await userEvent.click(nav().getByRole('button', { name: 'Scroll to top' }));
    expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' });
    await userEvent.click(nav().getByRole('button', { name: 'Scroll to bottom' }));
    expect(window.scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'smooth' }));
  });

  test('refresh reloads the page', async () => {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload, pathname: '/' });
    renderApp();
    await screen.findByRole('heading', { name: 'Test Cake Studio' });
    await userEvent.click(nav().getByRole('button', { name: 'Refresh' }));
    expect(reload).toHaveBeenCalled();
  });
});

describe('menu', () => {
  beforeEach(() => renderApp('/menu'));

  test('cards with prices per weight and availability badges', async () => {
    const card = await screen.findByRole('button', { name: /Black Forest/ });
    expect(within(card).getByText('½ kg')).toBeTruthy();
    expect(within(card).getByText('₹1,800')).toBeTruthy();
    expect(within(card).getByText('In shop · ~30 min')).toBeTruthy();
    expect(within(card).getByText('Needs 8 hours')).toBeTruthy();
    expect(within(screen.getByRole('button', { name: /Vanilla/ })).getByText('Eggless')).toBeTruthy();
  });

  test('tabs switch cake type (also with arrow keys) and show limited stock', async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Signature Cakes' }));
    expect(screen.getByText('Only 2 in shop · ~30 min')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Black Forest/ })).toBeNull();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Customize Cake' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(/₹800 per kg/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Design my cake' }).getAttribute('href')).toBe('/order?type=CUSTOM');
  });

  test('arrow keys move between cakes; Enter opens; Esc closes and returns focus', async () => {
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /Black Forest/ });
    await user.keyboard('{ArrowRight}'); // nothing focused: starts at the first card
    expect(document.activeElement.textContent).toMatch(/Black Forest/);
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement.textContent).toMatch(/Vanilla/);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement.textContent).toMatch(/Pineapple/);
    await user.keyboard('{End}{ArrowLeft}');
    expect(document.activeElement.textContent).toMatch(/Vanilla/);

    await user.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Vanilla' });
    expect(within(dialog).getByText('Vanilla included')).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: 'Book this cake' }).getAttribute('href')).toBe('/order?cake=2');
    await user.keyboard('{ArrowRight}'); // arrows don't move the cards behind an open sheet
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement.textContent).toMatch(/Vanilla/);
  });

  test('tap opens the detail sheet; ✕ closes it', async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Black Forest/ }));
    const dialog = screen.getByRole('dialog', { name: 'Black Forest' });
    expect(within(dialog).getAllByText('₹900').length).toBe(1);
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('FAQ and contact use the shop settings', () => {
  test('faq answers', async () => {
    renderApp('/faq');
    expect(await screen.findByText(/free of charge within 3 hours of booking/)).toBeTruthy();
    expect(screen.getByText(/Above 3 km: ₹250/)).toBeTruthy();
    expect(screen.getByText(/Regular Cakes: ½ kg, 1 kg, 2 kg\./)).toBeTruthy();
    expect(screen.getByText(/Yes: Vanilla\./)).toBeTruthy();
  });

  test('contact page', async () => {
    renderApp('/contact');
    expect(await screen.findByText('Owner: Test Owner')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Address/ }).getAttribute('href')).toContain('google.com/maps/search');
  });
});

describe('welcome video on the first page', () => {
  test('plays silently; one tap for sound; hidden when there is no video', async () => {
    const { shop } = await import('./fixtures.js');
    window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    renderApp('/', mockApi({ '/api/shop': { ...shop, video: { src: '/media/uploads/w.mp4', title: 'Welcome from our shop' } } }));
    const box = (await screen.findByRole('heading', { name: 'Welcome from our shop' })).parentElement;
    const video = box.querySelector('video');
    expect(video.getAttribute('src')).toBe('/media/uploads/w.mp4');
    expect(video.muted).toBe(true);
    await userEvent.click(within(box).getByRole('button', { name: /Tap to hear the welcome/ }));
    expect(video.muted).toBe(false);
    expect(window.HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(within(box).queryByRole('button', { name: /Tap to hear/ })).toBeNull();
  });

  test('no video -> nothing shown', async () => {
    renderApp('/');
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('video')).toBeNull();
  });
});

describe('fresh shop data', () => {
  test('coming back to the app after a while loads the shop details again', async () => {
    const api = vi.fn(mockApi());
    renderApp('/', api);
    await screen.findByRole('heading', { level: 1 });
    const shopCalls = () => api.mock.calls.filter(([u]) => String(u).startsWith('/api/shop')).length;
    expect(shopCalls()).toBe(1);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 60_000);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(shopCalls()).toBe(2));
    vi.restoreAllMocks();
  });
});

describe('first-visit intro: welcome video, then slides, then home', () => {
  const VIDEO = { src: '/media/uploads/w.mp4', title: 'Welcome from our shop' };
  const openFresh = async (extra = {}) => {
    localStorage.removeItem('intro-seen-v1');
    const { shop } = await import('./fixtures.js');
    window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
    renderApp('/', mockApi({ '/api/shop': { ...shop, ...extra } }));
    return screen.findByRole('dialog', { name: 'Welcome to Test Cake Studio' });
  };

  test('video page -> Next -> 4 slides (swipe / Next / dots) -> Start ordering -> home; not shown again', async () => {
    const user = userEvent.setup();
    const dialog = within(await openFresh({ video: VIDEO }));
    const video = dialog.getByLabelText('Welcome from our shop');
    expect(video.tagName).toBe('VIDEO');
    expect(video.muted).toBe(true);
    await user.click(dialog.getByRole('button', { name: /Tap for sound/ }));
    expect(video.muted).toBe(false);
    await user.click(dialog.getByRole('button', { name: 'Next ›' }));

    expect(dialog.getByRole('heading', { name: 'Welcome to Test Cake Studio' })).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Slide 1: Welcome to Test Cake Studio' }).getAttribute('aria-current')).toBe('true');
    await user.click(dialog.getByRole('button', { name: 'Next ›' }));
    expect(dialog.getByRole('button', { name: 'Slide 2: Our cakes' }).getAttribute('aria-current')).toBe('true');
    expect(dialog.getByText(/Regular Cakes, Signature Cakes, Customize Cake\. 5 cakes/)).toBeTruthy();
    await user.keyboard('{ArrowRight}');
    expect(dialog.getByRole('button', { name: 'Slide 3: Order in 3 easy steps' }).getAttribute('aria-current')).toBe('true');
    await user.click(dialog.getByRole('button', { name: 'Slide 4: Ready when you are' }));
    expect(dialog.getByText(/ready in about 30 min/)).toBeTruthy();
    await user.click(dialog.getByRole('button', { name: 'Start ordering 🎂' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('intro-seen-v1')).toBe('1');
    // the footer can show it again
    await user.click(screen.getByRole('button', { name: 'Watch the welcome again' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  test('no video uploaded -> starts with the slides; Skip goes straight to the app', async () => {
    const user = userEvent.setup();
    const dialog = within(await openFresh());
    expect(document.querySelector('[role="dialog"] video')).toBeNull();
    expect(dialog.getByRole('heading', { name: 'Welcome to Test Cake Studio' })).toBeTruthy();
    await user.click(dialog.getByRole('button', { name: 'Skip' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem('intro-seen-v1')).toBe('1');
  });

  test('only on the welcome screen: a shared receipt or menu link opens directly', async () => {
    localStorage.removeItem('intro-seen-v1');
    renderApp('/menu');
    await screen.findByRole('tablist');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('contact page: share the shop', () => {
  test('QR code of the website, download, and a WhatsApp share link', async () => {
    renderApp('/contact');
    const card = within((await screen.findByRole('heading', { name: 'Share our shop' })).parentElement);
    const img = await card.findByAltText(`QR code for ${window.location.origin}`);
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(card.getByRole('link', { name: 'Download QR' }).getAttribute('download')).toBe('shop-qr.png');
    expect(card.getByRole('link', { name: /Send link on WhatsApp/ }).getAttribute('href'))
      .toBe(`https://wa.me/?text=${encodeURIComponent(`Order cakes from Test Cake Studio: ${window.location.origin}`)}`);
  });
});
