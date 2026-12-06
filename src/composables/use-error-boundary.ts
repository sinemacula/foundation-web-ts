/**
 * An error boundary that replaces a broken routed page with the application's
 * error page, reported under a reference the user can quote.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { ComponentInternalInstance, ComponentPublicInstance, ShallowRef } from 'vue';
import { getCurrentInstance, onErrorCaptured, shallowRef, watch } from 'vue';
import { type RouteLocationNormalizedLoaded, useRoute } from 'vue-router';

import type { PageFailure } from '../router/navigation-errors';
import { injectErrorIncidents } from './error-incidents';
import { breaksPage } from './page-breaking-error';

export type { PageFailure } from '../router/navigation-errors';

/**
 * Options for {@link useErrorBoundary}.
 */
export interface ErrorBoundaryOptions {
    /** The part of the route whose change, by a successful navigation, resets the boundary. Default the full path. */
    readonly resetKey?: (route: RouteLocationNormalizedLoaded) => unknown;
}

/**
 * The state of a routed page's error boundary.
 */
export interface ErrorBoundary {
    /** The failure the page is replaced by, or null while the page shows. */
    readonly failure: Readonly<ShallowRef<PageFailure | null>>;

    /**
     * Show the page again, remounting it.
     */
    reset(): void;
}

/**
 * A component's effect scope, which Vue keeps off its public types.
 */
interface ScopedInstance {
    /** The scope the component's effects run in. */
    readonly scope?: EffectScopeState;
}

/**
 * Whether an effect scope still runs.
 */
interface EffectScopeState {
    /** Whether the scope has not been stopped. */
    readonly active: boolean;
}

/**
 * Install an error boundary for the routed page the calling component wraps;
 * call from `setup()`. The component cannot catch its own errors, so it wraps
 * the router view and renders its fallback in place of it.
 *
 * The first failure that breaks the shown page is reported under a fresh
 * reference and latched until a successful navigation changes the reset key or
 * `reset()` is called. A first navigation that failed with an error shows
 * through the same failure. Errors while latched, from event handlers or from a
 * page being left pass on to the application's error handling.
 *
 * @throws {ErrorIncidentsUnavailableError} outside the application
 */
export function useErrorBoundary(options: ErrorBoundaryOptions = {}): ErrorBoundary {
    const incidents = injectErrorIncidents('useErrorBoundary()');
    const boundary = getCurrentInstance();
    const route = useRoute();
    const resetKey = options.resetKey ?? ((current: RouteLocationNormalizedLoaded): unknown => current.fullPath);
    const failure = shallowRef<PageFailure | null>(null);

    onErrorCaptured((error: unknown, instance: ComponentPublicInstance | null, info: string) => {
        if (failure.value !== null || instance === null || !breaksPage(info) || !isShown(instance.$, boundary)) {
            return undefined;
        }

        failure.value = Object.freeze({
            error,
            reference: incidents.report(error, { source: 'error-boundary', info }),
        });

        return false;
    });

    watch(
        () => incidents.navigation.initial.value,
        (initial, previous) => {
            if (initial !== null) {
                failure.value ??= initial;
            } else if (failure.value === previous) {
                failure.value = null;
            }
        },
        { immediate: true },
    );

    watch(
        () => resetKey(route),
        () => {
            failure.value = null;
        },
    );

    return {
        failure,
        reset: () => {
            failure.value = null;
        },
    };
}

/**
 * Whether the component that threw is still shown: neither it nor an ancestor
 * inside the boundary has started unmounting or been deactivated.
 */
function isShown(instance: ComponentInternalInstance, boundary: ComponentInternalInstance | null): boolean {
    for (let current: ComponentInternalInstance | null = instance; current !== boundary; current = current.parent) {
        if (current === null || current.isUnmounted || current.isDeactivated || !isActive(current)) {
            return false;
        }
    }

    return true;
}

/**
 * Whether the component's effect scope still runs; it stops as the component
 * starts unmounting, before the component is marked unmounted.
 */
function isActive(instance: ComponentInternalInstance): boolean {
    return (instance as ScopedInstance).scope?.active !== false;
}
