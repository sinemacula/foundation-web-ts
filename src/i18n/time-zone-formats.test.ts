/**
 * Unit tests for time-zone-formats.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import type { IntlDateTimeFormats } from 'vue-i18n';

import type { TimeZoneListener } from '@sinemacula/foundation/i18n/time-zone-service';
import { createApplicationI18n } from './application-i18n';
import { bindTimeZoneFormats } from './time-zone-formats';

/** Noon UTC on the first of January. */
const NOON_UTC = new Date(Date.UTC(2026, 0, 1, 12, 0));

const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;

/** A time-zone service stand-in the test moves between zones. */
interface FakeService {
    /**
     * The zone the service resolves to.
     */
    resolved(): string;

    /**
     * Register a listener for zone changes.
     */
    subscribe(listener: TimeZoneListener): () => void;

    /**
     * Notify the listeners of a change to the zone.
     */
    change(zone: string, preference?: string): void;

    /**
     * How many listeners are registered.
     */
    listeners(): number;
}

/** Build a service stand-in resolving to the zone. */
function makeService(zone: string): FakeService {
    const listeners = new Set<TimeZoneListener>();
    let resolved = zone;

    return {
        resolved: () => resolved,
        subscribe(listener) {
            listeners.add(listener);

            return () => {
                listeners.delete(listener);
            };
        },
        change(next, preference = next) {
            resolved = next;

            for (const listener of listeners) {
                listener(next, preference);
            }
        },
        listeners: () => listeners.size,
    };
}

/** Build an i18n instance over the formats, bound to the service. */
function bind(formats: IntlDateTimeFormats, service: FakeService) {
    const i18n = createApplicationI18n('en-GB', { datetime: formats });
    const unbind = bindTimeZoneFormats(i18n.global, formats, service);

    return { i18n, unbind };
}

describe('bindTimeZoneFormats', () => {
    it('formats every locale in the resolved zone straight away', () => {
        const { i18n } = bind({ 'en-GB': { time: TIME }, 'fr-FR': { time: TIME } }, makeService('Asia/Tokyo'));

        expect(i18n.global.d(NOON_UTC, 'time')).toBe('21:00');
        expect(i18n.global.d(NOON_UTC, 'time', 'fr-FR')).toBe('21:00');
    });

    it('reformats on each zone change, rebuilding from the formats given', () => {
        const formats = { 'en-GB': { time: TIME } };
        const service = makeService('Asia/Tokyo');
        const { i18n } = bind(formats, service);

        service.change('America/New_York');

        expect(i18n.global.d(NOON_UTC, 'time')).toBe('07:00');

        service.change('UTC');

        expect(i18n.global.d(NOON_UTC, 'time')).toBe('12:00');
        expect(formats).toEqual({ 'en-GB': { time: TIME } });
    });

    it('keeps a zone a format pins itself', () => {
        const service = makeService('Asia/Tokyo');
        const { i18n } = bind({ 'en-GB': { time: TIME, utcTime: { ...TIME, timeZone: 'UTC' } } }, service);

        service.change('America/New_York');

        expect(i18n.global.d(NOON_UTC, 'utcTime')).toBe('12:00');
        expect(i18n.global.d(NOON_UTC, 'time')).toBe('07:00');
    });

    it('lets a call pass its own zone', () => {
        const { i18n } = bind({ 'en-GB': { time: TIME } }, makeService('Asia/Tokyo'));

        expect(i18n.global.d(NOON_UTC, { key: 'time', timeZone: 'America/New_York' })).toBe('07:00');
    });

    it('formats a locale without formats of its own through the zoned fallback', () => {
        const { i18n } = bind({ 'en-GB': { time: TIME } }, makeService('Asia/Tokyo'));

        i18n.global.locale.value = 'fr-FR';

        expect(i18n.global.d(NOON_UTC, 'time')).toBe('21:00');
    });

    it('leaves the formats alone when only the preference changes', () => {
        const service = makeService('UTC');
        const { i18n } = bind({ 'en-GB': { time: TIME } }, service);
        const setDateTimeFormat = vi.spyOn(i18n.global, 'setDateTimeFormat');

        service.change('UTC', 'system');

        expect(setDateTimeFormat).not.toHaveBeenCalled();
    });

    it('stops following the service once unbound', () => {
        const service = makeService('Asia/Tokyo');
        const { i18n, unbind } = bind({ 'en-GB': { time: TIME } }, service);

        unbind();
        service.change('America/New_York');

        expect(service.listeners()).toBe(0);
        expect(i18n.global.d(NOON_UTC, 'time')).toBe('21:00');
    });
});
