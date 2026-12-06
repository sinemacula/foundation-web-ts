/**
 * Injection key for the incident reporting the error boundary and navigation
 * feedback share.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { type InjectionKey, inject } from 'vue';

import type { IncidentReport } from '../reporting/incident-report';
import type { NavigationErrors } from '../router/navigation-errors';

/**
 * The incident reporting the application provides to its components.
 */
export interface ErrorIncidents {
    /** Reports a failure under a fresh reference. */
    readonly report: IncidentReport;

    /** The navigation errors to show. */
    readonly navigation: NavigationErrors;

    /** Whether a navigation error was already handled, forgetting it once asked. */
    readonly isHandled: (error: unknown) => boolean;
}

/** Provides the application's incident reporting to its components. */
export const ERROR_INCIDENTS: InjectionKey<ErrorIncidents> = Symbol('error-incidents');

/**
 * Thrown by the error boundary and navigation error composables outside an
 * application that provides incident reporting.
 */
export class ErrorIncidentsUnavailableError extends Error {
    /**
     * Construct the error naming the composable that needed the reporting.
     */
    constructor(composable: string) {
        super(`${composable} needs the application's incident reporting, so it must run inside the application.`);
        this.name = 'ErrorIncidentsUnavailableError';
    }
}

/**
 * Inject the application's incident reporting; call from `setup()`.
 *
 * @throws {ErrorIncidentsUnavailableError} when the application does not
 * provide it
 */
export function injectErrorIncidents(composable: string): ErrorIncidents {
    const incidents = inject(ERROR_INCIDENTS, null);

    if (incidents === null) {
        throw new ErrorIncidentsUnavailableError(composable);
    }

    return incidents;
}
