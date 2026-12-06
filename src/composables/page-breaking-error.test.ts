/**
 * Unit tests for page-breaking-error.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it } from 'vitest';

import { breaksPage } from './page-breaking-error';

const BREAKING: readonly (readonly [string, string])[] = [
    ['0', 'setup function'],
    ['1', 'render function'],
    ['2', 'watcher getter'],
    ['3', 'watcher callback'],
    ['4', 'watcher cleanup function'],
    ['8', 'directive hook'],
    ['13', 'async component loader'],
    ['14', 'scheduler flush'],
    ['15', 'component update'],
    ['bc', 'beforeCreate hook'],
    ['c', 'created hook'],
    ['bm', 'beforeMount hook'],
    ['m', 'mounted hook'],
    ['bu', 'beforeUpdate hook'],
    ['u', 'updated'],
    ['a', 'activated hook'],
    ['sp', 'serverPrefetch hook'],
    ['ec', 'errorCaptured hook'],
    ['rtc', 'renderTracked hook'],
    ['rtg', 'renderTriggered hook'],
];

const PASSING: readonly (readonly [string, string])[] = [
    ['5', 'native event handler'],
    ['6', 'component event handler'],
    ['7', 'vnode hook'],
    ['9', 'transition hook'],
    ['10', 'app errorHandler'],
    ['11', 'app warnHandler'],
    ['12', 'ref function'],
    ['16', 'app unmount cleanup function'],
    ['bum', 'beforeUnmount hook'],
    ['um', 'unmounted hook'],
    ['da', 'deactivated hook'],
];

describe('breaksPage', () => {
    it.each(BREAKING)('breaks the page for code %s and "%s"', (code, description) => {
        expect(breaksPage(`https://vuejs.org/error-reference/#runtime-${code}`)).toBe(true);
        expect(breaksPage(description)).toBe(true);
    });

    it.each(PASSING)('passes code %s and "%s" on', (code, description) => {
        expect(breaksPage(`https://vuejs.org/error-reference/#runtime-${code}`)).toBe(false);
        expect(breaksPage(description)).toBe(false);
    });

    it.each([
        'https://vuejs.org/error-reference/#runtime-99',
        'https://vuejs.org/error-reference/#runtime-',
        'a future hook',
        '',
        'render function ',
    ])('passes unknown info "%s" on', info => {
        expect(breaksPage(info)).toBe(false);
    });

    it('reads a code only after the production prefix', () => {
        expect(breaksPage('https://example.com/#runtime-1')).toBe(false);
        expect(breaksPage('1')).toBe(false);
    });
});
