/**
 * Installs the server-state query client and ties it to connectivity and focus.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { DefaultOptions, QueryClient } from '@tanstack/vue-query';
import { focusManager, onlineManager, VUE_QUERY_CLIENT } from '@tanstack/vue-query';
import type { App } from 'vue';

import type { ConnectivityMonitor } from '@sinemacula/foundation/connectivity/connectivity-monitor';
import { createQueryClient } from '../query/query-client';

/**
 * Options for a query client the kernel builds.
 */
export interface QueryClientDefaults {
    /** Merged per section over the kernel's defaults. */
    readonly defaultOptions?: DefaultOptions;

    /** Not given with `defaultOptions`. */
    readonly client?: never;
}

/**
 * The application's own query client, installed in place of the kernel's.
 */
export interface SuppliedQueryClient {
    /** The client to install; the kernel still mounts, resets and clears it. */
    readonly client: QueryClient;

    /** Not given with `client`. */
    readonly defaultOptions?: never;
}

/**
 * How the application's query client is built.
 */
export type QueryClientWiring = QueryClientDefaults | SuppliedQueryClient;

/**
 * Inputs to {@link wireQueryClient}.
 */
export interface WireQueryClientOptions {
    /** The application to provide the client to. */
    readonly app: App;

    /** How the client is built, when configured. */
    readonly wiring: QueryClientWiring | undefined;

    /** The connectivity monitor queries follow, or null to treat the page as always online. */
    readonly connectivity: ConnectivityMonitor | null;

    /** The document whose visibility counts as focus. */
    readonly targetDocument: Document;

    /** Re-creates the application's component tree. */
    readonly remount: () => void;
}

/**
 * The installed client and the reset that follows an identity change.
 */
export interface ServerState {
    /** The installed query client. */
    readonly client: QueryClient;

    /**
     * Cancel and discard every query and mutation, then re-create the component
     * tree when anything in it observes them, so nothing keeps showing what was
     * loaded before.
     */
    reset(): void;
}

/**
 * The wired server state and the teardown that releases it.
 */
export interface WiredQueryClient {
    /** The installed client and its reset. */
    readonly serverState: ServerState;

    /** Clear and unmount the client and release the connectivity and focus bridges. */
    readonly teardown: () => void;
}

/** The installation currently feeding the page-wide online and focus managers. */
let bridgeOwner: object | null = null;

/**
 * Provide the query client to the application and mount it, with queries going
 * online and offline with the connectivity monitor and refetching on focus of
 * the target document.
 *
 * The online and focus managers are shared by the page, so one application per
 * page feeds them; its teardown leaves the page online with no listeners.
 */
export function wireQueryClient(options: WireQueryClientOptions): WiredQueryClient {
    const { app, wiring, connectivity, targetDocument, remount } = options;
    const client = wiring?.client ?? createQueryClient(wiring?.defaultOptions);
    const releaseBridges = bridgeManagers(connectivity, targetDocument);

    app.provide(VUE_QUERY_CLIENT, client);
    client.mount();

    return {
        serverState: {
            client,
            reset: () => {
                const observed =
                    client
                        .getQueryCache()
                        .getAll()
                        .some(query => query.getObserversCount() > 0) || client.getMutationCache().getAll().length > 0;

                client.clear();

                if (observed) {
                    remount();
                }
            },
        },
        teardown: () => {
            client.clear();
            client.unmount();
            releaseBridges();
        },
    };
}

/**
 * Feed the online manager from the connectivity monitor and the focus manager
 * from the document's visibility, returning the release.
 */
function bridgeManagers(connectivity: ConnectivityMonitor | null, targetDocument: Document): () => void {
    const owner = {};

    bridgeOwner = owner;

    onlineManager.setEventListener(setOnline => {
        if (connectivity === null) {
            setOnline(true);

            return undefined;
        }

        setOnline(connectivity.online);

        return connectivity.onChange(setOnline);
    });

    focusManager.setEventListener(setFocused => {
        /** Count the page as focused while the document is visible. */
        const follow = (): void => {
            setFocused(targetDocument.visibilityState !== 'hidden');
        };

        follow();
        targetDocument.addEventListener('visibilitychange', follow);

        return () => {
            targetDocument.removeEventListener('visibilitychange', follow);
        };
    });

    return () => {
        // A later application has taken the managers over.
        if (bridgeOwner !== owner) {
            return;
        }

        bridgeOwner = null;
        onlineManager.setEventListener(setOnline => {
            setOnline(true);

            return undefined;
        });
        focusManager.setEventListener(() => undefined);
        focusManager.setFocused(undefined);
    };
}
