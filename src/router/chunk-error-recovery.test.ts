/**
 * Unit tests for chunk-error-recovery.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import type { RouteLocationNormalized, RouteRecordRaw, Router, RouterHistory } from 'vue-router';
import { createMemoryHistory, createRouter, createWebHashHistory, createWebHistory } from 'vue-router';

import { MemoryStorage } from '@sinemacula/foundation/storage/memory-storage';
import {
    type ChunkErrorRecoveryOptions,
    createChunkErrorRecovery,
    isChunkLoadError,
    tabRecoveryStorage,
} from './chunk-error-recovery';

const EmptyComponent = defineComponent({ render: () => null });

/** Build the error a browser throws when a lazy route chunk fails to load. */
function chunkImportError(): TypeError {
    return new TypeError('Failed to fetch dynamically imported module: http://example.com/assets/broken.js');
}

/** Build a router whose `/broken` route lazy-loads via the given loader. */
function buildRouter(brokenLoader: () => Promise<never>): Router {
    const routes: RouteRecordRaw[] = [
        { path: '/', component: EmptyComponent },
        { path: '/broken', component: brokenLoader },
    ];

    return createRouter({ history: createMemoryHistory(), routes });
}

/** Recover every router error, recording the ones recovery declines with their target path. */
function recoverErrors(options: ChunkErrorRecoveryOptions): [unknown, string][] {
    const recover = createChunkErrorRecovery(options);
    const declined: [unknown, string][] = [];

    options.router.onError((error: unknown, to: RouteLocationNormalized) => {
        if (!recover(error, to.fullPath)) {
            declined.push([error, to.fullPath]);
        }
    });

    return declined;
}

/** Navigate to `/broken`, swallowing the router's own rejection. */
async function navigateToBroken(router: Router): Promise<void> {
    await router.push('/broken').catch(() => {
        // The push rejects too; only the error handler is under test.
    });
}

describe('createChunkErrorRecovery', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('reloads at the target path on the first chunk-load failure and stamps the recovery window', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const storage = new MemoryStorage();
        const reload = vi.fn();

        const declined = recoverErrors({ router, storage, reload, clock: () => 1_000, windowMs: 60_000 });
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledWith('/broken');
        expect(storage.get('chunk-recovery.reloaded-at')).toBe('1000');
        expect(declined).toStrictEqual([]);
    });

    it('declines without reloading when the same path fails again inside the window', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const storage = new MemoryStorage();
        const reload = vi.fn();
        let now = 1_000;

        const declined = recoverErrors({ router, storage, reload, clock: () => now, windowMs: 60_000 });
        await navigateToBroken(router);

        now += 30_000;
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledTimes(1);
        expect(declined).toStrictEqual([[expect.any(TypeError), '/broken']]);
    });

    it('reloads again once the recovery window has elapsed', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const storage = new MemoryStorage();
        const reload = vi.fn();
        let now = 1_000;

        recoverErrors({ router, storage, reload, clock: () => now, windowMs: 60_000 });
        await navigateToBroken(router);

        now += 60_000;
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledTimes(2);
        expect(storage.get('chunk-recovery.reloaded-at')).toBe('61000');
    });

    it('declines without reloading when the router error is not a chunk-load failure', async () => {
        const failure = new Error('exploded while parsing props');
        const router = buildRouter(() => Promise.reject(failure));
        const storage = new MemoryStorage();
        const reload = vi.fn();

        const declined = recoverErrors({ router, storage, reload, clock: () => 1_000 });
        await navigateToBroken(router);

        expect(reload).not.toHaveBeenCalled();
        expect(storage.get('chunk-recovery.reloaded-at')).toBeNull();
        expect(declined).toStrictEqual([[failure, '/broken']]);
    });

    it('uses the default window of sixty seconds when none is provided', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const storage = new MemoryStorage();
        const reload = vi.fn();
        let now = 0;

        const declined = recoverErrors({ router, storage, reload, clock: () => now });
        await navigateToBroken(router);

        now += 59_999;
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledTimes(1);
        expect(declined).toHaveLength(1);

        now += 1;
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('uses Date.now as the default clock when none is provided', async () => {
        vi.useFakeTimers();
        vi.setSystemTime(5_000);

        try {
            const router = buildRouter(() => Promise.reject(chunkImportError()));
            const storage = new MemoryStorage();
            const reload = vi.fn();

            recoverErrors({ router, storage, reload });
            await navigateToBroken(router);

            expect(storage.get('chunk-recovery.reloaded-at')).toBe('5000');
        } finally {
            vi.useRealTimers();
        }
    });

    it('gives each tab its own reload, keyed to the tab storage', async () => {
        const firstTab = buildRouter(() => Promise.reject(chunkImportError()));
        const secondTab = buildRouter(() => Promise.reject(chunkImportError()));
        const firstReload = vi.fn();
        const secondReload = vi.fn();

        recoverErrors({ router: firstTab, storage: new MemoryStorage(), reload: firstReload, clock: () => 1_000 });
        recoverErrors({ router: secondTab, storage: new MemoryStorage(), reload: secondReload, clock: () => 2_000 });

        await navigateToBroken(firstTab);
        await navigateToBroken(secondTab);

        expect(firstReload).toHaveBeenCalledTimes(1);
        expect(secondReload).toHaveBeenCalledTimes(1);
    });

    it('reloads at most once in the window across different paths and queries', async () => {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: [
                { path: '/', component: EmptyComponent },
                { path: '/broken', component: () => Promise.reject(chunkImportError()) },
                { path: '/other', component: () => Promise.reject(chunkImportError()) },
            ],
        });
        const reload = vi.fn();

        const declined = recoverErrors({ router, storage: new MemoryStorage(), reload, clock: () => 1_000 });

        await router.push('/broken?page=1').catch(() => undefined);
        await router.push('/broken?page=2').catch(() => undefined);
        await router.push('/other').catch(() => undefined);

        expect(reload).toHaveBeenCalledTimes(1);
        expect(declined.map(([, path]) => path)).toStrictEqual(['/broken?page=2', '/other']);
    });

    it.each([
        ['a stamp later than the clock', '5000'],
        ['an unreadable stamp', 'not-a-time'],
    ])('reloads despite %s', async (_label, stamp) => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const storage = new MemoryStorage();
        const reload = vi.fn();

        storage.set('chunk-recovery.reloaded-at', stamp);
        recoverErrors({ router, storage, reload, clock: () => 1_000 });
        await navigateToBroken(router);

        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('declines instead of reloading when there is no tab storage', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const reload = vi.fn();

        const declined = recoverErrors({ router, storage: null, reload, clock: () => 1_000 });
        await navigateToBroken(router);

        expect(reload).not.toHaveBeenCalled();
        expect(declined).toStrictEqual([[expect.any(TypeError), '/broken']]);
    });

    it('declines instead of reloading when the stamp cannot be stored', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const reload = vi.fn();
        const storage = { get: () => null, set: () => undefined, remove: () => undefined };

        const declined = recoverErrors({ router, storage, reload, clock: () => 1_000 });
        await navigateToBroken(router);

        expect(reload).not.toHaveBeenCalled();
        expect(declined).toHaveLength(1);
    });

    it('returns exactly false for an error it declines, never throwing', () => {
        const recover = createChunkErrorRecovery({
            router: buildRouter(() => Promise.reject(chunkImportError())),
            storage: {
                get: () => {
                    throw new Error('storage down');
                },
                set: () => undefined,
                remove: () => undefined,
            },
            reload: vi.fn(),
        });

        expect(recover(chunkImportError(), '/broken')).toBe(false);
        expect(recover(new Error('unrelated'), '/broken')).toBe(false);
    });

    it('declines when the storage throws', async () => {
        const router = buildRouter(() => Promise.reject(chunkImportError()));
        const reload = vi.fn();
        const storage = {
            get: () => {
                throw new Error('storage down');
            },
            set: () => undefined,
            remove: () => undefined,
        };

        const declined = recoverErrors({ router, storage, reload, clock: () => 1_000 });
        await navigateToBroken(router);

        expect(reload).not.toHaveBeenCalled();
        expect(declined).toHaveLength(1);
    });

    it('declines when the reload throws, leaving the stamp recorded', async () => {
        const failure = chunkImportError();
        const router = buildRouter(() => Promise.reject(failure));
        const storage = new MemoryStorage();

        const declined = recoverErrors({
            router,
            storage,
            reload: () => {
                throw new Error('navigation blocked');
            },
            clock: () => 1_000,
        });

        await expect(router.push('/broken')).rejects.toBe(failure);
        expect(declined).toStrictEqual([[failure, '/broken']]);
        expect(storage.get('chunk-recovery.reloaded-at')).toBe('1000');
    });

    describe('default reload', () => {
        /**
         * Stub the global location at `href`, recording assigns and reloads.
         */
        function stubLocation(href: string): string[] {
            const calls: string[] = [];

            vi.stubGlobal('location', {
                href,
                assign: (url: string) => calls.push(`assign ${url}`),
                reload: () => calls.push('reload'),
            });

            return calls;
        }

        /** Build a router over `history` whose `/broken` route fails to load. */
        function routerOver(history: RouterHistory): Router {
            return createRouter({
                history,
                routes: [
                    { path: '/', component: EmptyComponent },
                    { path: '/broken', component: () => Promise.reject(chunkImportError()) },
                ],
            });
        }

        it('loads the target URL under the router base', async () => {
            const router = routerOver(createWebHistory('/app/'));
            const calls = stubLocation('https://app.test/app/');

            recoverErrors({ router, storage: new MemoryStorage(), clock: () => 1_000 });
            await navigateToBroken(router);

            expect(calls).toStrictEqual(['assign https://app.test/app/broken']);
        });

        it('loads then reloads a hash-history target, which only changes the fragment', async () => {
            const router = routerOver(createWebHashHistory('/console/'));
            const calls = stubLocation('https://app.test/console/#/');

            recoverErrors({ router, storage: new MemoryStorage(), clock: () => 1_000 });
            await navigateToBroken(router);

            expect(calls).toStrictEqual(['assign https://app.test/console/#/broken', 'reload']);
        });

        it('only loads a target without a fragment that equals the current URL', async () => {
            const router = routerOver(createWebHistory('/app/'));
            const calls = stubLocation('https://app.test/app/broken');

            recoverErrors({ router, storage: new MemoryStorage(), clock: () => 1_000 });
            await navigateToBroken(router);

            expect(calls).toStrictEqual(['assign https://app.test/app/broken']);
        });

        it.each([
            ['path', 'https://app.test/app/other'],
            ['query', 'https://app.test/app/broken?tab=1'],
        ])('only loads a target with a fragment whose %s differs from the current URL', async (_part, current) => {
            const router = routerOver(createWebHistory('/app/'));
            const calls = stubLocation(current);

            recoverErrors({ router, storage: new MemoryStorage(), clock: () => 1_000 });
            await router.push('/broken#section').catch(() => undefined);

            expect(calls).toStrictEqual(['assign https://app.test/app/broken#section']);
        });
    });
});

describe('tabRecoveryStorage', () => {
    it('stores through the window session storage', () => {
        const values = new Map<string, string>();
        const sessionStorage = {
            getItem: (key: string) => values.get(key) ?? null,
            setItem: (key: string, value: string) => values.set(key, value),
        };

        tabRecoveryStorage({ sessionStorage } as unknown as Window)?.set('key', 'value');

        expect(values.get('key')).toBe('value');
    });

    it('returns null when the browser refuses session storage access', () => {
        const targetWindow = {
            get sessionStorage(): Storage {
                throw new DOMException('denied', 'SecurityError');
            },
        } as unknown as Window;

        expect(tabRecoveryStorage(targetWindow)).toBeNull();
    });
});

describe('isChunkLoadError', () => {
    it.each([
        'Failed to fetch dynamically imported module: /assets/chunk.js',
        'Error loading dynamically imported module',
        'Importing a module script failed',
        'Unable to preload CSS for /assets/users-view.css',
    ])('matches "%s"', message => {
        expect(isChunkLoadError(new Error(message))).toBe(true);
    });

    it('returns false for an unrelated error message', () => {
        expect(isChunkLoadError(new Error('exploded while parsing props'))).toBe(false);
    });

    it('returns false for non-Error values', () => {
        expect(isChunkLoadError('failed to fetch dynamically imported module')).toBe(false);
        expect(isChunkLoadError({ message: 'failed to fetch dynamically imported module' })).toBe(false);
        expect(isChunkLoadError(null)).toBe(false);
        expect(isChunkLoadError(undefined)).toBe(false);
    });
});
