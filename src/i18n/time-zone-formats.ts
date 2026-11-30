/**
 * Applying the resolved time zone to the application's named datetime formats.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { IntlDateTimeFormat, IntlDateTimeFormats } from 'vue-i18n';

import type { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import type { ApplicationI18n } from './application-i18n';

/**
 * Format every locale's named datetime formats in the service's resolved zone,
 * now and on each change of it, rebuilding from the formats given.
 *
 * @returns a function that stops following the service
 */
export function bindTimeZoneFormats(
    composer: ApplicationI18n['global'],
    formats: IntlDateTimeFormats,
    service: Pick<TimeZoneService, 'resolved' | 'subscribe'>,
): () => void {
    let applied: string | null = null;

    /**
     * Reformat every locale in the zone, unless it is the one applied.
     */
    const apply = (zone: string): void => {
        if (zone === applied) {
            return;
        }

        applied = zone;

        for (const [locale, format] of Object.entries(formats)) {
            composer.setDateTimeFormat(locale, zonedDateTimeFormat(format, zone));
        }
    };

    apply(service.resolved());

    return service.subscribe(apply);
}

/**
 * A locale's named formats in the zone, keeping any zone a format pins itself.
 */
function zonedDateTimeFormat(format: IntlDateTimeFormat, zone: string): IntlDateTimeFormat {
    return Object.fromEntries(
        Object.entries(format).map(([key, options]) => [key, { ...options, timeZone: options.timeZone ?? zone }]),
    );
}
