/**
 * Unit tests for install-global-error-handling.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, h } from 'vue';

import { BreadcrumbTrail } from '@sinemacula/foundation/reporting/breadcrumb-trail';
import type { ErrorReporter, ReportedUser } from '@sinemacula/foundation/reporting/error-reporter';
import { installGlobalErrorHandling } from './install-global-error-handling';

const Stub = defineComponent({ render: () => null });

/** One recorded `captureError` call. */
interface CapturedError {
    /** The captured error. */
    error: unknown;

    /** The context the error was captured with. */
    context: Readonly<Record<string, unknown>> | undefined;
}

/** A reporter that records every captured error. */
interface RecordingReporter extends ErrorReporter {
    /** The errors captured so far, in order. */
    captureErrorCalls: CapturedError[];
}

/** A fake window whose error and rejection listeners can be driven. */
interface FakeWindow extends Window {
    /**
     * Dispatch an error event to the registered listeners.
     */
    dispatchError(init: ErrorEventInit): void;

    /**
     * Dispatch an unhandled rejection to the registered listeners.
     */
    dispatchRejection(reason: unknown): void;

    /**
     * Count the listeners registered for an event.
     */
    listenerCount(type: string): number;
}

/**
 * Build a reporter that records every captured error.
 */
function makeReporter(): RecordingReporter {
    const captureErrorCalls: CapturedError[] = [];

    return {
        captureErrorCalls,
        captureError(error: unknown, context?: Readonly<Record<string, unknown>>) {
            captureErrorCalls.push({ error, context });
        },
        captureMessage(_message: string, _context?: Readonly<Record<string, unknown>>) {
            // Messages are not asserted by these tests.
        },
        setUser(_user: ReportedUser | null) {
            // User assignment is not asserted by these tests.
        },
    };
}

/**
 * Build a fake window whose error and rejection listeners can be driven.
 */
function makeWindow(): FakeWindow {
    const listeners = new Map<string, EventListenerOrEventListenerObject[]>();

    const win = {
        addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
            const existing = listeners.get(type) ?? [];

            existing.push(listener);
            listeners.set(type, existing);
        },
        removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
            const existing = listeners.get(type) ?? [];
            const index = existing.indexOf(listener);

            if (index !== -1) {
                existing.splice(index, 1);
            }
        },
        listenerCount(type: string) {
            return (listeners.get(type) ?? []).length;
        },
        dispatchError(init: ErrorEventInit) {
            const event = new ErrorEvent('error', init);
            const handlers = listeners.get('error') ?? [];

            for (const h of handlers) {
                if (typeof h === 'function') {
                    h(event);
                } else {
                    h.handleEvent(event);
                }
            }
        },
        dispatchRejection(reason: unknown) {
            // The test DOM has no PromiseRejectionEvent, so fake its shape.
            const event = { type: 'unhandledrejection', reason } as PromiseRejectionEvent;
            const handlers = listeners.get('unhandledrejection') ?? [];

            for (const h of handlers) {
                if (typeof h === 'function') {
                    h(event as unknown as Event);
                } else {
                    h.handleEvent(event as unknown as Event);
                }
            }
        },
    } as unknown as FakeWindow;

    return win;
}

describe('installGlobalErrorHandling', () => {
    describe('handled errors', () => {
        it('skips an error another handler already reported, on every channel', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();
            const handled = new Error('handled');
            const isHandled = vi.fn((error: unknown) => error === handled);

            installGlobalErrorHandling({ app, reporter, targetWindow: win, isHandled });

            app.config.errorHandler?.(handled, null, 'component event handler');
            win.dispatchError({ error: handled, message: 'handled' });
            win.dispatchRejection(handled);

            expect(reporter.captureErrorCalls).toHaveLength(0);
            expect(isHandled).toHaveBeenCalledTimes(3);
        });

        it('reports an error no other handler reported', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();
            const fresh = new Error('fresh');

            installGlobalErrorHandling({ app, reporter, targetWindow: win, isHandled: () => false });

            win.dispatchRejection(fresh);

            expect(reporter.captureErrorCalls).toStrictEqual([
                { error: fresh, context: { source: 'unhandledrejection' } },
            ]);
        });
    });

    describe('Vue error handler', () => {
        it('captures Vue errors via app.config.errorHandler', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            const error = new Error('vue error');

            app.config.errorHandler?.(error, null, 'render function');

            expect(reporter.captureErrorCalls).toHaveLength(1);
            expect(reporter.captureErrorCalls[0]?.error).toBe(error);
        });

        it('includes source vue and info in context', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            app.config.errorHandler?.(new Error('x'), null, 'setup function');

            expect(reporter.captureErrorCalls[0]?.context).toMatchObject({ source: 'vue', info: 'setup function' });
        });

        it('omits breadcrumbs key when no trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            app.config.errorHandler?.(new Error('x'), null, 'setup');

            expect(reporter.captureErrorCalls[0]?.context).not.toHaveProperty('breadcrumbs');
        });

        it('includes breadcrumbs snapshot when a trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();
            const trail = new BreadcrumbTrail(50, () => 0);

            trail.add({ category: 'ui', message: 'click' });

            installGlobalErrorHandling({ app, reporter, trail, targetWindow: win });

            app.config.errorHandler?.(new Error('x'), null, 'setup');

            const ctx = reporter.captureErrorCalls[0]?.context as Record<string, unknown>;

            expect(ctx['breadcrumbs']).toStrictEqual(trail.list());
        });
    });

    describe('window error listener', () => {
        it('captures the error property of the event when present', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            const error = new Error('script error');

            win.dispatchError({ error, message: 'script error' });

            expect(reporter.captureErrorCalls[0]?.error).toBe(error);
        });

        it('falls back to event.message when event.error is null', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            win.dispatchError({ error: null, message: 'fallback message' });

            expect(reporter.captureErrorCalls[0]?.error).toBe('fallback message');
        });

        it('omits breadcrumbs key in context when no trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            win.dispatchError({ error: new Error('x'), message: 'x' });

            expect(reporter.captureErrorCalls[0]?.context).not.toHaveProperty('breadcrumbs');
        });

        it('includes breadcrumbs snapshot when a trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();
            const trail = new BreadcrumbTrail(50, () => 0);

            trail.add({ category: 'nav', message: 'pushed' });

            installGlobalErrorHandling({ app, reporter, trail, targetWindow: win });

            win.dispatchError({ error: new Error('x'), message: 'x' });

            const ctx = reporter.captureErrorCalls[0]?.context as Record<string, unknown>;

            expect(ctx['breadcrumbs']).toStrictEqual(trail.list());
        });
    });

    describe('window unhandledrejection listener', () => {
        it('captures the rejection reason', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            const reason = new Error('promise rejection');

            win.dispatchRejection(reason);

            expect(reporter.captureErrorCalls[0]?.error).toBe(reason);
        });

        it('omits breadcrumbs key in context when no trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            installGlobalErrorHandling({ app, reporter, targetWindow: win });

            win.dispatchRejection('string reason');

            expect(reporter.captureErrorCalls[0]?.context).toStrictEqual({ source: 'unhandledrejection' });
        });

        it('includes breadcrumbs snapshot when a trail is provided', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();
            const trail = new BreadcrumbTrail(50, () => 0);

            trail.add({ category: 'http', message: 'fetch failed' });

            installGlobalErrorHandling({ app, reporter, trail, targetWindow: win });

            win.dispatchRejection(new Error('rejected'));

            const ctx = reporter.captureErrorCalls[0]?.context as Record<string, unknown>;

            expect(ctx['breadcrumbs']).toStrictEqual(trail.list());
        });
    });

    describe('targetWindow default', () => {
        it('uses globalThis.window when targetWindow is omitted', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const addSpy = vi.spyOn(globalThis.window, 'addEventListener');
            const removeSpy = vi.spyOn(globalThis.window, 'removeEventListener');

            const teardown = installGlobalErrorHandling({ app, reporter });

            expect(addSpy).toHaveBeenCalledWith('error', expect.any(Function));
            expect(addSpy).toHaveBeenCalledWith('unhandledrejection', expect.any(Function));

            teardown();

            const addedError = addSpy.mock.calls.find(call => call[0] === 'error')?.[1];
            const addedRejection = addSpy.mock.calls.find(call => call[0] === 'unhandledrejection')?.[1];
            const removedError = removeSpy.mock.calls.find(call => call[0] === 'error')?.[1];
            const removedRejection = removeSpy.mock.calls.find(call => call[0] === 'unhandledrejection')?.[1];

            expect(removedError).toBe(addedError);
            expect(removedRejection).toBe(addedRejection);

            addSpy.mockRestore();
            removeSpy.mockRestore();
        });
    });

    describe('teardown', () => {
        it('restores the previous Vue error handler', () => {
            const app = createApp(Stub);
            const previous = vi.fn();

            app.config.errorHandler = previous;

            const teardown = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: makeWindow() });

            teardown();

            expect(app.config.errorHandler).toBe(previous);
        });

        it('resets the Vue error handler to undefined when none was set', () => {
            const app = createApp(Stub);
            const teardown = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: makeWindow() });

            teardown();

            expect(app.config.errorHandler).toBeUndefined();
        });

        it('routes Vue errors to the restored handler instead of the reporter after teardown', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const previous = vi.fn();

            app.config.errorHandler = previous;

            const teardown = installGlobalErrorHandling({ app, reporter, targetWindow: makeWindow() });

            teardown();

            const error = new Error('after teardown');

            app.config.errorHandler?.(error, null, 'render function');

            expect(reporter.captureErrorCalls).toHaveLength(0);
            expect(previous).toHaveBeenCalledTimes(1);
            expect(previous).toHaveBeenCalledWith(error, null, 'render function');
        });

        it('stops capturing window error events after teardown', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            const teardown = installGlobalErrorHandling({ app, reporter, targetWindow: win });

            teardown();

            win.dispatchError({ error: new Error('x'), message: 'x' });

            expect(reporter.captureErrorCalls).toHaveLength(0);
        });

        it('stops capturing unhandled rejections after teardown', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            const teardown = installGlobalErrorHandling({ app, reporter, targetWindow: win });

            teardown();

            win.dispatchRejection(new Error('x'));

            expect(reporter.captureErrorCalls).toHaveLength(0);
        });

        it('removes exactly the two listeners it added', () => {
            const app = createApp(Stub);
            const win = makeWindow();

            const teardown = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: win });

            expect(win.listenerCount('error')).toBe(1);
            expect(win.listenerCount('unhandledrejection')).toBe(1);

            teardown();

            expect(win.listenerCount('error')).toBe(0);
            expect(win.listenerCount('unhandledrejection')).toBe(0);
        });

        it('leaves listeners registered by other consumers in place', () => {
            const app = createApp(Stub);
            const win = makeWindow();
            const other = vi.fn();

            win.addEventListener('error', other);

            const teardown = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: win });

            teardown();

            expect(win.listenerCount('error')).toBe(1);

            win.dispatchError({ error: new Error('x'), message: 'x' });

            expect(other).toHaveBeenCalledTimes(1);
        });

        it('is a no-op when called a second time', () => {
            const app = createApp(Stub);
            const reporter = makeReporter();
            const win = makeWindow();

            const teardown = installGlobalErrorHandling({ app, reporter, targetWindow: win });

            teardown();

            const replacement = vi.fn();

            app.config.errorHandler = replacement;

            teardown();

            expect(app.config.errorHandler).toBe(replacement);

            win.dispatchError({ error: new Error('x'), message: 'x' });
            win.dispatchRejection('reason');

            expect(reporter.captureErrorCalls).toHaveLength(0);
        });
    });

    describe('several installations', () => {
        it.each([
            ['first then second', [0, 1]],
            ['second then first', [1, 0]],
        ])('hands errors to the live installation and leaves no handler when torn down %s', (_label, order) => {
            const app = createApp(Stub);
            const first = makeReporter();
            const second = makeReporter();
            const teardowns = [
                installGlobalErrorHandling({ app, reporter: first, targetWindow: makeWindow() }),
                installGlobalErrorHandling({ app, reporter: second, targetWindow: makeWindow() }),
            ];

            teardowns[order[0] as number]?.();

            app.config.errorHandler?.(new Error('between'), null, 'setup function');

            expect(first.captureErrorCalls).toHaveLength(order[0] === 1 ? 1 : 0);
            expect(second.captureErrorCalls).toHaveLength(order[0] === 0 ? 1 : 0);

            teardowns[order[1] as number]?.();

            expect(app.config.errorHandler).toBeUndefined();
        });

        it('restores the handler that was in place before both', () => {
            const app = createApp(Stub);
            const original = vi.fn();

            app.config.errorHandler = original;

            const first = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: makeWindow() });
            const second = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: makeWindow() });

            first();
            second();

            expect(app.config.errorHandler).toBe(original);
        });

        it('lets a torn-down handler kept by another wrapper pass errors to the nearest live one', () => {
            const app = createApp(Stub);
            const original = vi.fn();
            const reporter = makeReporter();

            app.config.errorHandler = original;

            const teardown = installGlobalErrorHandling({ app, reporter, targetWindow: makeWindow() });
            const kept = app.config.errorHandler;
            const error = new Error('late');

            app.config.errorHandler = vi.fn();
            teardown();
            kept?.(error, null, 'render function');

            expect(reporter.captureErrorCalls).toHaveLength(0);
            expect(original).toHaveBeenCalledWith(error, null, 'render function');
        });

        it('rethrows from a torn-down handler with nothing live behind it', () => {
            const app = createApp(Stub);
            const teardown = installGlobalErrorHandling({ app, reporter: makeReporter(), targetWindow: makeWindow() });
            const kept = app.config.errorHandler;
            const error = new Error('late');

            app.config.errorHandler = vi.fn();
            teardown();

            expect(() => kept?.(error, null, 'render function')).toThrow(error);
        });

        it('reports a window error once to each installation on the same window', () => {
            const win = makeWindow();
            const first = makeReporter();
            const second = makeReporter();

            installGlobalErrorHandling({ app: createApp(Stub), reporter: first, targetWindow: win });
            installGlobalErrorHandling({ app: createApp(Stub), reporter: second, targetWindow: win });

            win.dispatchError({ error: new Error('x'), message: 'x' });

            expect(first.captureErrorCalls).toHaveLength(1);
            expect(second.captureErrorCalls).toHaveLength(1);
        });
    });

    describe('mounted application', () => {
        it('reports an error thrown by a component event handler exactly once', () => {
            const error = new Error('click failed');
            const Thrower = defineComponent({
                render: () =>
                    h('button', {
                        onClick: () => {
                            throw error;
                        },
                    }),
            });
            const root = document.createElement('div');
            const app = createApp(Thrower);
            const reporter = makeReporter();

            document.body.appendChild(root);

            const teardown = installGlobalErrorHandling({ app, reporter });

            app.mount(root);
            root.querySelector('button')?.click();

            expect(reporter.captureErrorCalls).toStrictEqual([
                { error, context: { source: 'vue', info: expect.any(String) } },
            ]);

            app.unmount();
            teardown();
            root.remove();
        });
    });
});
