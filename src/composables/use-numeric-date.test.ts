/**
 * Unit tests for use-numeric-date.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';

import type { NumericDatePreference } from '@sinemacula/foundation/i18n/format-preferences';
import { FormatPreferencesService } from '@sinemacula/foundation/i18n/format-preferences-service';
import { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import { MemoryStorage } from '@sinemacula/foundation/storage/memory-storage';
import { createApplicationI18n } from '../i18n/application-i18n';
import { FORMAT_PREFERENCES_SERVICE, TIME_ZONE_SERVICE } from './preference-services';
import { type NumericDates, NumericDateUnavailableError, useNumericDate } from './use-numeric-date';

const MARCH_FOURTH = { year: 2026, month: 3, day: 4 };

/** Late on the fourth of March in UTC, already the fifth in Tokyo. */
const LATE_MARCH_FOURTH_UTC = Date.UTC(2026, 2, 4, 23, 30);

/**
 * Mount a component that uses numeric dates and renders the given text, inside
 * an application providing the preference services.
 */
function mount(render: (dates: NumericDates) => string = () => '', locale = 'en-GB') {
    const preferences = new FormatPreferencesService({ storage: new MemoryStorage() });
    const timeZone = new TimeZoneService({
        storage: new MemoryStorage(),
        source: { timeZone: () => 'UTC', subscribe: () => () => undefined },
    });
    const i18n = createApplicationI18n(locale);
    let dates: NumericDates | undefined;
    const app = createApp({
        setup() {
            const used = useNumericDate();

            dates = used;

            return () => h('span', render(used));
        },
    });
    const host = document.createElement('div');

    timeZone.start();
    app.use(i18n);
    app.provide(FORMAT_PREFERENCES_SERVICE, preferences);
    app.provide(TIME_ZONE_SERVICE, timeZone);
    app.mount(host);

    return { app, host, i18n, preferences, timeZone, dates: dates as NumericDates };
}

describe('useNumericDate', () => {
    it('throws outside an application providing the services', () => {
        expect(() => createApp({}).runWithContext(useNumericDate)).toThrow(
            expect.objectContaining({
                name: 'NumericDateUnavailableError',
                message:
                    'useNumericDate() needs the format-preference and time-zone services, so it must run inside the application.',
            }),
        );
    });

    it.each([
        ['format preferences', TIME_ZONE_SERVICE],
        ['time zone', FORMAT_PREFERENCES_SERVICE],
    ] as const)('throws when only the %s service is missing', (_, provided) => {
        const app = createApp({});

        app.provide(provided, {} as never);

        expect(() => app.runWithContext(useNumericDate)).toThrow(NumericDateUnavailableError);
    });

    it('resolves the shape for the locale under auto', () => {
        const { dates } = mount(undefined, 'en-US');

        expect(dates.shape.value).toMatchObject({ order: 'mdy', literals: ['', '/', '/', ''] });
        expect(dates.format(MARCH_FOURTH)).toBe('3/4/2026');
        expect(dates.parse('3/4/2026')).toEqual(MARCH_FOURTH);
    });

    it('follows the locale and the preference', () => {
        const { dates, i18n, preferences } = mount();

        expect(dates.format(MARCH_FOURTH)).toBe('04/03/2026');

        i18n.global.locale.value = 'en-US';

        expect(dates.format(MARCH_FOURTH)).toBe('3/4/2026');

        preferences.update({ numericDate: { order: 'ymd', separator: '-' } });

        expect(dates.format(MARCH_FOURTH)).toBe('2026-03-04');
        expect(dates.parse('2026-03-04')).toEqual(MARCH_FOURTH);
        expect(dates.parse('3/4/2026')).toBeNull();
    });

    it('re-renders when the locale, preference or zone changes', async () => {
        const { host, i18n, preferences, timeZone } = mount(dates => dates.format(LATE_MARCH_FOURTH_UTC));

        expect(host.textContent).toBe('04/03/2026');

        i18n.global.locale.value = 'en-US';
        await nextTick();

        expect(host.textContent).toBe('3/4/2026');

        preferences.update({ numericDate: { order: 'dmy', separator: '.' } });
        await nextTick();

        expect(host.textContent).toBe('04.03.2026');

        timeZone.setPreference('Asia/Tokyo');
        await nextTick();

        expect(host.textContent).toBe('05.03.2026');
    });

    it('reduces an instant in the resolved zone unless the call passes one', () => {
        const { dates, timeZone } = mount();

        expect(dates.format(LATE_MARCH_FOURTH_UTC)).toBe('04/03/2026');
        expect(dates.format(new Date(LATE_MARCH_FOURTH_UTC), { timeZone: 'Asia/Tokyo' })).toBe('05/03/2026');

        timeZone.setPreference('Asia/Tokyo');

        expect(dates.format(LATE_MARCH_FOURTH_UTC)).toBe('05/03/2026');
        expect(dates.format(LATE_MARCH_FOURTH_UTC, { timeZone: 'UTC' })).toBe('04/03/2026');
    });

    it('does not re-render a calendar date when only the zone changes', async () => {
        const render = vi.fn((dates: NumericDates) => dates.format(MARCH_FOURTH));
        const { timeZone } = mount(render);

        timeZone.setPreference('Asia/Tokyo');
        await nextTick();

        expect(render).toHaveBeenCalledOnce();
    });

    it('holds the shape and zone of a snapshot through later changes', () => {
        const { dates, i18n, preferences, timeZone } = mount();
        const snapshot = dates.snapshot();

        i18n.global.locale.value = 'en-US';
        preferences.update({ numericDate: { order: 'ymd', separator: '-' } });
        timeZone.setPreference('Asia/Tokyo');

        expect(dates.format(LATE_MARCH_FOURTH_UTC)).toBe('2026-03-05');
        expect(snapshot.shape.order).toBe('dmy');
        expect(snapshot.format(LATE_MARCH_FOURTH_UTC)).toBe('04/03/2026');
        expect(snapshot.format(LATE_MARCH_FOURTH_UTC, { timeZone: 'Asia/Tokyo' })).toBe('05/03/2026');
        expect(snapshot.format(MARCH_FOURTH)).toBe('04/03/2026');
        expect(snapshot.parse('4/3/2026')).toEqual(MARCH_FOURTH);
    });

    it.each([
        'auto',
        ...(['mdy', 'dmy', 'ymd'] as const).flatMap(order =>
            (['/', '.', '-'] as const).map(separator => ({ order, separator })),
        ),
    ] as NumericDatePreference[])('round-trips a date under %j', numericDate => {
        const { dates, preferences } = mount();
        const leapDay = { year: 2024, month: 2, day: 29 };

        preferences.update({ numericDate });

        expect(dates.parse(dates.format(leapDay))).toEqual(leapDay);
        expect(dates.parse(dates.format(MARCH_FOURTH))).toEqual(MARCH_FOURTH);
    });

    it('unsubscribes from both services when the component unmounts', () => {
        const removed = vi.fn();
        const subscribePreferences = FormatPreferencesService.prototype.subscribe;
        const subscribeTimeZone = TimeZoneService.prototype.subscribe;

        vi.spyOn(FormatPreferencesService.prototype, 'subscribe').mockImplementation(function (
            this: FormatPreferencesService,
            listener,
        ) {
            const unsubscribe = subscribePreferences.call(this, listener);

            return () => {
                unsubscribe();
                removed('format-preferences');
            };
        });
        vi.spyOn(TimeZoneService.prototype, 'subscribe').mockImplementation(function (this: TimeZoneService, listener) {
            const unsubscribe = subscribeTimeZone.call(this, listener);

            return () => {
                unsubscribe();
                removed('time-zone');
            };
        });

        const { app } = mount();

        expect(removed).not.toHaveBeenCalled();

        app.unmount();

        expect(removed.mock.calls).toEqual([['format-preferences'], ['time-zone']]);

        vi.restoreAllMocks();
    });
});
