/**
 * Unit tests for error references.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';

import { createErrorReference } from './error-reference';

describe('createErrorReference', () => {
    it('formats two groups of four unambiguous characters', () => {
        expect(createErrorReference()).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    });

    it('maps each random byte onto the alphabet', () => {
        const random = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation(array => {
            (array as Uint8Array).set([0, 1, 31, 32, 255, 18, 10, 30]);

            return array;
        });

        try {
            expect(createErrorReference()).toBe('01Z0-ZJAY');
        } finally {
            random.mockRestore();
        }
    });
});
