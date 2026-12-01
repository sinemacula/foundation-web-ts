/**
 * Unit tests for calendar-date.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';

import { I18nError } from '@sinemacula/foundation/i18n/i18n-error';
import { formatIsoDate, parseIsoDate, toCalendarDate } from './calendar-date';

/** Build an instant in UTC, including years the Date constructor would shift. */
function utc(year: number, month: number, day: number, hour = 0, minute = 0): number {
    const date = new Date(0);

    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute);

    return date.getTime();
}

describe('toCalendarDate', () => {
    it.each([
        ['UTC', { year: 2026, month: 3, day: 4 }],
        ['Asia/Tokyo', { year: 2026, month: 3, day: 5 }],
        ['America/New_York', { year: 2026, month: 3, day: 4 }],
        ['Pacific/Pago_Pago', { year: 2026, month: 3, day: 4 }],
    ])('reduces an instant to its date in %s', (zone, date) => {
        expect(toCalendarDate(utc(2026, 3, 4, 23, 30), zone)).toEqual(date);
    });

    it('takes a Date as well as epoch milliseconds', () => {
        expect(toCalendarDate(new Date(utc(2026, 3, 4, 1)), 'America/New_York')).toEqual({
            year: 2026,
            month: 3,
            day: 3,
        });
    });

    it('follows the zone across a daylight-saving change', () => {
        expect(toCalendarDate(utc(2026, 3, 8, 4, 59), 'America/New_York')).toEqual({ year: 2026, month: 3, day: 7 });
        expect(toCalendarDate(utc(2026, 3, 9, 3, 59), 'America/New_York')).toEqual({ year: 2026, month: 3, day: 8 });
        expect(toCalendarDate(utc(2026, 3, 9, 4), 'America/New_York')).toEqual({ year: 2026, month: 3, day: 9 });
    });

    it('reads a leap day', () => {
        expect(toCalendarDate(utc(2024, 2, 29, 12), 'UTC')).toEqual({ year: 2024, month: 2, day: 29 });
    });

    it('returns a frozen date', () => {
        expect(Object.isFrozen(toCalendarDate(0, 'UTC'))).toBe(true);
    });

    it('reads the first and last supported days', () => {
        expect(toCalendarDate(utc(1, 1, 1), 'UTC')).toEqual({ year: 1, month: 1, day: 1 });
        expect(toCalendarDate(utc(9999, 12, 31, 23, 59), 'UTC')).toEqual({ year: 9999, month: 12, day: 31 });
    });

    it.each([
        ['before year 1', utc(0, 12, 31, 23, 59), 'UTC'],
        ['before year 1 in the zone', utc(1, 1, 1, 1), 'America/New_York'],
        ['after year 9999', utc(10_000, 1, 1), 'UTC'],
    ])('rejects a date %s', (_, instant, zone) => {
        expect(() => toCalendarDate(instant, zone)).toThrow(new I18nError('Not a Gregorian date from year 1 to 9999'));
    });

    it.each([Number.NaN, Number.POSITIVE_INFINITY, new Date(Number.NaN)])('rejects the invalid instant %s', instant => {
        expect(() => toCalendarDate(instant, 'UTC')).toThrow(new I18nError('Not a valid instant'));
    });

    it('rejects a zone the runtime does not support, keeping the cause', () => {
        let thrown: unknown;

        try {
            toCalendarDate(0, 'Mars/Olympus_Mons');
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toBeInstanceOf(I18nError);
        expect(thrown).toMatchObject({ message: 'Time zone "Mars/Olympus_Mons" is not supported by this runtime' });
        expect((thrown as I18nError).cause).toBeInstanceOf(RangeError);
    });

    it('reuses the formatter it built for a zone', () => {
        const spy = vi.spyOn(Intl, 'DateTimeFormat');

        toCalendarDate(0, 'Europe/Lisbon');
        toCalendarDate(1, 'Europe/Lisbon');

        expect(spy).toHaveBeenCalledTimes(1);

        spy.mockRestore();
    });
});

describe('formatIsoDate', () => {
    it.each([
        [{ year: 2026, month: 3, day: 4 }, '2026-03-04'],
        [{ year: 5, month: 12, day: 31 }, '0005-12-31'],
        [{ year: 2024, month: 2, day: 29 }, '2024-02-29'],
    ])('writes %o as %s', (date, text) => {
        expect(formatIsoDate(date)).toBe(text);
    });

    it.each([
        { year: 2026, month: 2, day: 29 },
        { year: 0, month: 1, day: 1 },
        { year: 2026, month: 13, day: 1 },
    ])('rejects %o', date => {
        expect(() => formatIsoDate(date)).toThrow(I18nError);
    });
});

describe('parseIsoDate', () => {
    it.each([
        ['2026-03-04', { year: 2026, month: 3, day: 4 }],
        ['0005-12-31', { year: 5, month: 12, day: 31 }],
        ['2024-02-29', { year: 2024, month: 2, day: 29 }],
    ])('reads %s', (text, date) => {
        expect(parseIsoDate(text)).toEqual(date);
    });

    it.each([
        '2026-3-4',
        '26-03-04',
        '2026/03/04',
        ' 2026-03-04',
        '2026-03-04 ',
        '2026-03-04T00:00',
        '2026-02-29',
        '2026-13-01',
        '0000-01-01',
        '٢٠٢٦-٠٣-٠٤',
        '',
    ])('rejects %j', text => {
        expect(parseIsoDate(text)).toBeNull();
    });

    it('round-trips through formatIsoDate', () => {
        const date = { year: 1999, month: 12, day: 31 };

        expect(parseIsoDate(formatIsoDate(date))).toEqual(date);
    });
});
