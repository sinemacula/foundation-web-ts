/**
 * Which of Vue's component errors break the page they happen on.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

const PRODUCTION_INFO = 'https://vuejs.org/error-reference/#runtime-';

// Event handlers never break the page, nor do unmount, deactivate, vnode and
// transition hooks, which can run for a page being left even when a shown
// component reports them.
const PAGE_BREAKING_CODES = new Set([
    '0',
    '1',
    '2',
    '3',
    '4',
    '8',
    '12',
    '13',
    '14',
    '15',
    'bc',
    'c',
    'bm',
    'm',
    'bu',
    'u',
    'a',
    'sp',
    'ec',
    'rtc',
    'rtg',
]);

const PAGE_BREAKING_DESCRIPTIONS = new Set([
    'setup function',
    'render function',
    'watcher getter',
    'watcher callback',
    'watcher cleanup function',
    'directive hook',
    'ref function',
    'async component loader',
    'scheduler flush',
    'component update',
    'beforeCreate hook',
    'created hook',
    'beforeMount hook',
    'mounted hook',
    'beforeUpdate hook',
    'updated',
    'activated hook',
    'serverPrefetch hook',
    'errorCaptured hook',
    'renderTracked hook',
    'renderTriggered hook',
]);

/**
 * Whether Vue's error info, a code in production and a description in
 * development, names an error that breaks the page.
 */
export function breaksPage(info: string): boolean {
    return info.startsWith(PRODUCTION_INFO)
        ? PAGE_BREAKING_CODES.has(info.slice(PRODUCTION_INFO.length))
        : PAGE_BREAKING_DESCRIPTIONS.has(info);
}
