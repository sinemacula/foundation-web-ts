/**
 * Reports a user-facing failure under a fresh reference the user can quote.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { BreadcrumbTrail } from '@sinemacula/foundation/reporting/breadcrumb-trail';
import type { ErrorReporter } from '@sinemacula/foundation/reporting/error-reporter';

/**
 * Report a failure under a fresh reference, never throwing.
 *
 * @returns the reference the failure was reported under, or null when it was
 * not reported under one
 */
export type IncidentReport = (error: unknown, context: Readonly<Record<string, unknown>>) => string | null;

/**
 * Create an incident report sending to `reporter`, with the trail's breadcrumbs
 * when one is given.
 */
export function createIncidentReport(
    reporter: ErrorReporter,
    createReference: () => string,
    trail?: BreadcrumbTrail,
): IncidentReport {
    return (error, context) => {
        const reference = generate(createReference);

        try {
            reporter.captureError(error, {
                ...context,
                ...(reference === null ? {} : { reference }),
                ...(trail === undefined ? {} : { breadcrumbs: trail.list() }),
            });
        } catch {
            return null;
        }

        return reference;
    };
}

/**
 * Generate a reference, or null when the generator throws.
 */
function generate(createReference: () => string): string | null {
    try {
        return createReference();
    } catch {
        return null;
    }
}
