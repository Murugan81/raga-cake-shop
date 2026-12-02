import { describe, expect, test, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { menu, shop } from './fixtures.js';

const AVAIL = {
  earliest: { readiness: 'IN_SHOP', date: '2026-12-02', time: '10:00' },
  last_date: '2027-01-01',
  days: [{ date: '2026-12-02', slots: ['10:00', '10:30', '18:00'] }, { date: '2026-12-03', slots: ['09:30', '18:00'] }],
};

/** Mock server. `onOrder(body, isForm)` decides the POST /api/orders answer. */
function server({ onOrder } = {}) {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const u = new URL(String(url), 'http://x');
    calls.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), method: opts.method ?? 'GET', body: opts.body });
    if (u.pathname === '/api/shop') return json(shop);
    if (u.pathname === '/api/menu') return json(menu);
    if (u.pathname === '/api/availability') return json(AVAIL);
    if (u.pathname === '/api/orders') {
      const isForm = opts.body instanceof FormData;
      const body = isForm ? JSON.parse(opts.body.get('order')) : JSON.parse(opts.body);
      const [res, status] = onOrder ? onOrder(body, isForm, opts.body) : [{}, 201];
      return json({ serial: 'TCS-261202-001', receipt_url: '/receipt/TCS-261202-001?k=secret', cake_type: body.cake_type, whatsapp_url: 'https://wa.me/919000000000?text=hi', advance_percent: 50,
        customer_name: body.customer_name, cake_name: 'Black Forest', weight_kg: body.weight_kg, delivery_date: body.delivery_date,
        delivery_time: body.delivery_time, fulfilment: body.fulfilment, address: body.address, est_total: 900, est_advance: 450, ...res }, status);
    }
    return json({ error: 'Not found' }, 404);
  });
  return calls;
}

function open(path) {
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}
const next = (user) => user.click(screen.getByRole('button', { name: 'Next' }));
const stepIs = async (title) => expect(await screen.findByText(new RegExp(`^Step \\d of \\d: ${title}$`))).toBeTruthy();

async function fillDetails(user, { delivery } = {}) {
  await stepIs('Details');
  expect(await screen.findByText(/Earliest:/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /^Delivery date/ }));   // date box -> calendar
  await user.click(screen.getByRole('button', { name: 'Wed, 2 Dec 2026' }));  // -> clock opens by itself
  await user.click(screen.getByRole('button', { name: 'PM' }));
  await user.click(screen.getByRole('button', { name: '6 PM' }));             // only 6:00 PM that hour -> chosen
  expect(screen.getByRole('button', { name: 'Delivery time: 6:00 PM' })).toBeTruthy();
  await user.type(screen.getByLabelText('Your name'), 'Priya');
  await user.type(screen.getByLabelText('Mobile number'), '98765 43210');
  if (delivery) {
    await user.click(screen.getByRole('button', { name: /Home delivery/ }));
    await user.type(screen.getByLabelText('Delivery address'), '12 Anna Nagar');
    await user.click(screen.getByRole('button', { name: new RegExp(delivery === 'FAR' ? 'Above 3 km' : 'Up to 3 km') }));
  }
}

describe('booking flow', () => {
  test('from the menu card: occasion -> size (cake already chosen) -> details -> review -> thank you', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/order?cake=1');
    await stepIs('Occasion');
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy(); // Next stays, but one tap is enough
    await user.click(screen.getByRole('button', { name: 'Birthday' }));

    await stepIs('Size'); // moved on by itself; type + cake were pre-filled from the menu
    await user.click(screen.getByRole('button', { name: /1 kg/ }));

    await fillDetails(user);
    expect(calls.find((c) => c.path === '/api/availability').query).toEqual({ type: 'REGULAR', cake_id: '1', weight: '1' });
    await next(user);

    await stepIs('Review');
    expect(screen.getByText('Black Forest (Regular Cakes)')).toBeTruthy();
    expect(screen.getByText('Wed, 2 Dec 2026, 6:00 PM')).toBeTruthy();
    expect(within(screen.getByText('Estimated total').parentElement).getByText('₹900')).toBeTruthy();
    expect(screen.getByText('₹450')).toBeTruthy();
    expect(screen.getByText(/free within 3 hours of booking/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByRole('heading', { name: 'Thank you!' })).toBeTruthy();
    expect(screen.getByTestId('serial').textContent).toBe('TCS-261202-001');
    expect(screen.getByRole('link', { name: /Send to WhatsApp/ }).getAttribute('href')).toBe('https://wa.me/919000000000?text=hi');
    expect(screen.getByRole('button', { name: 'Save as image' })).toBeTruthy();
    const sent = JSON.parse(calls.find((c) => c.path === '/api/orders').body);
    expect(sent).toMatchObject({ occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: 1, weight_kg: 1, customer_name: 'Priya',
      mobile: '98765 43210', delivery_date: '2026-12-02', delivery_time: '18:00', fulfilment: 'PICKUP' });
    expect(sent.custom).toBeUndefined();
    expect(sent.address).toBeUndefined();
    expect(sessionStorage.getItem('order-draft')).toBeNull(); // draft cleared
  });

  test('details are validated; delivery charge follows the distance and cake price', async () => {
    server();
    const user = userEvent.setup();
    open('/order');
    await user.click(await screen.findByRole('button', { name: 'Birthday' }));
    await stepIs('Cake type');
    await user.click(screen.getByRole('button', { name: /Regular Cakes/ }));
    await stepIs('Cake');
    await user.keyboard('{ArrowRight}{ArrowRight}{Enter}'); // keyboard picks the 2nd cake (Vanilla) and moves on
    await stepIs('Size');
    expect(screen.getByText('Vanilla')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /½ kg/ }));
    await stepIs('Details');
    await next(user);
    for (const msg of ['Enter your name', 'Enter a valid 10-digit mobile number', 'Choose a date', 'Choose a time']) expect(screen.getByText(msg)).toBeTruthy();
    await fillDetails(user, { delivery: 'NEAR' });
    await next(user);
    await stepIs('Review');
    expect(screen.getByText('₹150')).toBeTruthy(); // ₹400 cake, up to 3 km -> ₹150
    expect(within(screen.getByText('Estimated total').parentElement).getByText('₹550')).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Change home delivery' }));
    await stepIs('Details');
    await user.click(screen.getByRole('button', { name: /Above 3 km/ }));
    await next(user);
    expect(within(screen.getByText('Estimated total').parentElement).getByText('₹650')).toBeTruthy();
  });

  test('custom cake: live price, flavours, design, photos -> sent as multipart', async () => {
    const calls = server();
    const user = userEvent.setup({ applyAccept: false }); // let a PDF through the picker to test our own check
    open('/order?type=CUSTOM');
    await user.click(await screen.findByRole('button', { name: 'Birthday' }));
    await stepIs('Size');
    expect(screen.getByTestId('custom-price').textContent).toBe('₹800');
    await user.click(screen.getByRole('button', { name: 'Less weight' })); // can't go below 1 kg
    expect(screen.getByTestId('custom-price').textContent).toBe('₹800');
    await user.click(screen.getByRole('button', { name: 'More weight' }));
    expect(screen.getByTestId('custom-price').textContent).toBe('₹1,200');
    await next(user);
    expect(screen.getByText('Choose at least one flavour')).toBeTruthy();
    expect(screen.getByText('Describe the design you want')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Black Forest' }));
    await user.click(screen.getByRole('button', { name: 'Red Velvet' }));
    await user.type(screen.getByLabelText(/Design you want/), 'Unicorn, pink and gold');
    await user.click(screen.getByRole('button', { name: '2' }));
    await user.click(screen.getByLabelText('Eggless'));

    const input = screen.getByLabelText('Add reference photos');
    await user.upload(input, new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
    expect(screen.getByText('Photos must be JPG, PNG or WebP images')).toBeTruthy();
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:x');
    globalThis.URL.revokeObjectURL = vi.fn();
    await user.upload(input, new File(['img'], 'ref.png', { type: 'image/png' }));
    expect(screen.getByAltText('Reference photo 1')).toBeTruthy();
    await next(user);

    await fillDetails(user);
    expect(calls.findLast((c) => c.path === '/api/availability').query).toEqual({ type: 'CUSTOM', weight: '1.5' });
    await next(user);
    await stepIs('Review');
    expect(screen.getByText('Flavours: Black Forest + Red Velvet')).toBeTruthy();
    expect(screen.getByText(/final price of a custom cake is confirmed by the shop/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));
    await screen.findByRole('heading', { name: 'Thank you!' });

    const post = calls.find((c) => c.path === '/api/orders');
    expect(post.body).toBeInstanceOf(FormData);
    expect(post.body.getAll('photos').map((f) => f.name)).toEqual(['ref.png']);
    expect(JSON.parse(post.body.get('order'))).toMatchObject({ cake_type: 'CUSTOM', weight_kg: 1.5,
      custom: { flavour_ids: [1, 8], design: 'Unicorn, pink and gold', tiers: 2, eggless: true } });
  });

  test('a server error on a field sends the customer back to that step with the message', async () => {
    server({ onOrder: () => [{ error: 'Earliest available time for this cake is 2026-12-02 18:30', fields: { delivery_time: 'Earliest available time for this cake is 2026-12-02 18:30' } }, 400] });
    const user = userEvent.setup();
    open('/order?cake=1');
    await user.click(await screen.findByRole('button', { name: 'Birthday' }));
    await user.click(await screen.findByRole('button', { name: /½ kg/ }));
    await fillDetails(user);
    await next(user);
    await user.click(await screen.findByRole('button', { name: 'Confirm booking' }));
    await stepIs('Details');
    expect(await screen.findByText('Earliest available time for this cake is 2026-12-02 18:30')).toBeTruthy();
    expect(screen.getByText('Please check the highlighted fields.')).toBeTruthy();
  });

  test('cannot jump ahead to an unfinished step; the draft survives a refresh', async () => {
    server();
    const user = userEvent.setup();
    open('/order?step=review');
    await stepIs('Occasion');
    expect(window.location.search).toBe('?step=occasion');
    await user.click(screen.getByRole('button', { name: 'Birthday' }));
    expect(JSON.parse(sessionStorage.getItem('order-draft')).occasion).toBe('BIRTHDAY');
  });

  test('"Other celebration" waits for its text, then Next; going back and tapping the same option moves on again', async () => {
    server();
    const user = userEvent.setup();
    open('/order');
    await user.click(await screen.findByRole('button', { name: 'Other Celebration' }));
    expect(await screen.findByLabelText('Which celebration?')).toBeTruthy();
    await stepIs('Occasion'); // stays here
    await next(user);
    expect(screen.getByText('Tell us the occasion')).toBeTruthy();
    await user.type(screen.getByLabelText('Which celebration?'), 'Anniversary');
    await next(user);
    await stepIs('Cake type');
    await user.click(screen.getAllByRole('button', { name: 'Back' }).at(-1)); // the step's Back (not the nav bar's)
    await stepIs('Occasion');
    await user.click(screen.getByRole('button', { name: 'Birthday' }));
    await stepIs('Cake type');
  });

  test('date and time boxes: calendar only offers open days, clock only open hours, both can be typed', async () => {
    server();
    const user = userEvent.setup();
    open('/order?cake=1');
    await user.click(await screen.findByRole('button', { name: 'Birthday' }));
    await user.click(await screen.findByRole('button', { name: /1 kg/ }));
    await stepIs('Details');
    expect(screen.getByRole('button', { name: 'Delivery time: not chosen' }).disabled).toBe(true); // date first
    await user.click(await screen.findByRole('button', { name: 'Delivery date: not chosen' }));
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thu, 3 Dec 2026' }).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Fri, 4 Dec 2026' }).disabled).toBe(true);   // no free slots
    expect(screen.getByRole('button', { name: 'Previous month' }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Next month' }).disabled).toBe(true);        // all open days are in December

    const typedDate = screen.getByLabelText('Or type a date');
    await user.type(typedDate, '2026-12-04');
    expect(screen.getByText(/Not available\. Choose a day from/)).toBeTruthy();
    await user.clear(typedDate);
    await user.type(typedDate, '2026-12-02');
    expect(screen.getByRole('button', { name: 'Delivery date: Wed, 2 Dec 2026' })).toBeTruthy();

    // clock: 10 AM has two times -> choose the minutes
    expect(screen.getByRole('button', { name: '9 AM' }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: '10 AM' }));
    await user.click(screen.getByRole('button', { name: '10:30 AM' }));
    expect(screen.getByRole('button', { name: 'Delivery time: 10:30 AM' })).toBeTruthy();
    // typing a time
    await user.click(screen.getByRole('button', { name: 'Delivery time: 10:30 AM' }));
    const typedTime = screen.getByLabelText('Or type a time');
    await user.type(typedTime, '11:00');
    expect(screen.getByText(/Not available\. Choose from 10:00 AM to 6:00 PM/)).toBeTruthy();
    await user.clear(typedTime);
    await user.type(typedTime, '18:00');
    expect(screen.getByRole('button', { name: 'Delivery time: 6:00 PM' })).toBeTruthy();
  });

  test('the nav bar Back button goes to the previous step', async () => {
    server();
    const user = userEvent.setup();
    open('/order');
    await user.click(await screen.findByRole('button', { name: 'Birthday' }));
    await stepIs('Cake type');
    await user.click(within(screen.getByRole('navigation', { name: 'Page navigation' })).getByRole('button', { name: 'Back' }));
    await stepIs('Occasion');
  });
});
