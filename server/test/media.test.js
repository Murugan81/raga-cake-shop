import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-media-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createApp } = await import('../src/app.js');
const { loadAuthConfig } = await import('../src/auth.js');
const { getPublicMenu } = await import('../src/menu.js');

const auth = loadAuthConfig({ ADMIN_USER: 'owner', ADMIN_PASSWORD_HASH: bcrypt.hashSync('pw-123456789', 4), JWT_SECRET: 'k'.repeat(40) });
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]);
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(500, 1)]);
let server, url, cookie;
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;
const up = async (p, file, fields = {}, name = 'f.bin') => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  if (file) fd.append('file', new Blob([file]), name);
  const r = await fetch(`${url}${p}`, { method: 'POST', headers: { cookie, 'X-Requested-With': 't' }, body: fd });
  return { status: r.status, body: await r.json() };
};
const get = (p, c = cookie) => fetch(`${url}${p}`, { headers: c ? { cookie: c } : {} });

before(async () => {
  server = createApp(db, { auth }).listen(0);
  await new Promise((r) => server.once('listening', r));
  url = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${url}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Requested-With': 't' }, body: JSON.stringify({ username: 'owner', password: 'pw-123456789' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => {
  server.close();
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

describe('media tab', () => {
  test('overview lists every cake picture, the custom-cake picture and music', async () => {
    const r = await (await get('/api/admin/media')).json();
    assert.equal(r.cakes.length, 12);
    assert.equal(r.cakes.find((c) => c.name === 'Vanilla').photo, '/media/cakes/vanilla.svg');
    assert.equal(r.custom_hero, '/media/cakes/custom-hero.svg');
    assert.deepEqual(r.music, []);
  });

  test("replace a cake photo: saved in the data volume, served, shown to customers, credited", async () => {
    const r = await up(`/api/admin/media/cakes/${id('Vanilla')}`, PNG, { source: 'Shop photo, Dec 2026' }, 'vanilla.png');
    assert.equal(r.status, 200);
    const photo = r.body.cakes.find((c) => c.name === 'Vanilla').photo;
    assert.match(photo, /^\/media\/uploads\/[0-9a-f]{24}\.png$/);
    assert.equal(r.body.cakes.find((c) => c.name === 'Vanilla').photo_is_stock, false);
    assert.ok(fs.existsSync(path.join(DATA, 'media', photo.replace('/media/', ''))));
    const served = await fetch(`${url}${photo}`);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(getPublicMenu(db).cakes.find((c) => c.name === 'Vanilla').photo, photo);
    const credits = await (await get('/api/admin/media/credits.md')).text();
    assert.ok(credits.includes(photo.slice(1)) && credits.includes('Shop photo, Dec 2026'));
    assert.ok(!credits.includes('cakes/vanilla.svg')); // drawing no longer in use
    assert.ok(credits.includes('cakes/black-forest.svg'));
  });

  test('replace the custom-cake picture', async () => {
    const r = await up('/api/admin/media/custom-hero', PNG);
    assert.match(r.body.custom_hero, /^\/media\/uploads\/.+\.png$/);
    assert.equal(getPublicMenu(db).custom.image, r.body.custom_hero);
  });

  test('add and remove music (MP3 with a licence); it reaches the customer app', async () => {
    let r = await up('/api/admin/media/music', MP3, { title: 'Happy guitar' });
    assert.equal(r.status, 400);
    assert.ok(r.body.fields.licence);
    r = await up('/api/admin/media/music', MP3, { title: 'Happy guitar', source: 'https://pixabay.com/music/x', licence: 'Pixabay Content License' }, 'g.mp3');
    assert.equal(r.status, 201);
    const track = r.body.music[0];
    assert.match(track.src, /^\/media\/uploads\/.+\.mp3$/);
    const shop = await (await fetch(`${url}/api/shop`)).json();
    assert.deepEqual(shop.music, [{ src: track.src, title: 'Happy guitar' }]);
    const del = await fetch(`${url}/api/admin/media/music/${track.id}`, { method: 'DELETE', headers: { cookie, 'X-Requested-With': 't' } });
    assert.equal(del.status, 200);
    assert.deepEqual((await (await fetch(`${url}/api/shop`)).json()).music, []);
    assert.equal((await fetch(`${url}${track.src}`)).status, 404);
  });

  test('welcome video: upload, served with ranges (phones), shown in /api/shop, replace deletes the old file, remove', async () => {
    const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(2000, 3)]);
    const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 2)]);
    assert.equal((await up('/api/admin/media/video', PNG, {}, 'x.mp4')).status, 400);        // not a video
    assert.equal((await up('/api/admin/media/video', null)).status, 400);
    assert.equal((await fetch(`${url}/api/admin/media/video`, { method: 'DELETE', headers: { cookie, 'X-Requested-With': 't' } })).status, 404);

    let r = await up('/api/admin/media/video', MP4, { title: 'Our kitchen' }, 'shop.mp4');
    assert.equal(r.status, 200);
    const first = r.body.video;
    assert.match(first.src, /^\/media\/uploads\/[0-9a-f]{24}\.mp4$/);
    assert.deepEqual((await (await fetch(`${url}/api/shop`)).json()).video, { src: first.src, title: 'Our kitchen' });
    const part = await fetch(`${url}${first.src}`, { headers: { range: 'bytes=0-99' } });
    assert.equal(part.status, 206);                                                             // iPhones need range requests
    assert.equal(part.headers.get('content-type'), 'video/mp4');
    assert.equal((await part.arrayBuffer()).byteLength, 100);

    r = await up('/api/admin/media/video', WEBM, {}, 'new.webm');                              // replace
    assert.match(r.body.video.src, /\.webm$/);
    assert.equal((await fetch(`${url}${first.src}`)).status, 404);                              // old file deleted
    const del = await fetch(`${url}/api/admin/media/video`, { method: 'DELETE', headers: { cookie, 'X-Requested-With': 't' } });
    assert.equal((await del.json()).video, null);
    assert.equal((await (await fetch(`${url}/api/shop`)).json()).video, null);
    assert.equal((await fetch(`${url}/api/admin/media/video`, { method: 'POST', headers: { 'X-Requested-With': 't' } })).status, 401);
  });

  test('wrong files are refused: SVG/HTML posing as image, non-MP3, too big, no file, unknown cake', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal((await up(`/api/admin/media/cakes/${id('Pineapple')}`, svg, {}, 'x.svg')).status, 400);
    assert.equal((await up(`/api/admin/media/cakes/${id('Pineapple')}`, Buffer.from('<html>'), {}, 'x.png')).status, 400);
    assert.equal((await up('/api/admin/media/music', PNG, { licence: 'x' }, 'x.mp3')).status, 400);
    const big = await up('/api/admin/media/cakes/1', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]));
    assert.equal(big.status, 400);
    assert.match(big.body.error, /5 MB/);
    assert.equal((await up(`/api/admin/media/cakes/${id('Pineapple')}`, null)).status, 400);
    assert.equal((await up('/api/admin/media/cakes/99999', PNG)).status, 404);
    assert.equal(getPublicMenu(db).cakes.find((c) => c.name === 'Pineapple').photo, '/media/cakes/pineapple.svg');
  });

  test('admin only; uploads folder has no listing and no path tricks', async () => {
    assert.equal((await get('/api/admin/media', null)).status, 401);
    assert.equal((await fetch(`${url}/api/admin/media/cakes/1`, { method: 'POST', headers: { cookie } })).status, 403); // CSRF header
    assert.equal((await fetch(`${url}/media/uploads/`)).status, 404);
    for (const p of ['/media/uploads/..%2F..%2Fshop.db', '/media/uploads/.hidden', '/media/uploads/%2e%2e/%2e%2e/shop.db', '/media/uploads/%252e%252e/shop.db']) {
      const r = await fetch(`${url}${p}`);
      const body = Buffer.from(await r.arrayBuffer());
      assert.ok(!body.subarray(0, 15).equals(Buffer.from('SQLite format 3')), `${p} must never return the database`);
      assert.ok(!(r.headers.get('content-type') ?? '').startsWith('application/octet-stream'), p);
    }
    // a raw request (no URL clean-up by the client) is refused outright
    const net = await import('node:net');
    const raw = await new Promise((resolve) => {
      const c = net.connect(server.address().port, '127.0.0.1', () => c.write('GET /media/uploads/%2e%2e/%2e%2e/shop.db HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
      let out = '';
      c.on('data', (d) => { out += d; });
      c.on('end', () => resolve(out));
    });
    assert.match(raw.split('\r\n')[0], / 40[34] /);
    assert.ok(!raw.includes('SQLite format 3'));
  });
});
