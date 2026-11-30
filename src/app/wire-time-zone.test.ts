/**
 * Unit tests for wire-time-zone.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { I18nError } from '@sinemacula/foundation/i18n/i18n-error';
import { MemoryStorage } from '@sinemacula/foundation/storage/memory-storage';
import { resetFoundationWebServices, timeZone } from './services';
import type { WireTimeZoneOptions } from './wire-time-zone';
import { wireTimeZone } from './wire-time-zone';

/** Build wiring options over fresh fakes, with the given overrides applied. */
function baseOptions(overrides: Partial<WireTimeZoneOptions> = {}): WireTimeZoneOptions {
    return {
        storage: new MemoryStorage(),
        targetWindow: new EventTarget() as Window,
        targetDocument: document.implementation.createHTMLDocument('t'),
        onError: () => undefined,
        ...overrides,
    };
}

describe('wireTimeZone', () => {
    afterEach(() => {
        resetFoundationWebServices();
    });

    it('resolves the stored preference and installs the service', () => {
        const storage = new MemoryStorage();

        storage.set('timeZone', 'Asia/Tokyo');

        const service = wireTimeZone(baseOptions({ storage }));

        expect(service.preference()).toBe('Asia/Tokyo');
        expect(service.resolved()).toBe('Asia/Tokyo');
        expect(timeZone()).toBe(service);
    });

    it('reads the stored preference from the configured storage key', () => {
        const storage = new MemoryStorage();

        storage.set('timeZone', 'Asia/Tokyo');
        storage.set('app.timeZone', 'Europe/Paris');

        expect(wireTimeZone(baseOptions({ storage, storageKey: 'app.timeZone' })).preference()).toBe('Europe/Paris');
    });

    it('resolves the device zone under the system preference', () => {
        expect(wireTimeZone(baseOptions()).resolved()).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone);
    });

    it('re-reads the device zone when the window regains focus', () => {
        const targetWindow = new EventTarget() as Window;
        const service = wireTimeZone(baseOptions({ targetWindow }));
        const listener = vi.fn();

        service.subscribe(listener);
        vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValueOnce({
            ...new Intl.DateTimeFormat().resolvedOptions(),
            timeZone: 'Pacific/Auckland',
        });
        targetWindow.dispatchEvent(new Event('focus'));

        expect(listener).toHaveBeenCalledWith('Pacific/Auckland', 'system');
    });

    it('reports a stored zone the runtime cannot use', () => {
        const storage = new MemoryStorage();
        const onError = vi.fn();

        storage.set('timeZone', 'Not/AZone');
        wireTimeZone(baseOptions({ storage, onError }));

        expect(onError).toHaveBeenCalledWith(expect.any(I18nError));
    });
});
