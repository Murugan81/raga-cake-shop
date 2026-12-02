import { describe, expect, test, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { menu, shop } from './fixtures.js';

const MEDIA = {
  cakes: [{ id: 1, name: 'Black Forest', type: 'REGULAR', photo: '/media/cakes/black-forest.svg', photo_is_stock: true, active: true }],
  custom_hero: '/media/cakes/custom-hero.svg', music: [], video: null, max_image_mb: 5, max_music_mb: 6, max_video_mb: 40,
};
function server() {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const u = new URL(String(url), 'http://x');
    calls.push({ path: u.pathname, method: opts.method ?? 'GET', body: opts.body, headers: opts.headers ?? {} });
    if (u.pathname === '/api/shop') return json(shop);
    if (u.pathname === '/api/menu') return json(menu);
    if (u.pathname === '/api/admin/me') return json({ user: 'owner' });
    if (u.pathname === '/api/admin/change-requests') return json({ requests: [] });
    if (u.pathname === '/api/admin/media') return json(MEDIA);
    if (u.pathname === '/api/admin/media/cakes/1') return json({ ...MEDIA, cakes: [{ ...MEDIA.cakes[0], photo: '/media/uploads/abc.png', photo_is_stock: false }] });
    if (u.pathname === '/api/admin/media/video') {
      return opts.method === 'DELETE' ? json({ ...MEDIA, video: null })
        : json({ ...MEDIA, video: { id: 9, src: '/media/uploads/w.mp4', title: opts.body.get('title') ?? '' } });
    }
    if (u.pathname === '/api/admin/media/music') {
      const lic = opts.body.get('licence');
      return lic ? json({ ...MEDIA, music: [{ id: 3, src: '/media/uploads/t.mp3', title: opts.body.get('title'), licence: lic, source: '', bundled: false }] }, 201)
        : json({ error: 'Write the licence', fields: { licence: 'Required' } }, 400);
    }
    return json({ error: 'Not found' }, 404);
  });
  return calls;
}
function open(path) {
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}

describe('admin media tab', () => {
  test('replace a cake photo', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/media');
    const fig = (await screen.findByText('Black Forest')).closest('figure');
    expect(within(fig).getByText('Drawing / stock')).toBeTruthy();
    await user.upload(within(fig).getByLabelText('Replace photo of Black Forest'), new File(['img'], 'bf.png', { type: 'image/png' }));
    expect(await screen.findByText('New photo for Black Forest saved.')).toBeTruthy();
    expect(within(screen.getByText('Black Forest').closest('figure')).getByText('Shop photo')).toBeTruthy();
    const post = calls.find((c) => c.path === '/api/admin/media/cakes/1');
    expect(post.body.get('file').name).toBe('bf.png');
    expect(post.headers['X-Requested-With']).toBe('shop-admin');
    expect(screen.getByRole('link', { name: 'Download credits list' }).getAttribute('href')).toBe('/api/admin/media/credits.md');
  });

  test('add music with title and licence', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/media');
    expect(await screen.findByText(/No music yet/)).toBeTruthy();
    const form = screen.getByRole('form', { name: 'Add music' });
    await user.upload(within(form).getByLabelText('Music file'), new File(['ID3'], 'happy.mp3', { type: 'audio/mpeg' }));
    await user.type(within(form).getByLabelText('Title'), 'Happy guitar');
    await user.type(within(form).getByLabelText('Licence'), 'Pixabay Content License');
    await user.click(within(form).getByRole('button', { name: 'Add track' }));
    expect(await screen.findByText('Track added.')).toBeTruthy();
    expect(screen.getByText('Happy guitar')).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.path === '/api/admin/media/music').body.get('licence')).toBe('Pixabay Content License'));
  });

  test('welcome video: upload with a title, then remove', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/media');
    expect(await screen.findByText('No video yet.')).toBeTruthy();
    await user.type(screen.getByLabelText(/Title shown above the video/), 'Welcome from our shop');
    await user.upload(screen.getByLabelText('Choose a welcome video'), new File(['vid'], 'hello.mp4', { type: 'video/mp4' }));
    expect(await screen.findByText('Video saved. It is now on the first page.')).toBeTruthy();
    expect(screen.getByLabelText('Current welcome video').getAttribute('src')).toBe('/media/uploads/w.mp4');
    const post = calls.find((c) => c.path === '/api/admin/media/video');
    expect([post.body.get('file').name, post.body.get('title')]).toEqual(['hello.mp4', 'Welcome from our shop']);
    await user.click(screen.getByRole('button', { name: 'Remove video' }));
    expect(await screen.findByText('Video removed.')).toBeTruthy();
    expect(screen.getByText('No video yet.')).toBeTruthy();
  });
});
