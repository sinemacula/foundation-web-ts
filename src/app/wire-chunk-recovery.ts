/**
 * Chunk-load-failure recovery wiring for the bootstrap preset.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import {
    type ChunkErrorRecovery,
    type ChunkErrorRecoveryOptions,
    createChunkErrorRecovery,
} from '../router/chunk-error-recovery';

/**
 * Options for {@link wireChunkRecovery}.
 */
export interface WireChunkRecoveryOptions extends ChunkErrorRecoveryOptions {
    /** Whether recovery is installed at all. Default true. */
    readonly enabled?: boolean;
}

/**
 * Create the chunk-load-failure recovery for the router's navigation errors.
 *
 * @returns the recovery, or null when disabled
 */
export function wireChunkRecovery(options: WireChunkRecoveryOptions): ChunkErrorRecovery | null {
    return (options.enabled ?? true) ? createChunkErrorRecovery(options) : null;
}
