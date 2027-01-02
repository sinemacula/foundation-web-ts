/**
 * Query clients for tests, with the kernel's defaults.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { createQueryClient } from '@sinemacula/foundation-web/query/query-client';
import type { QueryClient } from '@tanstack/vue-query';
import { VUE_QUERY_CLIENT } from '@tanstack/vue-query';
import type { App } from 'vue';
import { createApp, defineComponent, effectScope } from 'vue';

import { PlaygroundError } from '@/errors/playground-error';

/**
 * What a composable returned inside a query scope, and the scope's controls.
 */
export interface QueryScope<T> {
    /** What the composable returned. */
    readonly result: T;

    /**
     * Stop the scope, then clear and unmount its client; later calls do
     * nothing.
     */
    stop(): void;
}

/**
 * Provide a fresh query client to `app`, mounted until the app unmounts.
 */
export function installQueryClient(app: App): QueryClient {
    const client = createQueryClient();

    app.provide(VUE_QUERY_CLIENT, client);
    client.mount();
    app.onUnmount(() => {
        client.clear();
        client.unmount();
    });

    return client;
}

/**
 * Run `setup` in an effect scope with a fresh query client injected, as a
 * component's setup would.
 */
export function runInQueryScope<T>(setup: () => T): QueryScope<T> {
    const app = createApp(defineComponent({ render: () => null }));
    const client = createQueryClient();
    const scope = effectScope();

    app.provide(VUE_QUERY_CLIENT, client);
    client.mount();

    const result = app.runWithContext(() => scope.run(setup));

    if (result === undefined) {
        throw new PlaygroundError('The query scope did not run its setup.');
    }

    let stopped = false;

    return {
        result,
        stop: () => {
            if (stopped) {
                return;
            }

            stopped = true;
            scope.stop();
            client.clear();
            client.unmount();
        },
    };
}
