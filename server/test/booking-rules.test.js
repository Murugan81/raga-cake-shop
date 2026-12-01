import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS as S } from '../src/settings.js';
import {
  READY, availableSlots, checkWeight, daySlots, earliestSlot, effectiveStart, readinessFor, validateDelivery,
} from '../src/booking-rules.js';

// Moment from an IST wall-clock string, e.g. ist('2026-12-01 10:00')
const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const earliest = (now, type, weightKg, inShopStock = 0) => {
  const e = earliestSlot({ now: ist(now), type, weightKg, settings: S, inShopStock });
  return `${e.date} ${e.time} ${e.readiness}`;
};

describe('slots', () => {
  test('every 30 min from 09:30, last hand-over 21:30', () => {
    const slots = daySlots(S);
    assert.equal(slots[0], '09:30');
    assert.equal(slots.at(-1), '21:30');
    assert.equal(slots.length, 25);
  });
});

describe('which rule applies', () => {
  test('Regular 1/2 & 1 kg in shop, 2 kg needs 8 hours', () => {
    assert.equal(readinessFor('REGULAR', 0.5, S), READY.IN_SHOP);
    assert.equal(readinessFor('REGULAR', 1, S), READY.IN_SHOP);
    assert.equal(readinessFor('REGULAR', 2, S), READY.LONG_PREP);
  });
  test('Signature 1/2 kg in shop only while stock > 0', () => {
    assert.equal(readinessFor('SIGNATURE', 0.5, S, 3), READY.IN_SHOP);
    assert.equal(readinessFor('SIGNATURE', 0.5, S, 1), READY.IN_SHOP);
    assert.equal(readinessFor('SIGNATURE', 0.5, S, 0), READY.LONG_PREP);
    assert.equal(readinessFor('SIGNATURE', 1, S, 3), READY.LONG_PREP);
    assert.equal(readinessFor('SIGNATURE', 1.5, S, 3), READY.LONG_PREP);
  });
  test('Customize always needs a full day', () => {
    assert.equal(readinessFor('CUSTOM', 1, S), READY.CUSTOM);
  });
});

describe('earliest ready time', () => {
  test('in shop: about 30 min after booking, rounded up to a slot', () => {
    assert.equal(earliest('2026-12-01 10:00', 'REGULAR', 1), '2026-12-01 10:30 IN_SHOP');
    assert.equal(earliest('2026-12-01 10:10', 'REGULAR', 0.5), '2026-12-01 11:00 IN_SHOP');
    assert.equal(earliest('2026-12-01 12:00', 'SIGNATURE', 0.5, 2), '2026-12-01 12:30 IN_SHOP');
  });
  test('in shop: booking near closing rolls to next morning', () => {
    assert.equal(earliest('2026-12-01 21:00', 'REGULAR', 1), '2026-12-01 21:30 IN_SHOP');
    assert.equal(earliest('2026-12-01 21:45', 'REGULAR', 1), '2026-12-02 09:30 IN_SHOP');
  });
  test('8 hours: morning booking, evening hand-over', () => {
    assert.equal(earliest('2026-12-01 09:30', 'REGULAR', 2), '2026-12-01 17:30 LONG_PREP');
    assert.equal(earliest('2026-12-01 11:00', 'SIGNATURE', 1.5), '2026-12-01 19:00 LONG_PREP');
    assert.equal(earliest('2026-12-01 13:30', 'REGULAR', 2), '2026-12-01 21:30 LONG_PREP');
  });
  test('8 hours running past closing -> next day', () => {
    assert.equal(earliest('2026-12-01 13:31', 'REGULAR', 2), '2026-12-02 09:30 LONG_PREP');
    assert.equal(earliest('2026-12-01 18:00', 'SIGNATURE', 1), '2026-12-02 09:30 LONG_PREP');
    assert.equal(earliest('2026-12-01 21:59', 'REGULAR', 2), '2026-12-02 09:30 LONG_PREP');
  });
  test('Signature 1/2 kg out of stock follows the 8-hour rule', () => {
    assert.equal(earliest('2026-12-01 12:00', 'SIGNATURE', 0.5, 0), '2026-12-01 20:00 LONG_PREP');
  });
  test('customize: at least 24 hours', () => {
    assert.equal(earliest('2026-12-01 11:00', 'CUSTOM', 1), '2026-12-02 11:00 CUSTOM');
    assert.equal(earliest('2026-12-01 11:10', 'CUSTOM', 2), '2026-12-02 11:30 CUSTOM');
    assert.equal(earliest('2026-12-01 21:50', 'CUSTOM', 1), '2026-12-03 09:30 CUSTOM');
  });
  test('orders outside opening hours count from 9:30 AM', () => {
    // late night -> next morning
    assert.equal(earliest('2026-12-01 23:00', 'REGULAR', 1), '2026-12-02 10:00 IN_SHOP');
    assert.equal(earliest('2026-12-01 22:00', 'REGULAR', 2), '2026-12-02 17:30 LONG_PREP');
    assert.equal(earliest('2026-12-01 23:00', 'CUSTOM', 1), '2026-12-03 09:30 CUSTOM');
    // early morning -> same morning
    assert.equal(earliest('2026-12-01 06:00', 'REGULAR', 2), '2026-12-01 17:30 LONG_PREP');
    assert.equal(earliest('2026-12-02 00:30', 'REGULAR', 0.5), '2026-12-02 10:00 IN_SHOP');
  });
  test('effective start keeps the real time inside opening hours', () => {
    assert.equal(effectiveStart(ist('2026-12-01 15:20'), S).toISOString(), ist('2026-12-01 15:20').toISOString());
  });
  test('month and year boundaries', () => {
    assert.equal(earliest('2026-12-31 20:00', 'CUSTOM', 1), '2027-01-01 20:00 CUSTOM');
    assert.equal(earliest('2026-12-31 23:00', 'REGULAR', 1), '2027-01-01 10:00 IN_SHOP');
    assert.equal(earliest('2027-02-28 18:00', 'REGULAR', 2), '2027-03-01 09:30 LONG_PREP');
  });
});

describe('weights', () => {
  test('Regular: 1/2, 1, 2 kg only', () => {
    for (const w of [0.5, 1, 2]) assert.equal(checkWeight('REGULAR', w, S), null);
    assert.match(checkWeight('REGULAR', 1.5, S), /Allowed weights/);
  });
  test('Signature: 1/2, 1, 1.5 kg only', () => {
    for (const w of [0.5, 1, 1.5]) assert.equal(checkWeight('SIGNATURE', w, S), null);
    assert.match(checkWeight('SIGNATURE', 2, S), /Allowed weights/);
  });
  test('Customize: min 1 kg, 0.5 kg steps', () => {
    for (const w of [1, 1.5, 2, 3.5, 10]) assert.equal(checkWeight('CUSTOM', w, S), null);
    assert.match(checkWeight('CUSTOM', 0.5, S), /Minimum/);
    assert.match(checkWeight('CUSTOM', 1.25, S), /steps/);
    assert.match(checkWeight('CUSTOM', 10.5, S), /Maximum/);
    assert.match(checkWeight('CUSTOM', NaN, S), /required/);
  });
});

describe('server-side delivery validation', () => {
  const base = { now: ist('2026-12-01 10:00'), type: 'REGULAR', weightKg: 2, settings: S };
  const check = (deliveryDate, deliveryTime, extra = {}) => validateDelivery({ ...base, ...extra, deliveryDate, deliveryTime });

  test('accepts the earliest slot and later ones', () => {
    assert.equal(check('2026-12-01', '18:00').ok, true);
    assert.equal(check('2026-12-01', '21:30').ok, true);
    assert.equal(check('2026-12-05', '09:30').ok, true);
  });
  test('rejects a slot before the earliest ready time', () => {
    const r = check('2026-12-01', '17:30');
    assert.equal(r.ok, false);
    assert.match(r.error, /Earliest available time for this cake is 2026-12-01 18:00/);
  });
  test('rejects past dates', () => {
    assert.equal(check('2026-11-30', '12:00').ok, false);
  });
  test('rejects times off the 30-min grid or outside hours', () => {
    for (const t of ['18:15', '09:00', '22:00', '23:30']) assert.match(check('2026-12-02', t).error, /slot between 09:30 and 21:30/);
  });
  test('rejects missing or malformed date/time (both are required)', () => {
    assert.match(check(undefined, '12:00').error, /date is required/);
    assert.match(check('2026-02-30', '12:00').error, /date is required/);
    assert.match(check('2026-12-02', '').error, /time is required/);
    assert.match(check('2026-12-02', '9:30').error, /time is required/);
  });
  test('rejects dates beyond the booking window', () => {
    assert.equal(check('2026-12-31', '12:00').ok, true);
    assert.match(check('2027-01-01', '12:00').error, /30 days ahead/);
  });
  test('rejects invalid weight', () => {
    assert.match(check('2026-12-02', '12:00', { weightKg: 1.5 }).error, /Allowed weights/);
  });
});

describe('slot list for the date/time picker', () => {
  test('starts at the earliest slot and only offers valid slots', () => {
    const r = availableSlots({ now: ist('2026-12-01 13:00'), type: 'REGULAR', weightKg: 2, settings: S });
    assert.deepEqual(r.days[0], { date: '2026-12-01', slots: ['21:00', '21:30'] });
    assert.equal(r.days[1].date, '2026-12-02');
    assert.equal(r.days[1].slots.length, 25);
    assert.equal(r.days.at(-1).date, '2026-12-31');
    for (const d of r.days) for (const t of d.slots) {
      assert.equal(validateDelivery({ now: ist('2026-12-01 13:00'), type: 'REGULAR', weightKg: 2, settings: S, deliveryDate: d.date, deliveryTime: t }).ok, true);
    }
  });
  test('skips today entirely when nothing is left', () => {
    const r = availableSlots({ now: ist('2026-12-01 20:00'), type: 'CUSTOM', weightKg: 1, settings: S });
    assert.deepEqual(r.days[0], { date: '2026-12-02', slots: ['20:00', '20:30', '21:00', '21:30'] });
  });
});

describe('open days (closed days are skipped)', () => {
  // 2026-12-06 is a Sunday
  const closedSun = { ...S, open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] };
  const e = (now, type, w) => {
    const r = earliestSlot({ now: ist(now), type, weightKg: w, settings: closedSun });
    return `${r.date} ${r.time}`;
  };
  test('ready time that lands on a closed day moves to the next open day', () => {
    assert.equal(e('2026-12-05 20:00', 'REGULAR', 2), '2026-12-07 09:30');   // Sat evening, 8 h -> Mon
    assert.equal(e('2026-12-05 11:00', 'CUSTOM', 1), '2026-12-07 09:30');    // Sat + 24 h = Sun -> Mon
    assert.equal(e('2026-12-05 21:45', 'REGULAR', 1), '2026-12-07 09:30');   // Sat after last slot -> Mon
  });
  test('orders placed on a closed day count from the next opening', () => {
    assert.equal(e('2026-12-06 12:00', 'REGULAR', 1), '2026-12-07 10:00');
    assert.equal(e('2026-12-06 12:00', 'REGULAR', 2), '2026-12-07 17:30');
  });
  test('closed days are never offered or accepted', () => {
    const r = availableSlots({ now: ist('2026-12-04 10:00'), type: 'REGULAR', weightKg: 1, settings: closedSun });
    assert.ok(!r.days.some((d) => d.date === '2026-12-06'));
    assert.ok(r.days.some((d) => d.date === '2026-12-07'));
    const v = validateDelivery({ now: ist('2026-12-04 10:00'), type: 'REGULAR', weightKg: 1, settings: closedSun, deliveryDate: '2026-12-06', deliveryTime: '12:00' });
    assert.match(v.error, /closed on Sunday/);
  });
});

describe('cake types come from settings', () => {
  test('a new shop can define its own types and limited-stock weights', () => {
    const s = { ...S, cake_types: { CLASSIC: { label: 'Classic', weights: [1, 2], in_shop_weights: [1], limited_stock_weights: [1] } } };
    assert.equal(checkWeight('CLASSIC', 2, s), null);
    assert.match(checkWeight('CLASSIC', 0.5, s), /Allowed weights: 1 kg, 2 kg/);
    assert.equal(checkWeight('REGULAR', 1, s), 'Unknown cake type');
    assert.equal(readinessFor('CLASSIC', 1, s, 2), READY.IN_SHOP);
    assert.equal(readinessFor('CLASSIC', 1, s, 0), READY.LONG_PREP);
    assert.equal(readinessFor('CLASSIC', 2, s, 5), READY.LONG_PREP);
  });
});
