/**
 * Format-preference wiring for the bootstrap preset.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { FormatPreferencesService } from '@sinemacula/foundation/i18n/format-preferences-service';
import type { KeyValueStorage } from '@sinemacula/foundation/storage/key-value-storage';
import { installFormatPreferences } from './services';

/**
 * Options for {@link wireFormatPreferences}.
 */
export interface WireFormatPreferencesOptions {
    /** The storage the preferences are read from and persisted to. */
    readonly storage: KeyValueStorage;

    /** The storage key the preferences persist under. Default 'formatPreferences'. */
    readonly storageKey?: string;

    /** Receives a failed storage read, unreadable stored preferences or a throwing listener. */
    readonly onError: (error: unknown) => void;
}

/**
 * Read the format preferences and install the service as the singleton.
 */
export function wireFormatPreferences(options: WireFormatPreferencesOptions): FormatPreferencesService {
    const service = new FormatPreferencesService({
        storage: options.storage,
        ...(options.storageKey === undefined ? {} : { storageKey: options.storageKey }),
        onError: options.onError,
    });

    installFormatPreferences(service);

    return service;
}
