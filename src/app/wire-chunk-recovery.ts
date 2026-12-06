/**
 * Chunk-load-failure recovery wiring for the bootstrap preset.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { Router } from 'vue-router';

import { type ChunkErrorRecovery, createChunkErrorRecovery } from '../router/chunk-error-recovery';
import type { KeyValueStorage } from '@sinemacula/foundation/storage/key-value-storage';

/**
 * Options for {@link wireChunkRecovery}.
 */
export interface WireChunkRecoveryOptions {
    /** The router whose URLs recovery reloads at. */
    readonly router: Router;

    /** Per-tab storage recording the last recovery reload; null disables reloading. */
    readonly storage: KeyValueStorage | null;

    /** Whether recovery is installed at all. Default true. */
    readonly enabled?: boolean;

    /** Performs the recovery reload; defaults to a full document navigation. */
    readonly reload?: (path: string) => void;

    /** Resolves the current time; defaults to `Date.now`. */
    readonly clock?: () => number;

    /** The reload-loop guard window in milliseconds. */
    readonly windowMs?: number;
}

/**
 * Create the chunk-load-failure recovery for the router's navigation errors.
 *
 * @returns the recovery, or null when disabled
 */
export function wireChunkRecovery(options: WireChunkRecoveryOptions): ChunkErrorRecovery | null {
    if (!(options.enabled ?? true)) {
        return null;
    }

    return createChunkErrorRecovery({
        router: options.router,
        storage: options.storage,
        ...(options.reload === undefined ? {} : { reload: options.reload }),
        ...(options.clock === undefined ? {} : { clock: options.clock }),
        ...(options.windowMs === undefined ? {} : { windowMs: options.windowMs }),
    });
}
