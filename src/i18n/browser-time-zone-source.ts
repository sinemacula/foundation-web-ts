/**
 * The device time zone read from the browser's `Intl` defaults.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { SystemTimeZoneSource } from '@sinemacula/foundation/i18n/time-zone-service';

/**
 * A {@link SystemTimeZoneSource} that re-reads the zone whenever the page
 * regains focus or becomes visible, since browsers signal no zone change.
 */
export class BrowserTimeZoneSource implements SystemTimeZoneSource {
    /** The window whose focus signals a possible change. */
    readonly #targetWindow: Window;

    /** The document whose visibility signals a possible change. */
    readonly #targetDocument: Document;

    constructor(targetWindow: Window = globalThis.window, targetDocument: Document = globalThis.document) {
        this.#targetWindow = targetWindow;
        this.#targetDocument = targetDocument;
    }

    /**
     * The zone the browser formats dates in by default.
     */
    timeZone(): string {
        return new Intl.DateTimeFormat().resolvedOptions().timeZone;
    }

    /**
     * Subscribe to the page regaining focus or becoming visible.
     *
     * @returns an unsubscribe function
     */
    subscribe(cb: () => void): () => void {
        /**
         * Signal once the page is visible again.
         */
        const onVisibilityChange = (): void => {
            if (this.#targetDocument.visibilityState === 'visible') {
                cb();
            }
        };

        this.#targetWindow.addEventListener('focus', cb);
        this.#targetDocument.addEventListener('visibilitychange', onVisibilityChange);

        return () => {
            this.#targetWindow.removeEventListener('focus', cb);
            this.#targetDocument.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }
}
