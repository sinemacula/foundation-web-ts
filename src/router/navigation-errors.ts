/**
 * Navigation errors: recovered, reported once under a reference, and exposed so
 * the application can show feedback or an in-shell error page.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { type ShallowRef, shallowRef } from 'vue';
import type { NavigationFailure, RouteLocationNormalized, Router } from 'vue-router';
import { isNavigationFailure, NavigationFailureType, START_LOCATION } from 'vue-router';

import type { IncidentReport } from '../reporting/incident-report';
import type { ChunkErrorRecovery } from './chunk-error-recovery';

/**
 * A failure that left no page to show, reported under a reference.
 */
export interface PageFailure {
    /** The error that broke the page. */
    readonly error: unknown;

    /** The reference the failure was reported under, or null when it was not reported under one. */
    readonly reference: string | null;
}

/**
 * A navigation that failed with an error while the current page stayed.
 */
export interface NavigationError extends PageFailure {
    /** The full path the navigation was heading to. */
    readonly path: string;
}

/**
 * The navigation errors the application shows.
 */
export interface NavigationErrors {
    /** The latest error of a navigation from a page, cleared by the next successful navigation. */
    readonly latest: Readonly<ShallowRef<NavigationError | null>>;

    /** The error of a first navigation, which left no page, cleared by the next successful navigation. */
    readonly initial: Readonly<ShallowRef<PageFailure | null>>;

    /**
     * Clear the latest navigation error once the application has shown it.
     */
    dismiss(): void;
}

/**
 * Options for {@link installNavigationErrorHandling}.
 */
export interface NavigationErrorHandlingOptions {
    /** The router whose navigation errors are handled. */
    readonly router: Router;

    /** Reports an error recovery declines under a fresh reference. */
    readonly report: IncidentReport;

    /** Takes over a recoverable error first, or null when nothing recovers. */
    readonly recover: ChunkErrorRecovery | null;
}

/**
 * The installed navigation error handling.
 */
export interface NavigationErrorHandling {
    /** The navigation errors the application shows. */
    readonly errors: NavigationErrors;

    /** Settles once the first navigation shows a page or fails, or resolves the failure that aborted it. */
    readonly firstNavigation: Promise<NavigationFailure | null>;

    /**
     * Whether the error is a navigation error already handled here, forgetting
     * it so a later, separate delivery of the same error is still reported.
     */
    isHandled(error: unknown): boolean;

    /**
     * Remove the router hooks.
     */
    teardown(): void;
}

/**
 * Handle the router's navigation errors before it starts: recovery takes each
 * error first, and an error it declines is reported under a reference and
 * exposed, as the first navigation's failure while no page has been shown, or
 * else as the latest navigation error. Aborted, cancelled and duplicate
 * navigations are not errors.
 */
export function installNavigationErrorHandling(options: NavigationErrorHandlingOptions): NavigationErrorHandling {
    const { router, report, recover } = options;
    const latest = shallowRef<NavigationError | null>(null);
    const initial = shallowRef<PageFailure | null>(null);
    const handled = new WeakSet<object>();

    let settle: (failure: NavigationFailure | null) => void;

    const firstNavigation = new Promise<NavigationFailure | null>(resolve => {
        settle = resolve;
    });

    const removeErrorHandler = router.onError((error: unknown, to: RouteLocationNormalized) => {
        const pageless = router.currentRoute.value === START_LOCATION;

        if (isObject(error)) {
            handled.add(error);
        }

        settle(null);

        if (recover?.(error, to.fullPath) === true) {
            return;
        }

        const reference = report(error, { source: 'router', path: to.fullPath });

        if (pageless) {
            initial.value = Object.freeze({ error, reference });
        } else {
            latest.value = Object.freeze({ error, reference, path: to.fullPath });
        }
    });

    const removeAfterEach = router.afterEach((_to, _from, failure) => {
        if (failure === undefined) {
            latest.value = null;
            initial.value = null;
            settle(null);
        } else if (!isNavigationFailure(failure, NavigationFailureType.cancelled)) {
            settle(failure);
        }
    });

    return {
        errors: {
            latest,
            initial,
            dismiss: () => {
                latest.value = null;
            },
        },
        firstNavigation,
        isHandled: error => isObject(error) && handled.delete(error),
        teardown: () => {
            removeErrorHandler();
            removeAfterEach();
        },
    };
}

/**
 * Whether `value` can be remembered by identity.
 */
function isObject(value: unknown): value is object {
    return (typeof value === 'object' && value !== null) || typeof value === 'function';
}
