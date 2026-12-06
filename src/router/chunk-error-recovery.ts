/**
 * Router recovery from the chunk-load failures a stale deploy leaves behind.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { Router } from 'vue-router';

import type { KeyValueStorage } from '@sinemacula/foundation/storage/key-value-storage';
import { BrowserStorage } from '../storage/browser-storage';

const CHUNK_ERROR_MESSAGE_PATTERN =
    /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i;
const DEFAULT_WINDOW_MS = 60_000;
const STORAGE_KEY = 'chunk-recovery.reloaded-at';

/**
 * Options for recovering a router from chunk-load failures.
 */
export interface ChunkErrorRecoveryOptions {
    /** The router whose navigation errors are inspected and recovered. */
    readonly router: Router;

    /** Per-tab storage surviving a reload that records the last recovery; null or unwritable storage disables reloading. */
    readonly storage: KeyValueStorage | null;

    /** Performs the recovery reload; defaults to a full document load of the router's URL for `targetPath`. */
    readonly reload?: (targetPath: string) => void;

    /** Resolves the current epoch milliseconds; defaults to `Date.now`. */
    readonly clock?: () => number;

    /** The reload-loop guard window in milliseconds; defaults to sixty seconds. */
    readonly windowMs?: number;
}

/**
 * Recovers a failed navigation to `targetPath`.
 *
 * @returns whether recovery took the failure over by reloading the document
 */
export type ChunkErrorRecovery = (error: unknown, targetPath: string) => boolean;

/**
 * Create a recovery that reloads the document on a chunk-load failure at most
 * once per tab within `windowMs`, declining every other error, a chunk failure
 * inside the window, and one it cannot record or reload for. It never throws.
 */
export function createChunkErrorRecovery(options: ChunkErrorRecoveryOptions): ChunkErrorRecovery {
    const { router, storage } = options;
    const reload = options.reload ?? ((targetPath: string): void => reloadDocument(router.resolve(targetPath).href));
    const clock = options.clock ?? Date.now;
    const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;

    /**
     * Reload for a recoverable chunk failure outside the guard window.
     */
    const attemptRecovery = (error: unknown, targetPath: string): boolean => {
        if (!isChunkLoadError(error) || storage === null) {
            return false;
        }

        const now = clock();
        const lastReloadAt = Number(storage.get(STORAGE_KEY) ?? Number.NaN);
        const elapsed = now - lastReloadAt;

        if (elapsed >= 0 && elapsed < windowMs) {
            return false;
        }

        storage.set(STORAGE_KEY, String(now));

        if (storage.get(STORAGE_KEY) !== String(now)) {
            return false;
        }

        reload(targetPath);

        return true;
    };

    return (error, targetPath) => {
        try {
            return attemptRecovery(error, targetPath);
        } catch {
            return false;
        }
    };
}

/**
 * Whether `error` is the browser's dynamic-import failure for a missing chunk,
 * or the bundler's failure to preload a missing stylesheet.
 */
export function isChunkLoadError(error: unknown): boolean {
    return error instanceof Error && CHUNK_ERROR_MESSAGE_PATTERN.test(error.message);
}

/**
 * The tab's session storage for the recovery guard, or null when the browser
 * refuses access to it.
 */
export function tabRecoveryStorage(targetWindow: Window): KeyValueStorage | null {
    try {
        return new BrowserStorage(targetWindow.sessionStorage);
    } catch {
        return null;
    }
}

/**
 * Load `href` as a full document so the browser fetches the current
 * `index.html` and the chunks it references; a target differing from the
 * current URL only by fragment would not reload, so it is reloaded explicitly.
 */
function reloadDocument(href: string): void {
    const location = globalThis.location;
    const current = new URL(location.href);
    const target = new URL(href, current);
    const sameDocument = target.pathname === current.pathname && target.search === current.search;

    location.assign(target.href);

    if (sameDocument && target.hash !== '') {
        location.reload();
    }
}
