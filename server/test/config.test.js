import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadShopConfig, loadMenuSeed, loadMedia, validateShopConfig, validateMenuSeed } from '../src/shop-config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REAL = path.join(ROOT, 'config');
const clone = (o) => JSON.parse(JSON.stringify(o));

describe('config files', () => {
  test('the real shop config and menu are valid', () => {
    const shop = loadShopConfig(REAL);
    assert.ok(loadMenuSeed(shop, REAL).cakes.length > 0);
  });

  test('the blank example config and menu are valid templates', () => {
    const example = validateShopConfig(JSON.parse(fs.readFileSync(path.join(REAL, 'shop.config.example.json'), 'utf8')));
    validateMenuSeed(JSON.parse(fs.readFileSync(path.join(REAL, 'menu.seed.example.json'), 'utf8')), example);
  });

  test('every image named in the menu, media list and custom-cake setting exists', () => {
    const shop = loadShopConfig(REAL);
    const pub = path.join(ROOT, 'client/public');
    const paths = [
      ...loadMenuSeed(shop, REAL).cakes.map((c) => c.photo).filter(Boolean),
      ...[...loadMedia(REAL).images, ...loadMedia(REAL).music].map((m) => `/media/${m.file}`),
      shop.settings.custom_cake.image,
    ].filter(Boolean);
    const missing = paths.filter((p) => !fs.existsSync(path.join(pub, p)));
    assert.deepEqual(missing, []);
    assert.ok(paths.length >= 13);
  });

  test('mistakes are reported clearly', () => {
    const good = loadShopConfig(REAL);
    const bad = clone(good);
    bad.shop.whatsapp = '+91 95';
    bad.theme.brand = 'pink';
    bad.booking.serial_prefix = 'too-long!';
    bad.settings.open_days = ['funday'];
    bad.settings.cake_types.REGULAR.in_shop_weights = [3];
    bad.settings.cake_types.CUSTOM = bad.settings.cake_types.REGULAR;
    bad.payment = { upi_id: 'not a upi id' };
    const demoMix = clone(good);
    demoMix.payment = { upi_id: 'realshop@okaxis', demo: true }; // real-looking ID marked as demo -> refused
    assert.throws(() => validateShopConfig(demoMix), /@demo together with "demo": true/);
    const lines = clone(good);
    lines.shop.welcome_lines = ['TOP', 'BOTTOM LINE'];
    assert.ok(validateShopConfig(lines));
    for (const bad of [[], ['a', 'b', 'c', 'd'], [''], ['x'.repeat(31)], 'ONE LINE']) {
      lines.shop.welcome_lines = bad;
      assert.throws(() => validateShopConfig(lines), /shop\.welcome_lines/, JSON.stringify(bad));
    }
    const pastel = clone(good);
    pastel.theme.pastels = { vanilla: '#fff4d6' };
    assert.ok(validateShopConfig(pastel));                                  // optional, any subset
    pastel.theme.pastels = { bubblegum: '#ffd6e3' };
    assert.throws(() => validateShopConfig(pastel), /theme\.pastels/);
    pastel.theme.pastels = { pista: 'green' };
    assert.throws(() => validateShopConfig(pastel), /theme\.pastels/);
    assert.throws(() => validateShopConfig(bad), (err) => {
      for (const s of ['shop.whatsapp', 'theme.brand', 'booking.serial_prefix', 'settings.open_days',
        'REGULAR.in_shop_weights', 'CUSTOM: code must be', 'payment.upi_id']) assert.ok(err.message.includes(s), `missing: ${s}\n${err.message}`);
      return true;
    });

    const menu = { cakes: [{ type: 'NOPE', name: 'X', prices: {} }, { type: 'REGULAR', name: 'Y', prices: { 0.5: 400 } }] };
    assert.throws(() => validateMenuSeed(menu, good), /type must be one of[\s\S]*prices needed for exactly 0\.5, 1, 2 kg/);
  });
});

describe('no shop details hard-coded in code', () => {
  // Every shop-specific value from the real config must appear ONLY in config/ (and docs),
  // never in server/ or client/ code. This keeps the app reusable for other shops.
  const shop = loadShopConfig(REAL);
  const needles = [
    shop.shop.name, shop.shop.short_name, shop.shop.owner, shop.shop.address, shop.shop.phone,
    shop.shop.whatsapp, shop.shop.whatsapp.slice(-10), shop.shop.domain, `${shop.booking.serial_prefix}-`,
    shop.booking.excel_filename, shop.shop.address.split(',')[1]?.trim(), ...(shop.shop.welcome_lines ?? []),
  ].filter((s) => s && s.length >= 4);

  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (['node_modules', 'dist', 'fixtures'].includes(e.name)) continue;
      if (e.isDirectory()) walk(p);
      else if (/\.(js|jsx|mjs|css|html|json|yml)$/.test(e.name) || ['Dockerfile', '.env.example'].includes(e.name)) files.push(p);
    }
  };
  walk(path.join(ROOT, 'server'));
  walk(path.join(ROOT, 'client'));
  for (const f of ['Dockerfile', 'docker-compose.yml', '.env.example', 'package.json']) files.push(path.join(ROOT, f));

  test(`checks ${needles.length} values across server/, client/ and Docker files`, () => {
    const hits = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8').toLowerCase();
      for (const n of needles) if (text.includes(n.toLowerCase())) hits.push(`${path.relative(ROOT, f)}: "${n}"`);
    }
    assert.deepEqual(hits, []);
  });
});
