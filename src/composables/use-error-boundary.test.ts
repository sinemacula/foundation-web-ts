/**
 * Unit tests for use-error-boundary.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    type App,
    type Component,
    createApp,
    defineComponent,
    h,
    KeepAlive,
    nextTick,
    onBeforeUnmount,
    type ShallowRef,
    shallowRef,
    watch,
    watchEffect,
    withDirectives,
} from 'vue';
import {
    createMemoryHistory,
    createRouter,
    type RouteLocationNormalizedLoaded,
    type Router,
    RouterView,
} from 'vue-router';

import type { PageFailure } from '../router/navigation-errors';
import { ERROR_INCIDENTS } from './error-incidents';
import { type ErrorBoundary, useErrorBoundary } from './use-error-boundary';

const Home = defineComponent({ render: () => h('p', 'home') });
const Other = defineComponent({ render: () => h('p', 'other') });

const renderFailure = new Error('render failed');

const RenderFails = defineComponent({
    setup: () => () => {
        throw renderFailure;
    },
});

const setupFailure = new Error('setup failed');

const SetupFails = defineComponent({
    setup: () => {
        throw setupFailure;
    },
});

const clickFailure = new Error('click failed');

const ClickFails = defineComponent({
    render: () =>
        h(
            'button',
            {
                onClick: () => {
                    throw clickFailure;
                },
            },
            'click',
        ),
});

const leaveFailure = new Error('leave failed');

const LeaveFails = defineComponent({
    setup: () => {
        onBeforeUnmount(() => {
            throw leaveFailure;
        });

        return () => h('p', 'leaving');
    },
});

const cleanupFailure = new Error('cleanup failed');

const CleanupFails = defineComponent({
    setup: () => {
        watchEffect(onCleanup => {
            onCleanup(() => {
                throw cleanupFailure;
            });
        });

        return () => h('p', 'cleanup');
    },
});

const directiveFailure = new Error('directive failed');

const DirectiveFails = defineComponent({
    render: () =>
        withDirectives(h('p', 'directive'), [
            [
                {
                    unmounted: () => {
                        throw directiveFailure;
                    },
                },
            ],
        ]),
});

const lateFailure = new Error('late failure');

/** Triggers a page's slow watcher, whose callback fails once released. */
const lateTrigger = shallowRef(0);

/** Lets the slow watcher's callback fail. */
let releaseLate: () => void = () => undefined;

/** A navigation error the router already reported, reaching a page through its watcher. */
const handledFailure = new Error('guard threw');

/** Triggers a page's watcher that rethrows a navigation error. */
const handledTrigger = shallowRef(0);

const RethrowsNavigationError = defineComponent({
    setup: () => {
        watch(handledTrigger, () => {
            throw handledFailure;
        });

        return () => h('p', 'rethrows');
    },
});

const functionalFailure = new Error('functional failed');

/** A functional component, which Vue gives no public instance. */
function FunctionalFails(): never {
    throw functionalFailure;
}

const LateFails = defineComponent({
    setup: () => {
        watch(lateTrigger, async () => {
            await new Promise<void>(resolve => {
                releaseLate = resolve;
            });

            throw lateFailure;
        });

        return () => h('p', 'late');
    },
});

const LateChild = defineComponent({ render: () => h('div', [h(LateFails)]) });

const HostsFunctional = defineComponent({ render: () => h('div', [h(FunctionalFails)]) });

/** Options for {@link mountBoundary}. */
interface MountOptions {
    /** The boundary options. */
    readonly resetKey?: (route: RouteLocationNormalizedLoaded) => unknown;

    /** The first navigation's failure, set before mounting. */
    readonly initial?: PageFailure;

    /** Cache pages in a keep-alive. */
    readonly keepAlive?: boolean;

    /** The fallback rendered in place of the page. */
    readonly fallback?: Component;

    /** The reference each report returns. */
    readonly reference?: () => string | null;
}

/** A mounted boundary and what it reports to. */
interface Harness {
    /** The mounted application. */
    readonly app: App;

    /** The application's router. */
    readonly router: Router;

    /** The element the application is mounted in. */
    readonly host: HTMLElement;

    /** The boundary under test. */
    readonly boundary: ErrorBoundary;

    /** The incident report the boundary reports to. */
    readonly report: ReturnType<typeof vi.fn>;

    /** The application's error handler, receiving what the boundary passes on. */
    readonly errorHandler: ReturnType<typeof vi.fn>;

    /** The first navigation's failure. */
    readonly initial: ShallowRef<PageFailure | null>;

    /** The navigation errors already reported. */
    readonly handled: Set<unknown>;
}

/** The router view's slot props. */
interface RouterViewSlot {
    /** The routed page. */
    readonly Component: Component;
}

const mounted: App[] = [];

/**
 * Mount a boundary around the router view, starting at `path`.
 */
async function mountBoundary(path: string, options: MountOptions = {}): Promise<Harness> {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: '/', component: Home },
            { path: '/other', component: Other },
            { path: '/render', component: RenderFails },
            { path: '/setup', component: SetupFails },
            { path: '/click', component: ClickFails },
            { path: '/leave', component: LeaveFails },
            { path: '/cleanup', component: CleanupFails },
            { path: '/directive', component: DirectiveFails },
            { path: '/late', component: LateFails },
            { path: '/late-child', component: LateChild },
            { path: '/functional', component: HostsFunctional },
            { path: '/rethrows', component: RethrowsNavigationError },
            { path: '/blocked', component: Other, beforeEnter: [() => false] },
        ],
    });
    let count = 0;
    const report = vi.fn(options.reference ?? ((): string => `REF-${++count}`));
    const initial = shallowRef<PageFailure | null>(options.initial ?? null);
    const errorHandler = vi.fn();
    const handled = new Set<unknown>();
    let boundary: ErrorBoundary | null = null;

    const Boundary = defineComponent({
        setup() {
            const state = useErrorBoundary(options.resetKey === undefined ? {} : { resetKey: options.resetKey });

            boundary = state;

            return () => {
                if (state.failure.value !== null) {
                    return h(options.fallback ?? 'p', { class: 'fallback' }, 'fallback');
                }

                return options.keepAlive === true
                    ? h(RouterView, null, {
                          default: ({ Component: page }: RouterViewSlot) => h(KeepAlive, null, [h(page)]),
                      })
                    : h(RouterView);
            };
        },
    });

    const app = createApp(Boundary);

    app.config.errorHandler = errorHandler;
    app.use(router);
    app.provide(ERROR_INCIDENTS, {
        report,
        navigation: { latest: shallowRef(null), initial, dismiss: vi.fn() },
        isHandled: error => handled.delete(error),
    });

    await router.push(path);

    const host = document.createElement('div');

    app.mount(host);
    mounted.push(app);
    await nextTick();

    if (boundary === null) {
        throw new Error('The boundary did not set up.');
    }

    return { app, router, host, boundary, report, errorHandler, initial, handled };
}

/** Navigate and let the render flush. */
async function navigate(router: Router, path: string): Promise<void> {
    await router.push(path);
    await nextTick();
}

describe('useErrorBoundary', () => {
    afterEach(() => {
        for (const app of mounted.splice(0)) {
            app.unmount();
        }
    });

    it('replaces a page whose render throws, reporting it once under a reference', async () => {
        const { host, boundary, report, errorHandler } = await mountBoundary('/render');

        expect(boundary.failure.value).toStrictEqual({ error: renderFailure, reference: 'REF-1' });
        expect(Object.isFrozen(boundary.failure.value)).toBe(true);
        expect(report).toHaveBeenCalledExactlyOnceWith(renderFailure, {
            source: 'error-boundary',
            info: 'render function',
        });
        expect(errorHandler).not.toHaveBeenCalled();
        expect(host.textContent).toBe('fallback');
    });

    it('replaces a page whose setup throws', async () => {
        const { boundary } = await mountBoundary('/setup');

        expect(boundary.failure.value?.error).toBe(setupFailure);
    });

    it('passes on a functional component error, which names no component to check, keeping the page', async () => {
        const { host, boundary, report, errorHandler } = await mountBoundary('/functional');

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).toHaveBeenCalledExactlyOnceWith(functionalFailure, null, 'render function');
        expect(host.textContent).toBe('');
    });

    it('stops a navigation error the router already reported without replacing the page', async () => {
        const { host, boundary, report, errorHandler, handled } = await mountBoundary('/rethrows');

        handled.add(handledFailure);
        handledTrigger.value++;
        await nextTick();

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).not.toHaveBeenCalled();
        expect(handled.size).toBe(0);
        expect(host.textContent).toBe('rethrows');
    });

    it('keeps a failure reported without a reference', async () => {
        const { boundary } = await mountBoundary('/render', { reference: () => null });

        expect(boundary.failure.value).toStrictEqual({ error: renderFailure, reference: null });
    });

    it('keeps the page and passes event handler errors on', async () => {
        const { host, boundary, report, errorHandler } = await mountBoundary('/click');

        host.querySelector('button')?.click();
        await nextTick();

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).toHaveBeenCalledWith(clickFailure, expect.anything(), 'native event handler');
        expect(host.textContent).toBe('click');
    });

    it('latches the first failure and passes the fallback errors on without recapturing them', async () => {
        const fallbackFailure = new Error('fallback failed');
        const { boundary, report, errorHandler } = await mountBoundary('/render', {
            fallback: defineComponent({
                setup: () => () => {
                    throw fallbackFailure;
                },
            }),
        });

        expect(boundary.failure.value?.reference).toBe('REF-1');
        expect(report).toHaveBeenCalledOnce();
        expect(errorHandler).toHaveBeenCalledWith(fallbackFailure, expect.anything(), 'render function');
    });

    it.each([
        ['an unmount hook', '/leave', leaveFailure, 'beforeUnmount hook'],
        ['a watcher cleanup', '/cleanup', cleanupFailure, 'watcher cleanup function'],
        ['a directive unmount hook', '/directive', directiveFailure, 'directive hook'],
    ])('shows the next page when %s of the page being left throws', async (_label, path, failure, info) => {
        const { router, host, boundary, report, errorHandler } = await mountBoundary(path);

        await navigate(router, '/other');

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).toHaveBeenCalledWith(failure, expect.anything(), info);
        expect(host.textContent).toBe('other');
    });

    it.each([
        ['unmounted', false],
        ['deactivated', true],
    ])('passes on a late failure from a page already left and %s', async (_state, keepAlive) => {
        const { router, host, boundary, report, errorHandler } = await mountBoundary('/late', { keepAlive });

        lateTrigger.value++;
        await nextTick();
        await navigate(router, '/other');
        releaseLate();
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).toHaveBeenCalledWith(lateFailure, expect.anything(), 'watcher callback');
        expect(host.textContent).toBe('other');
    });

    it('passes on a late failure from a component of a page already left and deactivated', async () => {
        const { router, boundary, report, errorHandler } = await mountBoundary('/late-child', { keepAlive: true });

        lateTrigger.value++;
        await nextTick();
        await navigate(router, '/other');
        releaseLate();
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(boundary.failure.value).toBeNull();
        expect(report).not.toHaveBeenCalled();
        expect(errorHandler).toHaveBeenCalledWith(lateFailure, expect.anything(), 'watcher callback');
    });

    it('replaces the shown page when its late failure arrives', async () => {
        const { boundary } = await mountBoundary('/late');

        lateTrigger.value++;
        await nextTick();
        releaseLate();
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(boundary.failure.value?.error).toBe(lateFailure);
    });

    it('resets after a successful navigation changes the path, showing the new page', async () => {
        const { router, host, boundary } = await mountBoundary('/render');

        await navigate(router, '/other');

        expect(boundary.failure.value).toBeNull();
        expect(host.textContent).toBe('other');
    });

    it('stays failed through aborted and duplicate navigations', async () => {
        const { router, boundary } = await mountBoundary('/render');

        await navigate(router, '/blocked');
        await navigate(router, '/render');

        expect(boundary.failure.value?.error).toBe(renderFailure);
    });

    it('resets only when the configured key changes', async () => {
        const { router, boundary } = await mountBoundary('/render', { resetKey: route => route.path });

        await navigate(router, '/render?tab=2');

        expect(boundary.failure.value).not.toBeNull();

        await navigate(router, '/other');

        expect(boundary.failure.value).toBeNull();
    });

    it('remounts the page on reset, reporting a repeat failure afresh', async () => {
        const { boundary, report } = await mountBoundary('/render');

        boundary.reset();
        await nextTick();

        expect(boundary.failure.value?.reference).toBe('REF-2');
        expect(report).toHaveBeenCalledTimes(2);
    });

    describe('first navigation failure', () => {
        const failed: PageFailure = Object.freeze({ error: new Error('guard threw'), reference: 'NAV-1' });

        it('shows the failure of a first navigation without reporting it again', async () => {
            const { host, boundary, report } = await mountBoundary('/', { initial: failed });

            expect(boundary.failure.value).toBe(failed);
            expect(report).not.toHaveBeenCalled();
            expect(host.textContent).toBe('fallback');
        });

        it('clears once the first navigation failure is cleared', async () => {
            const { host, boundary, initial } = await mountBoundary('/', { initial: failed });

            initial.value = null;
            await nextTick();

            expect(boundary.failure.value).toBeNull();
            expect(host.textContent).toBe('home');
        });

        it('keeps a page failure when a first navigation failure arrives or clears', async () => {
            const { boundary, initial, report } = await mountBoundary('/render');

            initial.value = failed;
            await nextTick();
            initial.value = null;
            await nextTick();

            expect(boundary.failure.value).toStrictEqual({ error: renderFailure, reference: 'REF-1' });
            expect(report).toHaveBeenCalledOnce();
        });
    });

    it('throws a named error outside an application providing incident reporting', () => {
        const app = createApp(
            defineComponent({
                setup() {
                    useErrorBoundary();

                    return () => null;
                },
            }),
        );
        let thrown: unknown = null;

        app.config.errorHandler = error => {
            thrown = error;
        };
        app.config.warnHandler = () => undefined;
        app.mount(document.createElement('div'));
        mounted.push(app);

        expect(thrown).toMatchObject({
            name: 'ErrorIncidentsUnavailableError',
            message:
                "useErrorBoundary() needs the application's incident reporting, so it must run inside the application.",
        });
    });
});
