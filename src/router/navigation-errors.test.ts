/**
 * Unit tests for navigation-errors.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { createMemoryHistory, createRouter, isNavigationFailure, NavigationFailureType, type Router } from 'vue-router';

import type { IncidentReport } from '../reporting/incident-report';
import type { ChunkErrorRecovery } from './chunk-error-recovery';
import { installNavigationErrorHandling, type NavigationErrorHandling } from './navigation-errors';

const EmptyComponent = defineComponent({ render: () => null });

/** A router whose `/broken` guard throws `failure` and whose `/blocked` guard aborts. */
function buildRouter(failure: unknown, slow?: Promise<unknown>): Router {
    return createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: EmptyComponent },
            { path: '/other', component: EmptyComponent },
            {
                path: '/broken',
                component: EmptyComponent,
                beforeEnter: () => {
                    throw failure;
                },
            },
            { path: '/blocked', component: EmptyComponent, beforeEnter: [() => false] },
            {
                path: '/slow',
                component: EmptyComponent,
                beforeEnter: async () => {
                    await slow;
                },
            },
        ],
    });
}

/** An incident report numbering its references. */
function numberedReport(): IncidentReport & ReturnType<typeof vi.fn> {
    let count = 0;

    return vi.fn(() => `REF-${++count}`);
}

/** Installed handling and the report it sends to. */
interface Installed {
    /** The installed handling. */
    readonly handling: NavigationErrorHandling;

    /** The report declined errors are sent to. */
    readonly report: ReturnType<typeof numberedReport>;
}

/** Install handling with the given recovery, returning it and its report. */
function install(router: Router, recover: ChunkErrorRecovery | null = null): Installed {
    const report = numberedReport();

    return { handling: installNavigationErrorHandling({ router, report, recover }), report };
}

/** Whether the promise has settled after pending microtasks and timers run. */
async function hasSettled(promise: Promise<unknown>): Promise<boolean> {
    let settled = false;

    void promise.then(() => {
        settled = true;
    });
    await new Promise(resolve => setTimeout(resolve, 0));

    return settled;
}

describe('installNavigationErrorHandling', () => {
    it('reports a guard error from a page once and exposes it while the page stays', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling, report } = install(router);

        await router.push('/');
        await expect(router.push('/broken')).rejects.toBe(failure);

        expect(report).toHaveBeenCalledExactlyOnceWith(failure, { source: 'router', path: '/broken' });
        expect(handling.errors.latest.value).toStrictEqual({ error: failure, reference: 'REF-1', path: '/broken' });
        expect(Object.isFrozen(handling.errors.latest.value)).toBe(true);
        expect(handling.errors.initial.value).toBeNull();
        expect(router.currentRoute.value.path).toBe('/');
    });

    it('exposes the failure of a first navigation, which left no page, and settles the first navigation', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling } = install(router);

        await router.push('/broken').catch(() => undefined);

        expect(handling.errors.initial.value).toStrictEqual({ error: failure, reference: 'REF-1' });
        expect(Object.isFrozen(handling.errors.initial.value)).toBe(true);
        expect(handling.errors.latest.value).toBeNull();
        await expect(handling.firstNavigation).resolves.toBeNull();
    });

    it('clears both errors on the next successful navigation', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling } = install(router);

        await router.push('/broken').catch(() => undefined);
        await router.push('/');
        await router.push('/broken').catch(() => undefined);

        expect(handling.errors.latest.value).not.toBeNull();

        await router.push('/other');

        expect(handling.errors.latest.value).toBeNull();
        expect(handling.errors.initial.value).toBeNull();
    });

    it('settles the first navigation once a page shows', async () => {
        const router = buildRouter(new Error('unused'));
        const { handling } = install(router);

        expect(await hasSettled(handling.firstNavigation)).toBe(false);

        await router.push('/');

        await expect(handling.firstNavigation).resolves.toBeNull();
    });

    it('resolves the failure of an aborted first navigation without reporting it', async () => {
        const router = buildRouter(new Error('unused'));
        const { handling, report } = install(router);

        await router.push('/blocked');

        const aborted = await handling.firstNavigation;

        expect(isNavigationFailure(aborted, NavigationFailureType.aborted)).toBe(true);
        expect(report).not.toHaveBeenCalled();
        expect(handling.errors.initial.value).toBeNull();
    });

    it('waits for the navigation that replaced a cancelled first navigation', async () => {
        /** Lets the slow guard continue. */
        let release: (value?: unknown) => void = () => undefined;
        const slow = new Promise(resolve => {
            release = resolve;
        });
        const router = buildRouter(new Error('unused'), slow);
        const { handling } = install(router);

        const first = router.push('/slow');
        const second = router.push('/other');

        release();
        await Promise.all([first, second]);

        expect(isNavigationFailure(await first, NavigationFailureType.cancelled)).toBe(true);
        await expect(handling.firstNavigation).resolves.toBeNull();
    });

    it('waits past a cancelled first navigation until the replacing one aborts', async () => {
        /** Lets the slow guard continue. */
        let release: (value?: unknown) => void = () => undefined;
        const slow = new Promise(resolve => {
            release = resolve;
        });
        const router = buildRouter(new Error('unused'), slow);
        const { handling } = install(router);

        const first = router.push('/slow');

        expect(await hasSettled(handling.firstNavigation)).toBe(false);

        const second = router.push('/blocked');

        release();
        await Promise.all([first, second]);

        expect(isNavigationFailure(await handling.firstNavigation, NavigationFailureType.aborted)).toBe(true);
    });

    it('treats aborted and duplicate navigations from a page as no errors', async () => {
        const router = buildRouter(new Error('unused'));
        const { handling, report } = install(router);

        await router.push('/');
        await router.push('/blocked');
        await router.push('/');

        expect(report).not.toHaveBeenCalled();
        expect(handling.errors.latest.value).toBeNull();
        await expect(handling.firstNavigation).resolves.toBeNull();
    });

    it('leaves an error recovery takes over unreported and unexposed', async () => {
        const failure = new Error('chunk failed');
        const router = buildRouter(failure);
        const recover = vi.fn(() => true);
        const { handling, report } = install(router, recover);

        await router.push('/broken').catch(() => undefined);

        expect(recover).toHaveBeenCalledWith(failure, '/broken');
        expect(report).not.toHaveBeenCalled();
        expect(handling.errors.initial.value).toBeNull();
        expect(handling.isHandled(failure)).toBe(true);
        await expect(handling.firstNavigation).resolves.toBeNull();
    });

    it('reports an error recovery declines', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling, report } = install(router, () => false);

        await router.push('/broken').catch(() => undefined);

        expect(report).toHaveBeenCalledOnce();
        expect(handling.errors.initial.value?.reference).toBe('REF-1');
    });

    it('marks a reported error handled for one later delivery', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling } = install(router);

        await router.push('/broken').catch(() => undefined);

        expect(handling.isHandled(failure)).toBe(true);
        expect(handling.isHandled(failure)).toBe(false);
        expect(handling.isHandled(new Error('other'))).toBe(false);
    });

    it('reports each failed navigation under its own reference, even with the same error', async () => {
        const failure = new Error('guard threw');
        const router = buildRouter(failure);
        const { handling, report } = install(router);

        await router.push('/');
        await router.push('/broken').catch(() => undefined);
        await router.push('/broken').catch(() => undefined);

        expect(report).toHaveBeenCalledTimes(2);
        expect(handling.errors.latest.value?.reference).toBe('REF-2');
    });

    it('reports a thrown null without remembering it', async () => {
        const router = buildRouter(null);
        const { handling, report } = install(router);

        await router.push('/broken').catch(() => undefined);

        expect(report).toHaveBeenCalledWith(null, { source: 'router', path: '/broken' });
        expect(handling.isHandled(null)).toBe(false);
    });

    it('remembers a thrown function but not a thrown primitive', async () => {
        /** A function thrown as the error. */
        const thrownFunction = (): void => undefined;
        const functionRouter = buildRouter(thrownFunction);
        const primitiveRouter = buildRouter('guard threw');
        const functionHandling = install(functionRouter).handling;
        const primitiveHandling = install(primitiveRouter);

        await functionRouter.push('/broken').catch(() => undefined);
        await primitiveRouter.push('/broken').catch(() => undefined);

        expect(functionHandling.isHandled(thrownFunction)).toBe(true);
        expect(primitiveHandling.handling.isHandled('guard threw')).toBe(false);
        expect(primitiveHandling.report).toHaveBeenCalledOnce();
    });

    it('clears the latest error on dismiss', async () => {
        const router = buildRouter(new Error('guard threw'));
        const { handling } = install(router);

        await router.push('/');
        await router.push('/broken').catch(() => undefined);
        handling.errors.dismiss();

        expect(handling.errors.latest.value).toBeNull();
    });

    it('removes its router hooks on teardown', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const router = buildRouter(new Error('guard threw'));
        const { handling, report } = install(router);

        handling.teardown();
        await router.push('/broken').catch(() => undefined);
        await router.push('/');

        expect(report).not.toHaveBeenCalled();
        expect(await hasSettled(handling.firstNavigation)).toBe(false);
        consoleError.mockRestore();
    });
});
