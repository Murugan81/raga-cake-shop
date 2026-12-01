// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { makePwaAssets } from '../pwa.js';

const cfg = {
  shop: { name: 'Test Cake Studio', short_name: 'Test Cakes', logo: '' },
  theme: { brand: '#b0305a', brand_dark: '#8a1f43', background: '#fff8f1' },
  locale: { language: 'en-IN' },
};
const size = (buf) => [buf.readUInt32BE(16), buf.readUInt32BE(20)]; // PNG IHDR width/height

describe('PWA files from the shop config', () => {
  test('manifest uses the shop name and colours, opens full-screen', () => {
    const m = JSON.parse(makePwaAssets(cfg)['manifest.webmanifest']);
    expect(m).toMatchObject({ name: 'Test Cake Studio', short_name: 'Test Cakes', start_url: '/', display: 'standalone',
      theme_color: '#b0305a', background_color: '#fff8f1', lang: 'en-IN' });
    expect(m.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  });

  test('icons are real PNGs of the right size', () => {
    const a = makePwaAssets(cfg);
    for (const [file, px] of [['icons/icon-192.png', 192], ['icons/icon-512.png', 512], ['icons/maskable-512.png', 512], ['apple-touch-icon.png', 180]]) {
      expect(a[file].subarray(1, 4).toString()).toBe('PNG');
      expect(size(a[file])).toEqual([px, px]);
    }
    expect(a['favicon.svg'].toString()).toContain('#b0305a');
  });

  test('a long short name is shortened for the home screen', () => {
    const m = JSON.parse(makePwaAssets({ ...cfg, shop: { ...cfg.shop, short_name: 'RAINBOW DREAM CAKE HOUSE' } })['manifest.webmanifest']);
    expect(m.short_name).toBe('RAINBOW DREAM');
  });
});
