import { describe, expect, test } from 'vitest';
import { dateLong, durationText, makeMoney, openDaysText, time12, weightLabel } from '../src/lib/format.js';

describe('format', () => {
  test('times, dates, money, weights, durations', () => {
    expect(time12('09:30')).toBe('9:30 AM');
    expect(time12('00:00')).toBe('12:00 AM');
    expect(time12('22:00')).toBe('10:00 PM');
    expect(dateLong('2026-12-02')).toBe('Wed, 2 Dec 2026');
    expect(makeMoney('₹', 'en-IN')(125000)).toBe('₹1,25,000');
    expect([0.5, 1, 1.5, 2].map(weightLabel)).toEqual(['½ kg', '1 kg', '1½ kg', '2 kg']);
    expect([30, 480, 1440, 2880].map(durationText)).toEqual(['30 min', '8 hours', '1 day', '2 days']);
  });
  test('open days', () => {
    expect(openDaysText(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).toBe('Open all days');
    expect(openDaysText(['sat', 'mon', 'tue', 'wed', 'thu', 'fri'])).toBe('Open Mon – Sat');
    expect(openDaysText(['mon', 'wed', 'fri'])).toBe('Open Mon, Wed, Fri');
  });
});
