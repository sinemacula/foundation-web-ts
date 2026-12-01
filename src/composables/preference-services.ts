/**
 * Injection keys for the preference services components format with.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { FormatPreferencesService } from '@sinemacula/foundation/i18n/format-preferences-service';
import type { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import type { InjectionKey } from 'vue';

/** Provides the application's format preferences service to its components. */
export const FORMAT_PREFERENCES_SERVICE: InjectionKey<FormatPreferencesService> = Symbol('format-preferences-service');

/** Provides the application's time-zone service to its components. */
export const TIME_ZONE_SERVICE: InjectionKey<TimeZoneService> = Symbol('time-zone-service');
