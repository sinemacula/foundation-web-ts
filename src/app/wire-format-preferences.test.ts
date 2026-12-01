/**
 * Unit tests for wire-format-preferences.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { I18nError } from '@sinemacula/foundation/i18n/i18n-error';
import { MemoryStorage } from '@sinemacula/foundation/storage/memory-storage';
import { formatPreferences, resetFoundationWebServices } from './services';
import { wireFormatPreferences } from './wire-format-preferences';

describe('wireFormatPreferences', () => {
    afterEach(() => {
        resetFoundationWebServices();
    });

    it('reads the stored preferences and installs the service', () => {
        const storage = new MemoryStorage();

        storage.set('formatPreferences', '{"hourCycle":"h12"}');

        const service = wireFormatPreferences({ storage, onError: () => undefined });

        expect(service.preferences()).toEqual({ hourCycle: 'h12', numericDate: 'auto' });
        expect(formatPreferences()).toBe(service);
    });

    it('reads the stored preferences from the configured storage key', () => {
        const storage = new MemoryStorage();

        storage.set('formatPreferences', '{"hourCycle":"h12"}');
        storage.set('app.formats', '{"hourCycle":"h23"}');

        const service = wireFormatPreferences({ storage, storageKey: 'app.formats', onError: () => undefined });

        expect(service.preferences().hourCycle).toBe('h23');
    });

    it('reports unreadable stored preferences', () => {
        const storage = new MemoryStorage();
        const onError = vi.fn();

        storage.set('formatPreferences', '{');
        wireFormatPreferences({ storage, onError });

        expect(onError).toHaveBeenCalledWith(expect.any(I18nError));
    });
});
