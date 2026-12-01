/**
 * Unit tests for datetime-formats.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import type { IntlDateTimeFormats } from 'vue-i18n';

import type { FormatPreferences, HourCyclePreference } from '@sinemacula/foundation/i18n/format-preferences';
import type { TimeZoneListener } from '@sinemacula/foundation/i18n/time-zone-service';
import { createApplicationI18n } from './application-i18n';
import { bindDateTimeFormats } from './datetime-formats';

/** Noon UTC on the first of January. */
const NOON_UTC = new Date(Date.UTC(2026, 0, 1, 12, 0));

/** Midnight UTC on the first of January. */
const MIDNIGHT_UTC = new Date(Date.UTC(2026, 0, 1, 0, 0));

const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;

const CLOCK = { hour: 'numeric', minute: '2-digit' } as const;

/** A stand-in for the time-zone and format-preference services. */
interface FakeServices {
    /** The time-zone service stand-in. */
    readonly timeZone: {
        /**
         * The zone the service resolves to.
         */
        resolved(): string;

        /**
         * Register a listener for zone changes.
         */
        subscribe(listener: TimeZoneListener): () => void;
    };

    /** The format preferences service stand-in. */
    readonly formatPreferences: {
        /**
         * The current preferences.
         */
        preferences(): FormatPreferences;

        /**
         * Register a listener for preference changes.
         */
        subscribe(listener: (preferences: FormatPreferences) => void): () => void;
    };

    /**
     * Move the zone and notify its listeners.
     */
    changeZone(zone: string): void;

    /**
     * Change the preferences and notify their listeners.
     */
    changePreferences(patch: Partial<FormatPreferences>): void;

    /**
     * How many listeners are registered across both services.
     */
    listeners(): number;
}

/** Build service stand-ins resolving to the zone and clock. */
function makeServices(zone: string, hourCycle: HourCyclePreference = 'auto'): FakeServices {
    const zoneListeners = new Set<TimeZoneListener>();
    const preferenceListeners = new Set<(preferences: FormatPreferences) => void>();
    let resolved = zone;
    let preferences: FormatPreferences = { hourCycle, numericDate: 'auto' };

    /** Register a listener in a set, returning its removal. */
    const register = <L>(listeners: Set<L>, listener: L): (() => void) => {
        listeners.add(listener);

        return () => {
            listeners.delete(listener);
        };
    };

    return {
        timeZone: {
            resolved: () => resolved,
            subscribe: listener => register(zoneListeners, listener),
        },
        formatPreferences: {
            preferences: () => preferences,
            subscribe: listener => register(preferenceListeners, listener),
        },
        changeZone(next) {
            resolved = next;

            for (const listener of zoneListeners) {
                listener(next, next);
            }
        },
        changePreferences(patch) {
            preferences = { ...preferences, ...patch };

            for (const listener of preferenceListeners) {
                listener(preferences);
            }
        },
        listeners: () => zoneListeners.size + preferenceListeners.size,
    };
}

/** Build an i18n instance over the formats, bound to the services. */
function bind(formats: IntlDateTimeFormats, services: FakeServices) {
    const i18n = createApplicationI18n('en-GB', { datetime: formats });
    const unbind = bindDateTimeFormats(i18n.global, formats, services);

    return { i18n, unbind };
}

describe('bindDateTimeFormats', () => {
    describe('time zone', () => {
        it('formats every locale in the resolved zone straight away', () => {
            const { i18n } = bind({ 'en-GB': { time: TIME }, 'fr-FR': { time: TIME } }, makeServices('Asia/Tokyo'));

            expect(i18n.global.d(NOON_UTC, 'time')).toBe('21:00');
            expect(i18n.global.d(NOON_UTC, 'time', 'fr-FR')).toBe('21:00');
        });

        it('reformats on each zone change, rebuilding from the formats given', () => {
            const formats = { 'en-GB': { time: TIME } };
            const services = makeServices('Asia/Tokyo');
            const { i18n } = bind(formats, services);

            services.changeZone('America/New_York');

            expect(i18n.global.d(NOON_UTC, 'time')).toBe('07:00');

            services.changeZone('UTC');

            expect(i18n.global.d(NOON_UTC, 'time')).toBe('12:00');
            expect(formats).toEqual({ 'en-GB': { time: TIME } });
        });

        it('keeps a zone a format pins itself', () => {
            const services = makeServices('Asia/Tokyo');
            const { i18n } = bind({ 'en-GB': { time: TIME, utcTime: { ...TIME, timeZone: 'UTC' } } }, services);

            services.changeZone('America/New_York');

            expect(i18n.global.d(NOON_UTC, 'utcTime')).toBe('12:00');
            expect(i18n.global.d(NOON_UTC, 'time')).toBe('07:00');
        });

        it('lets a call pass its own zone', () => {
            const { i18n } = bind({ 'en-GB': { time: TIME } }, makeServices('Asia/Tokyo'));

            expect(i18n.global.d(NOON_UTC, { key: 'time', timeZone: 'America/New_York' })).toBe('07:00');
        });

        it('formats a locale without formats of its own through the zoned fallback', () => {
            const { i18n } = bind({ 'en-GB': { time: TIME } }, makeServices('Asia/Tokyo'));

            i18n.global.locale.value = 'fr-FR';

            expect(i18n.global.d(NOON_UTC, 'time')).toBe('21:00');
        });
    });

    describe('clock', () => {
        it.each([
            ['auto', '12:00 pm', '12:00 am'],
            ['h12', '12:00 pm', '12:00 am'],
            ['h23', '12:00', '00:00'],
        ] as const)('renders noon and midnight under %s', (hourCycle, noon, midnight) => {
            const { i18n } = bind({ 'en-US': { clock: CLOCK } }, makeServices('UTC', hourCycle));

            expect(i18n.global.d(NOON_UTC, 'clock', 'en-US').toLowerCase()).toBe(noon);
            expect(i18n.global.d(MIDNIGHT_UTC, 'clock', 'en-US').toLowerCase()).toBe(midnight);
        });

        it('keeps the locale clock under auto', () => {
            const { i18n } = bind({ 'en-GB': { clock: CLOCK } }, makeServices('UTC'));

            expect(i18n.global.d(NOON_UTC, 'clock')).toBe('12:00');
        });

        it('applies the clock to a time style', () => {
            const { i18n } = bind({ 'en-GB': { short: { timeStyle: 'short' } } }, makeServices('UTC', 'h12'));

            expect(i18n.global.d(MIDNIGHT_UTC, 'short').toLowerCase()).toBe('12:00 am');
        });

        it('leaves a format that shows no hour without a clock', () => {
            const services = makeServices('UTC', 'h12');
            const { i18n } = bind({ 'en-GB': { date: { dateStyle: 'short' } } }, services);
            const setDateTimeFormat = vi.spyOn(i18n.global, 'setDateTimeFormat');

            services.changePreferences({ hourCycle: 'h23' });

            expect(setDateTimeFormat).toHaveBeenCalledWith('en-GB', { date: { dateStyle: 'short', timeZone: 'UTC' } });
        });

        it.each([
            ['hourCycle', { hourCycle: 'h12' }, '12:00 am'],
            ['hour12', { hour12: true }, '12:00 am'],
            ['hour12 off', { hour12: false }, '00:00'],
        ] as const)('keeps a clock a format pins with %s', (_, pin, midnight) => {
            const services = makeServices('UTC', 'h12');
            const pinned = { hour: '2-digit', minute: '2-digit', ...pin } as const;
            const { i18n } = bind({ 'en-GB': { pinned } }, services);
            const setDateTimeFormat = vi.spyOn(i18n.global, 'setDateTimeFormat');

            services.changePreferences({ hourCycle: 'h23' });

            expect(setDateTimeFormat).toHaveBeenCalledWith('en-GB', { pinned: { ...pinned, timeZone: 'UTC' } });
            expect(i18n.global.d(MIDNIGHT_UTC, 'pinned').toLowerCase()).toBe(midnight);
        });

        it('lets a call pass its own clock', () => {
            const { i18n } = bind({ 'en-GB': { clock: CLOCK } }, makeServices('UTC', 'h23'));

            expect(i18n.global.d(MIDNIGHT_UTC, { key: 'clock', hourCycle: 'h12' }).toLowerCase()).toBe('12:00 am');
            expect(i18n.global.d(MIDNIGHT_UTC, { key: 'clock', hour12: true }).toLowerCase()).toBe('12:00 am');
        });

        it('reformats on each clock change, back to the locale clock under auto', () => {
            const services = makeServices('UTC');
            const { i18n } = bind({ 'en-GB': { clock: CLOCK } }, services);

            services.changePreferences({ hourCycle: 'h12' });

            expect(i18n.global.d(NOON_UTC, 'clock').toLowerCase()).toBe('12:00 pm');

            services.changePreferences({ hourCycle: 'auto' });

            expect(i18n.global.d(NOON_UTC, 'clock')).toBe('12:00');
        });

        it('reformats a call with its own options after a clock change', () => {
            const services = makeServices('UTC', 'h23');
            const { i18n } = bind({ 'en-GB': { clock: CLOCK } }, services);

            expect(i18n.global.d(MIDNIGHT_UTC, { key: 'clock', timeZone: 'UTC' })).toBe('0:00');

            services.changePreferences({ hourCycle: 'h12' });

            expect(i18n.global.d(MIDNIGHT_UTC, { key: 'clock', timeZone: 'UTC' }).toLowerCase()).toBe('12:00 am');
        });

        it('keeps the zone when the clock changes', () => {
            const services = makeServices('Asia/Tokyo');
            const { i18n } = bind({ 'en-GB': { clock: CLOCK } }, services);

            services.changePreferences({ hourCycle: 'h12' });

            expect(i18n.global.d(NOON_UTC, 'clock').toLowerCase()).toBe('9:00 pm');
        });
    });

    it('leaves the formats alone when neither the zone nor the clock changes', () => {
        const services = makeServices('UTC', 'h23');
        const { i18n } = bind({ 'en-GB': { time: TIME } }, services);
        const setDateTimeFormat = vi.spyOn(i18n.global, 'setDateTimeFormat');

        services.changeZone('UTC');
        services.changePreferences({ numericDate: { order: 'ymd', separator: '-' } });

        expect(setDateTimeFormat).not.toHaveBeenCalled();
    });

    it('stops following both services once unbound', () => {
        const services = makeServices('Asia/Tokyo');
        const { i18n, unbind } = bind({ 'en-GB': { clock: CLOCK } }, services);

        unbind();
        services.changeZone('America/New_York');
        services.changePreferences({ hourCycle: 'h12' });

        expect(services.listeners()).toBe(0);
        expect(i18n.global.d(NOON_UTC, 'clock')).toBe('21:00');
    });
});
