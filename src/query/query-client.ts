/**
 * The server-state query client with the kernel's defaults.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { DefaultOptions } from '@tanstack/vue-query';
import { QueryClient } from '@tanstack/vue-query';

/** How long loaded data counts as fresh, so mounting it again reuses it. */
const STALE_TIME_MS = 30_000;

/**
 * Create a query client over the kernel's defaults, with `defaultOptions`
 * merged over them per section.
 *
 * Neither queries nor mutations retry, since the HTTP client owns retries, and
 * data stays fresh for 30 seconds, so a screen mounted again within that window
 * reuses it rather than refetching.
 */
export function createQueryClient(defaultOptions: DefaultOptions = {}): QueryClient {
    return new QueryClient({
        defaultOptions: {
            ...defaultOptions,
            queries: { retry: false, staleTime: STALE_TIME_MS, ...defaultOptions.queries },
            mutations: { retry: false, ...defaultOptions.mutations },
        },
    });
}
