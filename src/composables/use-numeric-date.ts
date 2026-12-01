/**
 * Reactive numeric dates for components, such as date inputs and table columns.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { FormatPreferencesService } from '@sinemacula/foundation/i18n/format-preferences-service';
import {
    type CalendarDate,
    formatNumericDate,
    type NumericDateShape,
    parseNumericDate,
    resolveNumericDateShape,
} from '@sinemacula/foundation/i18n/numeric-date';
import type { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import type { ComputedRef, InjectionKey } from 'vue';
import { computed, inject, onScopeDispose, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { toCalendarDate } from '../i18n/calendar-date';

/**
 * Thrown by {@link useNumericDate} when the preference services are not
 * provided.
 */
export class NumericDateUnavailableError extends Error {
    /**
     * Construct the error explaining why the services are unavailable.
     */
    constructor() {
        super(
            'useNumericDate() needs the format-preference and time-zone services, so it must run inside the application.',
        );
        this.name = 'NumericDateUnavailableError';
    }
}

/** Provides the application's format preferences service to its components. */
export const FORMAT_PREFERENCES_SERVICE: InjectionKey<FormatPreferencesService> = Symbol('format-preferences-service');

/** Provides the application's time-zone service to its components. */
export const TIME_ZONE_SERVICE: InjectionKey<TimeZoneService> = Symbol('time-zone-service');

/**
 * Options for formatting a numeric date.
 */
export interface NumericDateFormatOptions {
    /** The zone an instant is reduced to its date in. Defaults to the resolved zone. */
    readonly timeZone?: string;
}

/**
 * Writes and reads numeric dates in one shape.
 */
export interface NumericDateCodec {
    /** The shape dates are written and read in. */
    readonly shape: NumericDateShape;

    /**
     * Write a date, reducing an instant to its date in the zone.
     *
     * @throws {I18nError} when the date or instant is outside years 1 to 9999,
     * the instant invalid or the zone unsupported
     */
    format(value: CalendarDate | Date | number, options?: NumericDateFormatOptions): string;

    /**
     * Read a date written in the shape.
     *
     * @returns the date, or null when the text does not follow the shape or
     * names no real date
     */
    parse(text: string): CalendarDate | null;
}

/**
 * Numeric dates in the current locale and preference.
 */
export interface NumericDates {
    /** The shape for the current locale and preference. */
    readonly shape: ComputedRef<NumericDateShape>;

    /**
     * Write a date in the current shape, reducing an instant to its date in the
     * zone. Re-renders a template when the shape or resolved zone changes.
     *
     * @throws {I18nError} when the date or instant is outside years 1 to 9999,
     * the instant invalid or the zone unsupported
     */
    format(value: CalendarDate | Date | number, options?: NumericDateFormatOptions): string;

    /**
     * Read a date written in the current shape.
     *
     * @returns the date, or null when the text does not follow the shape or
     * names no real date
     */
    parse(text: string): CalendarDate | null;

    /**
     * Fix the current shape and resolved zone, for an input to hold from the
     * start of an edit until it is committed.
     */
    snapshot(): NumericDateCodec;
}

/**
 * Follow the numeric date shape for the application's locale and the user's
 * preference, and the resolved zone. Unsubscribes with the calling component.
 *
 * @throws {NumericDateUnavailableError} when the caller is outside the
 * application
 */
export function useNumericDate(): NumericDates {
    const preferences = inject(FORMAT_PREFERENCES_SERVICE, null);
    const zones = inject(TIME_ZONE_SERVICE, null);

    if (preferences === null || zones === null) {
        throw new NumericDateUnavailableError();
    }

    const { locale } = useI18n({ useScope: 'global' });
    const preference = shallowRef(preferences.preferences().numericDate);
    const zone = shallowRef(zones.resolved());
    const unsubscribes = [
        preferences.subscribe(next => {
            preference.value = next.numericDate;
        }),
        zones.subscribe(next => {
            zone.value = next;
        }),
    ];

    onScopeDispose(() => {
        for (const unsubscribe of unsubscribes) {
            unsubscribe();
        }
    });

    const shape = computed(() => resolveNumericDateShape(locale.value, preference.value));

    return {
        shape,
        format: (value, options) => writeDate(value, shape.value, () => options?.timeZone ?? zone.value),
        parse: text => parseNumericDate(text, shape.value),
        snapshot: () => fixedCodec(shape.value, zone.value),
    };
}

/**
 * A codec over a fixed shape, reducing instants in the zone by default.
 */
function fixedCodec(shape: NumericDateShape, zone: string): NumericDateCodec {
    return {
        shape,
        format: (value, options) => writeDate(value, shape, () => options?.timeZone ?? zone),
        parse: text => parseNumericDate(text, shape),
    };
}

/**
 * Write a date in a shape, reducing an instant to its date in the zone, read
 * only when an instant needs it.
 */
function writeDate(value: CalendarDate | Date | number, shape: NumericDateShape, zone: () => string): string {
    if (typeof value !== 'number' && !(value instanceof Date)) {
        return formatNumericDate(value, shape);
    }

    return formatNumericDate(toCalendarDate(value, zone()), shape);
}
