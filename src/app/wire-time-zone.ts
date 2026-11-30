/**
 * Time-zone wiring for the bootstrap preset.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { KeyValueStorage } from '@sinemacula/foundation/storage/key-value-storage';
import { TimeZoneService } from '@sinemacula/foundation/i18n/time-zone-service';
import { BrowserTimeZoneSource } from '../i18n/browser-time-zone-source';
import { installTimeZone } from './services';

/**
 * Options for {@link wireTimeZone}.
 */
export interface WireTimeZoneOptions {
    /** The storage the preference is read from and persisted to. */
    readonly storage: KeyValueStorage;

    /** The storage key the preference persists under. Default 'timeZone'. */
    readonly storageKey?: string;

    /** The window whose focus prompts a re-read of the device zone. */
    readonly targetWindow: Window;

    /** The document whose visibility prompts a re-read of the device zone. */
    readonly targetDocument: Document;

    /** Receives an unusable stored zone, a failing source, a throwing listener or a failed storage read. */
    readonly onError: (error: unknown) => void;
}

/**
 * Start the time-zone service and install it as the singleton.
 */
export function wireTimeZone(options: WireTimeZoneOptions): TimeZoneService {
    const service = new TimeZoneService({
        storage: options.storage,
        source: new BrowserTimeZoneSource(options.targetWindow, options.targetDocument),
        ...(options.storageKey === undefined ? {} : { storageKey: options.storageKey }),
        onError: options.onError,
    });

    service.start();

    installTimeZone(service);

    return service;
}
