/**
 * The latest navigation error, for the application's navigation feedback.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { NavigationErrors } from '../router/navigation-errors';
import { injectErrorIncidents } from './error-incidents';

export type { NavigationError, NavigationErrors } from '../router/navigation-errors';

/**
 * The navigation errors to give feedback on; call from `setup()`. `latest`
 * holds the error of a navigation that failed while its page stayed, reported
 * under a reference, until a successful navigation or `dismiss()` clears it. A
 * first navigation that failed shows through the error boundary instead.
 *
 * @throws {ErrorIncidentsUnavailableError} outside the application
 */
export function useNavigationError(): Pick<NavigationErrors, 'latest' | 'dismiss'> {
    const { navigation } = injectErrorIncidents('useNavigationError()');

    return { latest: navigation.latest, dismiss: navigation.dismiss };
}
