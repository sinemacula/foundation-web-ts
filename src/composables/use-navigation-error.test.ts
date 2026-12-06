/**
 * Unit tests for use-navigation-error.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, shallowRef } from 'vue';

import type { NavigationError } from '../router/navigation-errors';
import { ERROR_INCIDENTS } from './error-incidents';
import { useNavigationError } from './use-navigation-error';

/** What running the composable produced. */
interface Outcome {
    /** The composable's result, when it returned. */
    result: ReturnType<typeof useNavigationError> | null;

    /** The error it threw, when it threw. */
    thrown: unknown;
}

/**
 * Run the composable in a component, with or without incident reporting.
 */
function runInApp(provide: boolean): Outcome {
    const outcome: Outcome = {
        result: null,
        thrown: null,
    };
    const latest = shallowRef<NavigationError | null>({ error: new Error('guard'), reference: 'R-1', path: '/x' });
    const dismiss = vi.fn(() => {
        latest.value = null;
    });
    const app = createApp(
        defineComponent({
            setup() {
                outcome.result = useNavigationError();

                return () => null;
            },
        }),
    );

    if (provide) {
        app.provide(ERROR_INCIDENTS, {
            report: vi.fn(),
            navigation: { latest, initial: shallowRef(null), dismiss },
            isHandled: () => false,
        });
    }

    app.config.errorHandler = error => {
        outcome.thrown = error;
    };
    app.config.warnHandler = () => undefined;
    app.mount(document.createElement('div'));
    app.unmount();

    return outcome;
}

describe('useNavigationError', () => {
    it('exposes the latest navigation error and dismisses it', () => {
        const { result } = runInApp(true);

        expect(result?.latest.value).toMatchObject({ reference: 'R-1', path: '/x' });

        result?.dismiss();

        expect(result?.latest.value).toBeNull();
    });

    it('throws a named error outside an application providing incident reporting', () => {
        const { thrown } = runInApp(false);

        expect(thrown).toMatchObject({
            name: 'ErrorIncidentsUnavailableError',
            message:
                "useNavigationError() needs the application's incident reporting, so it must run inside the application.",
        });
    });
});
