/**
 * Unit tests for wire-chunk-recovery.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, createWebHistory, type Router } from 'vue-router';

import { MemoryStorage } from '@sinemacula/foundation/storage/memory-storage';
import { wireChunkRecovery } from './wire-chunk-recovery';

/** Build the error a browser throws when a lazy route chunk fails to load. */
function chunkImportError(): TypeError {
    return new TypeError('Failed to fetch dynamically imported module: http://example.com/assets/broken.js');
}

/** Build a router with no routes; recovery only resolves URLs through it. */
function buildRouter(): Router {
    return createRouter({ history: createMemoryHistory(), routes: [] });
}

describe('wireChunkRecovery', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('creates recovery by default that reloads on the first chunk-load failure', () => {
        const storage = new MemoryStorage();
        const reload = vi.fn();
        const recover = wireChunkRecovery({ router: buildRouter(), storage, reload, clock: () => 1_000 });

        expect(recover?.(chunkImportError(), '/broken')).toBe(true);
        expect(reload).toHaveBeenCalledWith('/broken');
        expect(storage.get('chunk-recovery.reloaded-at')).toBe('1000');
    });

    it('returns null when disabled', () => {
        expect(wireChunkRecovery({ router: buildRouter(), storage: new MemoryStorage(), enabled: false })).toBeNull();
    });

    it('creates recovery when enabled explicitly', () => {
        const reload = vi.fn();
        const recover = wireChunkRecovery({
            router: buildRouter(),
            storage: new MemoryStorage(),
            enabled: true,
            reload,
            clock: () => 1_000,
        });

        expect(recover?.(chunkImportError(), '/broken')).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('threads the clock and recovery window through to the reload-loop guard', () => {
        const storage = new MemoryStorage();
        const reload = vi.fn();
        let now = 1_000;
        const recover = wireChunkRecovery({
            router: buildRouter(),
            storage,
            reload,
            clock: () => now,
            windowMs: 5_000,
        });

        expect(recover?.(chunkImportError(), '/broken')).toBe(true);

        now += 4_999;

        expect(recover?.(chunkImportError(), '/broken')).toBe(false);

        now += 1;

        expect(recover?.(chunkImportError(), '/broken')).toBe(true);
        expect(reload).toHaveBeenCalledTimes(2);
        expect(storage.get('chunk-recovery.reloaded-at')).toBe('6000');
    });

    it('declines non-chunk errors and reloads through the document by default', () => {
        const router = createRouter({ history: createWebHistory('/app/'), routes: [] });
        const storage = new MemoryStorage();
        const recover = wireChunkRecovery({ router, storage });
        const assign = vi.fn();

        vi.stubGlobal('location', { href: 'https://app.test/app/', assign, reload: vi.fn() });

        expect(recover?.(new Error('exploded while parsing props'), '/broken')).toBe(false);
        expect(storage.get('chunk-recovery.reloaded-at')).toBeNull();
        expect(recover?.(chunkImportError(), '/broken')).toBe(true);
        expect(assign).toHaveBeenCalledWith('https://app.test/app/broken');
    });
});
