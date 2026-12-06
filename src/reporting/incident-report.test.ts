/**
 * Unit tests for incident reports.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';

import { BreadcrumbTrail } from '@sinemacula/foundation/reporting/breadcrumb-trail';
import type { ErrorReporter } from '@sinemacula/foundation/reporting/error-reporter';
import { createIncidentReport } from './incident-report';

/** Build an error reporter whose methods are spies. */
function fakeReporter(): ErrorReporter {
    return { captureError: vi.fn(), captureMessage: vi.fn(), setUser: vi.fn() };
}

describe('createIncidentReport', () => {
    const failure = new Error('page broke');

    it('reports under a fresh reference and returns it', () => {
        const reporter = fakeReporter();
        const references = ['AAAA-0001', 'AAAA-0002'];
        const report = createIncidentReport(reporter, () => references.shift() ?? '');

        expect(report(failure, { source: 'error-boundary' })).toBe('AAAA-0001');
        expect(report(failure, { source: 'error-boundary' })).toBe('AAAA-0002');
        expect(reporter.captureError).toHaveBeenNthCalledWith(1, failure, {
            source: 'error-boundary',
            reference: 'AAAA-0001',
        });
    });

    it('attaches the breadcrumbs when a trail is given', () => {
        const reporter = fakeReporter();
        const trail = new BreadcrumbTrail(10, () => 0);

        trail.add({ category: 'navigation', message: '/users' });
        createIncidentReport(reporter, () => 'AAAA-0001', trail)(failure, { source: 'router' });

        expect(reporter.captureError).toHaveBeenCalledWith(failure, {
            source: 'router',
            reference: 'AAAA-0001',
            breadcrumbs: trail.list(),
        });
    });

    it('reports without a reference when the generator throws', () => {
        const reporter = fakeReporter();
        const report = createIncidentReport(reporter, () => {
            throw new Error('no randomness');
        });

        expect(report(failure, { source: 'router' })).toBeNull();
        expect(reporter.captureError).toHaveBeenCalledWith(failure, { source: 'router' });
    });

    it('returns null without throwing when the reporter throws', () => {
        const reporter = fakeReporter();

        vi.mocked(reporter.captureError).mockImplementation(() => {
            throw new Error('reporter down');
        });

        expect(createIncidentReport(reporter, () => 'AAAA-0001')(failure, { source: 'router' })).toBeNull();
    });
});
