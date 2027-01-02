/**
 * Unit tests for wire-query-client.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { focusManager, onlineManager, QueryClient, QueryObserver, useQueryClient } from '@tanstack/vue-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent } from 'vue';

import type {
    ConnectivityHandler,
    ConnectivityMonitor,
} from '@sinemacula/foundation/connectivity/connectivity-monitor';
import type { WiredQueryClient, WireQueryClientOptions } from './wire-query-client';
import { wireQueryClient } from './wire-query-client';

/** A connectivity monitor whose state the test drives. */
interface FakeConnectivity extends ConnectivityMonitor {
    /** Change the state and notify the subscribers. */
    readonly change: (online: boolean) => void;

    /** How many subscribers are attached. */
    readonly subscribers: () => number;
}

/** A document whose visibility the test drives. */
interface FakeDocument extends Document {
    /** Change the visibility and dispatch `visibilitychange`. */
    readonly show: (visible: boolean) => void;
}

/** Build a connectivity monitor starting in the given state. */
function fakeConnectivity(initial: boolean): FakeConnectivity {
    const handlers = new Set<ConnectivityHandler>();
    let online = initial;

    return {
        get online() {
            return online;
        },
        start: () => undefined,
        stop: () => undefined,
        onChange: handler => {
            handlers.add(handler);

            return () => {
                handlers.delete(handler);
            };
        },
        change: next => {
            online = next;

            for (const handler of handlers) {
                handler(next);
            }
        },
        subscribers: () => handlers.size,
    };
}

/** Build a document starting visible or hidden. */
function fakeDocument(visible = true): FakeDocument {
    const target = document.implementation.createHTMLDocument('t') as FakeDocument;
    let state: DocumentVisibilityState = visible ? 'visible' : 'hidden';

    Object.defineProperty(target, 'visibilityState', { get: () => state });
    Object.defineProperty(target, 'show', {
        value: (next: boolean) => {
            state = next ? 'visible' : 'hidden';
            target.dispatchEvent(new Event('visibilitychange'));
        },
    });

    return target;
}

describe('wireQueryClient', () => {
    const wired: WiredQueryClient[] = [];

    /** Wire a client over fresh fakes, with the given overrides applied. */
    function wire(overrides: Partial<WireQueryClientOptions> = {}): WiredQueryClient {
        const result = wireQueryClient({
            app: createApp(defineComponent({ render: () => null })),
            wiring: undefined,
            connectivity: null,
            targetDocument: fakeDocument(),
            remount: () => undefined,
            ...overrides,
        });

        wired.push(result);

        return result;
    }

    afterEach(() => {
        for (const entry of wired.splice(0)) {
            entry.teardown();
        }
    });

    describe('the client', () => {
        it('builds one with the kernel defaults and provides it to the application', () => {
            const app = createApp(defineComponent({ render: () => null }));
            const { serverState } = wire({ app });

            expect(app.runWithContext(() => useQueryClient())).toBe(serverState.client);
            expect(serverState.client.getDefaultOptions()).toEqual({
                queries: { retry: false, staleTime: 30_000 },
                mutations: { retry: false },
            });
        });

        it('merges the given default options over the kernel defaults', () => {
            const { serverState } = wire({
                wiring: { defaultOptions: { queries: { staleTime: 0, gcTime: 1_000 }, mutations: { retry: 1 } } },
            });

            expect(serverState.client.getDefaultOptions()).toEqual({
                queries: { retry: false, staleTime: 0, gcTime: 1_000 },
                mutations: { retry: 1 },
            });
        });

        it('installs the application client in place of its own', () => {
            const client = new QueryClient();
            const app = createApp(defineComponent({ render: () => null }));
            const { serverState } = wire({ app, wiring: { client } });

            expect(serverState.client).toBe(client);
            expect(app.runWithContext(() => useQueryClient())).toBe(client);
        });

        it('mounts the client so focus reaches its queries until torn down', async () => {
            const targetDocument = fakeDocument();
            const { serverState, teardown } = wire({ targetDocument });
            const onFocus = vi.spyOn(serverState.client.getQueryCache(), 'onFocus');

            targetDocument.show(false);
            targetDocument.show(true);

            await vi.waitFor(() => {
                expect(onFocus).toHaveBeenCalledTimes(1);
            });

            teardown();
            targetDocument.show(false);
            targetDocument.show(true);
            await new Promise(resolve => setTimeout(resolve, 0));

            expect(onFocus).toHaveBeenCalledTimes(1);
        });

        it('clears the client when torn down', () => {
            const { serverState, teardown } = wire();

            serverState.client.setQueryData(['users'], []);
            teardown();

            expect(serverState.client.getQueryCache().getAll()).toHaveLength(0);
        });
    });

    describe('connectivity', () => {
        it('starts queries in the state the monitor last observed and follows its changes', () => {
            const connectivity = fakeConnectivity(false);

            wire({ connectivity });

            expect(onlineManager.isOnline()).toBe(false);

            connectivity.change(true);

            expect(onlineManager.isOnline()).toBe(true);
        });

        it('treats the page as online without a monitor', () => {
            onlineManager.setOnline(false);

            wire({ connectivity: null });

            expect(onlineManager.isOnline()).toBe(true);
        });

        it('leaves the page online and unsubscribed once torn down', () => {
            const connectivity = fakeConnectivity(false);
            const { teardown } = wire({ connectivity });

            teardown();

            expect(onlineManager.isOnline()).toBe(true);
            expect(connectivity.subscribers()).toBe(0);

            connectivity.change(false);

            expect(onlineManager.isOnline()).toBe(true);
        });
    });

    describe('focus', () => {
        it('starts focused as the document is visible and follows its visibility', () => {
            const targetDocument = fakeDocument(false);

            wire({ targetDocument });

            expect(focusManager.isFocused()).toBe(false);

            targetDocument.show(true);

            expect(focusManager.isFocused()).toBe(true);
        });

        it('stops following the document once torn down', () => {
            const targetDocument = fakeDocument(false);
            const { teardown } = wire({ targetDocument });

            teardown();

            expect(focusManager.isFocused()).toBe(true);

            const listener = vi.fn();
            const unsubscribe = focusManager.subscribe(listener);

            targetDocument.show(false);

            expect(listener).not.toHaveBeenCalled();

            unsubscribe();
        });
    });

    describe('a later installation', () => {
        it('keeps the online and focus managers when an earlier one is torn down', () => {
            const earlier = wire({ connectivity: fakeConnectivity(true) });
            const later = fakeConnectivity(false);
            const laterDocument = fakeDocument(false);

            wire({ connectivity: later, targetDocument: laterDocument });
            earlier.teardown();

            expect(onlineManager.isOnline()).toBe(false);
            expect(focusManager.isFocused()).toBe(false);

            later.change(true);
            laterDocument.show(true);

            expect(onlineManager.isOnline()).toBe(true);
            expect(focusManager.isFocused()).toBe(true);
        });
    });

    describe('reset', () => {
        it('discards every query and mutation', () => {
            const { serverState } = wire();
            const { client } = serverState;

            client.setQueryData(['users'], []);
            client.getMutationCache().build(client, {});

            serverState.reset();

            expect(client.getQueryCache().getAll()).toHaveLength(0);
            expect(client.getMutationCache().getAll()).toHaveLength(0);
        });

        it('aborts a request in flight', async () => {
            const { serverState } = wire();
            const signals: AbortSignal[] = [];

            void serverState.client
                .fetchQuery({
                    queryKey: ['users'],
                    queryFn: ({ signal }) => {
                        signals.push(signal);

                        return new Promise(() => undefined);
                    },
                })
                .catch(() => undefined);
            await vi.waitFor(() => {
                expect(signals).toHaveLength(1);
            });

            serverState.reset();

            expect(signals[0]?.aborted).toBe(true);
        });

        it('keeps the component tree when nothing observes the server state', () => {
            const remount = vi.fn();
            const { serverState } = wire({ remount });

            serverState.reset();
            serverState.client.setQueryData(['users'], []);
            serverState.reset();

            expect(remount).not.toHaveBeenCalled();
        });

        it('re-creates the component tree when any query is observed', () => {
            const remount = vi.fn();
            const { serverState } = wire({ remount });

            serverState.client.setQueryData(['teams'], []);

            const observer = new QueryObserver(serverState.client, { queryKey: ['users'], enabled: false });
            const unsubscribe = observer.subscribe(() => undefined);

            serverState.reset();

            expect(remount).toHaveBeenCalledTimes(1);

            unsubscribe();
        });

        it('re-creates the component tree when a mutation is held', () => {
            const remount = vi.fn();
            const { serverState } = wire({ remount });

            serverState.client.getMutationCache().build(serverState.client, {});
            serverState.reset();

            expect(remount).toHaveBeenCalledTimes(1);
        });
    });
});
