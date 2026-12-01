/**
 * Applying the time-zone and clock preferences to the application's named
 * datetime formats.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { IntlDateTimeFormat, IntlDateTimeFormats } from 'vue-i18n';

import type { HourCyclePreference } from '@sinemacula/foundation/i18n/format-preferences';
import type { FormatPreferencesService } from '@sinemacula/foundation/i18n/format-preferences-service';
import type { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import type { ApplicationI18n } from './application-i18n';

/**
 * The preference services the named formats follow.
 */
export interface DateTimeFormatPreferences {
    /** Resolves the zone the formats render in. */
    readonly timeZone: Pick<TimeZoneService, 'resolved' | 'subscribe'>;

    /** Holds the clock the formats that show an hour use. */
    readonly formatPreferences: Pick<FormatPreferencesService, 'preferences' | 'subscribe'>;
}

/**
 * Format every locale's named datetime formats in the resolved zone and the
 * preferred clock, now and on each change of either, rebuilding from the
 * formats given.
 *
 * @returns a function that stops following the services
 */
export function bindDateTimeFormats(
    composer: ApplicationI18n['global'],
    formats: IntlDateTimeFormats,
    services: DateTimeFormatPreferences,
): () => void {
    let applied: string | null = null;

    /**
     * Reformat every locale, unless the zone and clock are the ones applied.
     */
    const apply = (): void => {
        const zone = services.timeZone.resolved();
        const { hourCycle } = services.formatPreferences.preferences();
        const key = `${zone} ${hourCycle}`;

        if (key === applied) {
            return;
        }

        for (const [locale, format] of Object.entries(formats)) {
            composer.setDateTimeFormat(locale, preferredDateTimeFormat(format, zone, hourCycle));
        }

        applied = key;
    };

    apply();

    const unsubscribes = [services.timeZone.subscribe(apply), services.formatPreferences.subscribe(apply)];

    return () => {
        for (const unsubscribe of unsubscribes) {
            unsubscribe();
        }
    };
}

/**
 * A locale's named formats in the zone and clock, keeping any zone or clock a
 * format pins itself. `hour12` is never written, as it overrides `hourCycle`.
 */
function preferredDateTimeFormat(
    format: IntlDateTimeFormat,
    zone: string,
    hourCycle: HourCyclePreference,
): IntlDateTimeFormat {
    return Object.fromEntries(
        Object.entries(format).map(([key, options]) => {
            const clocked = hourCycle !== 'auto' && showsHour(options) && !pinsClock(options);

            return [key, { ...options, timeZone: options.timeZone ?? zone, ...(clocked ? { hourCycle } : {}) }];
        }),
    );
}

/**
 * Determine whether a format shows an hour.
 */
function showsHour(options: IntlDateTimeFormat[string]): boolean {
    return options.hour !== undefined || options.timeStyle !== undefined;
}

/**
 * Determine whether a format sets its own clock.
 */
function pinsClock(options: IntlDateTimeFormat[string]): boolean {
    return options.hourCycle !== undefined || options.hour12 !== undefined;
}
