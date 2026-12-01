/**
 * Calendar dates from instants and ISO dates.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { I18nError } from '@sinemacula/foundation/i18n/i18n-error';
import {
    type CalendarDate,
    formatNumericDate,
    parseNumericDate,
    resolveNumericDateShape,
} from '@sinemacula/foundation/i18n/numeric-date';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const ISO_SHAPE = resolveNumericDateShape('en', { order: 'ymd', separator: '-' });

const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The calendar date an instant falls on in a time zone.
 *
 * @throws {I18nError} when the instant is invalid, the zone unsupported or the
 * date outside years 1 to 9999
 */
export function toCalendarDate(instant: Date | number, timeZone: string): CalendarDate {
    const time = instant.valueOf();

    if (!Number.isFinite(time)) {
        throw new I18nError('Not a valid instant');
    }

    const parts = Object.fromEntries(
        zonedFormatter(timeZone)
            .formatToParts(time)
            .map(part => [part.type, part.value]),
    );
    const date = { year: Number(parts['year']), month: Number(parts['month']), day: Number(parts['day']) };

    if (parts['era'] !== 'AD' || date.year > 9999) {
        throw new I18nError('Not a Gregorian date from year 1 to 9999');
    }

    return Object.freeze(date);
}

/**
 * Write a date as an ISO `YYYY-MM-DD` date.
 *
 * @throws {I18nError} when the date is not a Gregorian date from year 1 to
 * 9999
 */
export function formatIsoDate(date: CalendarDate): string {
    return formatNumericDate(date, ISO_SHAPE);
}

/**
 * Read an ISO `YYYY-MM-DD` date.
 *
 * @returns the date, or null when the text is not one or names no real date
 */
export function parseIsoDate(text: string): CalendarDate | null {
    return ISO_DATE.test(text) ? parseNumericDate(text, ISO_SHAPE) : null;
}

/**
 * The Gregorian, Latin-digit date formatter for a zone, built once per zone.
 *
 * @throws {I18nError} when the runtime does not support the zone
 */
function zonedFormatter(timeZone: string): Intl.DateTimeFormat {
    let formatter = formatters.get(timeZone);

    if (formatter === undefined) {
        try {
            formatter = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
                timeZone,
                era: 'short',
                year: 'numeric',
                month: 'numeric',
                day: 'numeric',
            });
        } catch (error) {
            throw new I18nError(`Time zone "${timeZone}" is not supported by this runtime`, { cause: error });
        }

        formatters.set(timeZone, formatter);
    }

    return formatter;
}
