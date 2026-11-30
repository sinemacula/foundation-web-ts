/**
 * Unit tests for browser-time-zone-source.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';

import { BrowserTimeZoneSource } from './browser-time-zone-source';

/** A document stand-in whose visibility the test sets. */
interface TestDocument extends EventTarget {
    /** Whether the page is visible. */
    visibilityState: DocumentVisibilityState;
}

/** A source and the window stand-in it listens to. */
interface SourceUnderTest {
    /** The source under test. */
    readonly source: BrowserTimeZoneSource;

    /** The window stand-in whose focus the test signals. */
    readonly targetWindow: EventTarget;
}

/** Build a document stand-in in the given visibility state. */
function makeDocument(visibilityState: DocumentVisibilityState = 'visible'): TestDocument {
    return Object.assign(new EventTarget(), { visibilityState });
}

/** Build a source over a fresh window stand-in and the given document. */
function makeSource(targetDocument: TestDocument): SourceUnderTest {
    const targetWindow = new EventTarget();

    return {
        source: new BrowserTimeZoneSource(targetWindow as Window, targetDocument as unknown as Document),
        targetWindow,
    };
}

describe('BrowserTimeZoneSource', () => {
    it('reads the zone the browser formats dates in by default', () => {
        const { source } = makeSource(makeDocument());

        expect(source.timeZone()).toBe(new Intl.DateTimeFormat().resolvedOptions().timeZone);
    });

    it('defaults to the global window and document', () => {
        const source = new BrowserTimeZoneSource();
        const cb = vi.fn();
        const unsubscribe = source.subscribe(cb);

        globalThis.window.dispatchEvent(new Event('focus'));
        unsubscribe();
        globalThis.window.dispatchEvent(new Event('focus'));

        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('signals when the window regains focus', () => {
        const { source, targetWindow } = makeSource(makeDocument());
        const cb = vi.fn();

        source.subscribe(cb);
        targetWindow.dispatchEvent(new Event('focus'));

        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('signals when the page becomes visible, not when it is hidden', () => {
        const targetDocument = makeDocument('hidden');
        const { source } = makeSource(targetDocument);
        const cb = vi.fn();

        source.subscribe(cb);
        targetDocument.dispatchEvent(new Event('visibilitychange'));

        expect(cb).not.toHaveBeenCalled();

        targetDocument.visibilityState = 'visible';
        targetDocument.dispatchEvent(new Event('visibilitychange'));

        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('stops signalling once unsubscribed', () => {
        const targetDocument = makeDocument();
        const { source, targetWindow } = makeSource(targetDocument);
        const cb = vi.fn();

        source.subscribe(cb)();
        targetWindow.dispatchEvent(new Event('focus'));
        targetDocument.dispatchEvent(new Event('visibilitychange'));

        expect(cb).not.toHaveBeenCalled();
    });
});
