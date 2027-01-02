/**
 * Unit tests for the useListQuery composable.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import { describe, expect, it, vi } from 'vitest';

import type { ApiQuery } from '@sinemacula/foundation/query/api-query';
import type { ListFilter } from '@sinemacula/foundation/query/list-filter';
import { filter } from '@sinemacula/foundation/query/list-filter';
import { defineListQuery } from '@sinemacula/foundation/query/list-query-definition';
import { QueryError } from '@sinemacula/foundation/query/query-error';
import type { ListQuery } from './use-list-query';
import { useListQuery } from './use-list-query';

/**
 * Parse the `filters` parameter back to an object.
 */
function parsedFilters(params: Record<string, unknown>): unknown {
    if (params['filters'] === undefined) {
        return {};
    }

    return JSON.parse(String(params['filters']));
}

/**
 * Build a wire object, keeping $-prefixed keys out of object literals.
 */
function wire(entries: ReadonlyArray<readonly [string, unknown]>): Record<string, unknown> {
    return Object.fromEntries(entries);
}

const sharedDefinition = defineListQuery({
    filters: {
        status: filter.equals('status'),
        name: filter.equals('name'),
        ids: filter.anyOf('id'),
        ageRange: filter.between('age'),
        minAge: filter.atLeast('age'),
        maxAge: filter.atMost('age'),
        active: filter.boolean('active'),
        hasEmail: filter.present('email'),
        tags: filter.contains('tags'),
        authorName: filter.equals('posts.author.name'),
    },
    search: filter.search(),
    sortable: ['name', 'createdAt', 'age'],
    defaultSort: { column: 'name', direction: 'asc' },
    pageSize: 10,
});

type SharedListQuery = ListQuery<NonNullable<(typeof sharedDefinition)['filters']>>;

describe('useListQuery', () => {
    describe('initial state', () => {
        it('starts on page 1', () => {
            const { page } = useListQuery(sharedDefinition);

            expect(page.value).toBe(1);
        });

        it('starts with no active filters', () => {
            const { filterValues } = useListQuery(sharedDefinition);

            expect(filterValues.value).toEqual({});
        });

        it('starts with an empty search term', () => {
            const { searchTerm } = useListQuery(sharedDefinition);

            expect(searchTerm.value).toBe('');
        });

        it('starts with no explicit sort (null)', () => {
            const { sort } = useListQuery(sharedDefinition);

            expect(sort.value).toBeNull();
        });

        it('applies default pageSize of 25 when not specified', () => {
            const { parameters } = useListQuery(defineListQuery({}));

            expect(parameters.value['limit']).toBe(25);
        });

        it('applies the definition pageSize', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['limit']).toBe(10);
        });

        it('accepts a page size of one', () => {
            const { parameters } = useListQuery(defineListQuery({ pageSize: 1 }));

            expect(parameters.value['limit']).toBe(1);
        });

        it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
            'rejects the page size %s',
            pageSize => {
                expect(() => useListQuery(defineListQuery({ pageSize }))).toThrowError(
                    new QueryError(`The page size must be a positive safe integer, received ${pageSize}.`),
                );
            },
        );

        it('applies the defaultSort when no explicit sort is set', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['order']).toBe('name');
        });

        it('emits page 1 initially', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['page']).toBe(1);
        });

        it('emits no filters parameter when no filters are set', () => {
            const { parameters } = useListQuery(defineListQuery({}));

            expect(parameters.value['filters']).toBeUndefined();
        });
    });

    describe('base', () => {
        it('applies the base function first', () => {
            const definition = defineListQuery({
                base: q => q.fieldsFor('users', ['id', 'name']),
            });
            const { parameters } = useListQuery(definition);

            expect(parameters.value['fields[users]']).toBe('id,name');
        });

        it('applies base before filters', () => {
            const definition = defineListQuery({
                base: q => q.where('tenant', 'acme'),
                filters: {
                    status: filter.equals('status'),
                },
            });
            const { parameters, setFilter } = useListQuery(definition);

            setFilter('status', 'active');

            const filters = parsedFilters(parameters.value);

            expect(filters).toEqual({ tenant: 'acme', status: 'active' });
        });

        it('ANDs a filter on a base field beside the base scope instead of replacing it', () => {
            const definition = defineListQuery({
                base: q => q.where('tenant', 'acme').where('status', 'active'),
                filters: { tenant: filter.equals('tenant'), status: filter.equals('status') },
                search: filter.search(),
            });
            const { parameters, setFilter, search } = useListQuery(definition);

            setFilter('tenant', 'other');
            setFilter('status', 'active');
            search('ann');

            expect(parsedFilters(parameters.value)).toEqual(
                wire([
                    ['tenant', 'acme'],
                    ['status', 'active'],
                    ['$and', [{ tenant: 'other' }]],
                ]),
            );
            expect(parameters.value['search']).toBe('ann');
        });
    });

    describe('setFilter - equals', () => {
        it('applies the filter to the compiled query', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');

            expect(parsedFilters(parameters.value)).toEqual({ status: 'active' });
        });

        it('updates filterValues', () => {
            const { filterValues, setFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');

            expect(filterValues.value.status).toBe('active');
        });

        it('resets page to 1 when a filter is set', () => {
            const { page, setFilter, goTo } = useListQuery(sharedDefinition);

            goTo(3);
            setFilter('status', 'active');

            expect(page.value).toBe(1);
        });

        it('applying multiple filters accumulates them', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            setFilter('name', 'alice');

            const filters = parsedFilters(parameters.value);

            expect(filters).toEqual(
                wire([
                    ['status', 'active'],
                    ['name', 'alice'],
                ]),
            );
        });
    });

    describe('setFilter - throwing filter', () => {
        it('throws without committing the filter or resetting the page', () => {
            const definition = defineListQuery({
                filters: {
                    status: filter.equals('status'),
                    broken: filter.custom<string>(() => {
                        throw new RangeError('unsupported value');
                    }),
                },
            });
            const { parameters, filterValues, page, setFilter, goTo } = useListQuery(definition);

            setFilter('status', 'active');
            goTo(3);

            expect(() => setFilter('broken', 'x')).toThrowError(RangeError);
            expect(filterValues.value).toEqual({ status: 'active' });
            expect(page.value).toBe(3);
            expect(parsedFilters(parameters.value)).toEqual({ status: 'active' });
        });
    });

    describe('setFilter - dot-path relation nesting', () => {
        it('nests posts.author.name correctly', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            setFilter('authorName', 'Alice');

            expect(parsedFilters(parameters.value)).toEqual({ posts: { author: { name: 'Alice' } } });
        });
    });

    describe('setFilter - boolean false', () => {
        it('emits false as a real equality filter, not a clear', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            setFilter('active', false);

            expect(parsedFilters(parameters.value)).toEqual({ active: false });
        });

        it('includes false in filterValues', () => {
            const { filterValues, setFilter } = useListQuery(sharedDefinition);

            setFilter('active', false);

            expect(filterValues.value.active).toBe(false);
        });
    });

    describe('setFilter - operators', () => {
        it.each<[string, (setFilter: SharedListQuery['setFilter']) => void, Record<string, unknown>]>([
            ['present true as $notNull', set => set('hasEmail', true), wire([['email', wire([['$notNull', true]])]])],
            ['present false as $null', set => set('hasEmail', false), wire([['email', wire([['$null', true]])]])],
            ['anyOf as $in', set => set('ids', [1, 2, 3]), wire([['id', wire([['$in', [1, 2, 3]]])]])],
            ['between as $between', set => set('ageRange', [18, 65]), wire([['age', wire([['$between', [18, 65]]])]])],
            ['atLeast as $ge', set => set('minAge', 18), wire([['age', wire([['$ge', 18]])]])],
            ['atMost as $le', set => set('maxAge', 65), wire([['age', wire([['$le', 65]])]])],
            ['contains a scalar', set => set('tags', 'news'), wire([['tags', wire([['$contains', 'news']])]])],
            [
                'contains an array',
                set => set('tags', ['news', 'sport']),
                wire([['tags', wire([['$contains', ['news', 'sport']]])]]),
            ],
        ])('applies %s', (_label, apply, expected) => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            apply(setFilter);

            expect(parsedFilters(parameters.value)).toEqual(expected);
        });
    });

    describe('setFilter - null clears', () => {
        it('setFilter(name, null) clears the filter', () => {
            const { parameters, filterValues, setFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            setFilter('status', null);

            expect(parsedFilters(parameters.value)).toEqual({});
            expect(filterValues.value.status).toBeUndefined();
        });

        it('setFilter(name, null) resets page to 1', () => {
            const { page, setFilter, goTo } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            goTo(5);
            setFilter('status', null);

            expect(page.value).toBe(1);
        });
    });

    describe('clearFilter', () => {
        it('removes the named filter', () => {
            const { parameters, setFilter, clearFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            clearFilter('status');

            expect(parsedFilters(parameters.value)).toEqual({});
        });

        it('resets page to 1 when a filter is cleared', () => {
            const { page, setFilter, clearFilter, goTo } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            goTo(4);
            clearFilter('status');

            expect(page.value).toBe(1);
        });

        it('is a no-op when the filter is not set', () => {
            const { page, filterValues, clearFilter, goTo } = useListQuery(sharedDefinition);
            const before = filterValues.value;

            goTo(3);
            clearFilter('status');

            expect(page.value).toBe(3);
            expect(filterValues.value).toBe(before);
        });
    });

    describe('clearFilters', () => {
        it('removes all active filters', () => {
            const { parameters, filterValues, setFilter, clearFilters } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            setFilter('name', 'alice');
            clearFilters();

            expect(parsedFilters(parameters.value)).toEqual({});
            expect(filterValues.value).toEqual({});
        });

        it('resets page to 1', () => {
            const { page, setFilter, clearFilters, goTo } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            goTo(5);
            clearFilters();

            expect(page.value).toBe(1);
        });

        it('is a no-op when no filters are active (page not reset)', () => {
            const { page, filterValues, clearFilters, goTo } = useListQuery(sharedDefinition);
            const before = filterValues.value;

            goTo(3);
            clearFilters();

            expect(page.value).toBe(3);
            expect(filterValues.value).toBe(before);
        });
    });

    describe('search', () => {
        it('compiles the search term into the query', () => {
            const { parameters, search } = useListQuery(sharedDefinition);

            search('alice');

            expect(parameters.value['search']).toBe('alice');
            expect(parameters.value['filters']).toBeUndefined();
        });

        it('updates searchTerm', () => {
            const { searchTerm, search } = useListQuery(sharedDefinition);

            search('bob');

            expect(searchTerm.value).toBe('bob');
        });

        it('resets page to 1', () => {
            const { page, search, goTo } = useListQuery(sharedDefinition);

            goTo(4);
            search('alice');

            expect(page.value).toBe(1);
        });

        it("clears the search when called with ''", () => {
            const { parameters, searchTerm, search } = useListQuery(sharedDefinition);

            search('alice');
            search('');

            expect(searchTerm.value).toBe('');
            expect(parameters.value['search']).toBeUndefined();
        });

        it('does not emit the search term when it is empty', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['search']).toBeUndefined();
        });

        it('invokes a custom search filter only with a non-empty term', () => {
            const apply = vi.fn((query: ApiQuery, term: string) => query.where('name', term));
            const { parameters, search } = useListQuery(defineListQuery({ search: filter.custom(apply) }));

            expect(parameters.value['filters']).toBeUndefined();

            search('');

            expect(parameters.value['filters']).toBeUndefined();
            expect(apply).not.toHaveBeenCalled();

            search('x');

            expect(parsedFilters(parameters.value)).toEqual({ name: 'x' });
            expect(apply).toHaveBeenLastCalledWith(expect.anything(), 'x');
        });
    });

    describe('sortBy - defaultSort', () => {
        it('emits defaultSort when no explicit sort has been set', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['order']).toBe('name');
        });

        it('emits no order when there is no defaultSort and no explicit sort', () => {
            const definition = defineListQuery({ sortable: ['name'] });
            const { parameters } = useListQuery(definition);

            expect(parameters.value['order']).toBeUndefined();
        });
    });

    describe('sortBy - explicit sort', () => {
        it('sets an explicit ascending sort', () => {
            const { parameters, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt', 'asc');

            expect(parameters.value['order']).toBe('createdAt');
        });

        it('sets an explicit descending sort', () => {
            const { parameters, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt', 'desc');

            expect(parameters.value['order']).toBe('createdAt:desc');
        });

        it('updates the sort computed ref', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt', 'desc');

            expect(sort.value).toEqual({ column: 'createdAt', direction: 'desc' });
        });

        it('overrides the defaultSort', () => {
            const { parameters, sortBy } = useListQuery(sharedDefinition);

            sortBy('age', 'desc');

            expect(parameters.value['order']).toBe('age:desc');
        });

        it('resets page to 1', () => {
            const { page, sortBy, goTo } = useListQuery(sharedDefinition);

            goTo(3);
            sortBy('age', 'asc');

            expect(page.value).toBe(1);
        });
    });

    describe('sortBy - toggle', () => {
        it('defaults to asc on first call without explicit direction', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt');

            expect(sort.value).toEqual({ column: 'createdAt', direction: 'asc' });
        });

        it('toggles from asc to desc when the same column is called again', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt');
            sortBy('createdAt');

            expect(sort.value).toEqual({ column: 'createdAt', direction: 'desc' });
        });

        it('toggles from desc to asc on the third call', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt');
            sortBy('createdAt');
            sortBy('createdAt');

            expect(sort.value).toEqual({ column: 'createdAt', direction: 'asc' });
        });

        it('explicit direction overrides toggle and does not flip', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt');
            sortBy('createdAt', 'desc');

            expect(sort.value).toEqual({ column: 'createdAt', direction: 'desc' });
        });

        it('switching to a different column resets to asc without direction', () => {
            const { sort, sortBy } = useListQuery(sharedDefinition);

            sortBy('createdAt', 'desc');
            sortBy('age');

            expect(sort.value).toEqual({ column: 'age', direction: 'asc' });
        });
    });

    describe('sortBy - non-sortable column', () => {
        it('throws an Error naming the rejected column and the allowed list', () => {
            const { sortBy } = useListQuery(sharedDefinition);

            expect(() => sortBy('unknown')).toThrowError(
                "Cannot sort by 'unknown'. Allowed columns: 'name', 'createdAt', 'age'.",
            );
        });

        it('allows any column when sortable is undefined', () => {
            const definition = defineListQuery({});
            const { parameters, sortBy } = useListQuery(definition);

            sortBy('anyColumn', 'asc');

            expect(parameters.value['order']).toBe('anyColumn');
        });
    });

    describe('next', () => {
        it('advances to the next page', () => {
            const { page, next } = useListQuery(sharedDefinition);

            next();

            expect(page.value).toBe(2);
        });

        it('stops at the largest safe page', () => {
            const { page, parameters, goTo, next } = useListQuery(sharedDefinition);

            goTo(Number.MAX_SAFE_INTEGER - 1);
            next();
            next();

            expect(page.value).toBe(Number.MAX_SAFE_INTEGER);
            expect(parameters.value['page']).toBe(Number.MAX_SAFE_INTEGER);
        });

        it('does not touch filters or sort', () => {
            const { parameters, setFilter, next } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            next();

            expect(parsedFilters(parameters.value)).toEqual({ status: 'active' });
        });
    });

    describe('previous', () => {
        it('goes to the previous page', () => {
            const { page, goTo, previous } = useListQuery(sharedDefinition);

            goTo(5);
            previous();

            expect(page.value).toBe(4);
        });

        it('is clamped at page 1', () => {
            const { page, previous } = useListQuery(sharedDefinition);

            previous();

            expect(page.value).toBe(1);
        });
    });

    describe('goTo', () => {
        it('jumps to the specified page', () => {
            const { page, goTo } = useListQuery(sharedDefinition);

            goTo(7);

            expect(page.value).toBe(7);
        });

        it('is clamped at page 1', () => {
            const { page, goTo } = useListQuery(sharedDefinition);

            goTo(-5);

            expect(page.value).toBe(1);
        });

        it('is clamped at the largest safe page', () => {
            const { page, parameters, goTo } = useListQuery(sharedDefinition);

            goTo(1e20);

            expect(page.value).toBe(Number.MAX_SAFE_INTEGER);
            expect(parameters.value['page']).toBe(Number.MAX_SAFE_INTEGER);
        });

        it('truncates a fractional page', () => {
            const { page, parameters, goTo } = useListQuery(sharedDefinition);

            goTo(2.9);

            expect(page.value).toBe(2);
            expect(parameters.value['page']).toBe(2);
        });

        it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
            'ignores the non-finite page %s',
            target => {
                const { page, goTo, next, previous } = useListQuery(sharedDefinition);

                goTo(3);
                goTo(target);

                expect(page.value).toBe(3);

                next();

                expect(page.value).toBe(4);

                previous();
                previous();

                expect(page.value).toBe(2);
            },
        );

        it('does not touch filters', () => {
            const { filterValues, setFilter, goTo } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            goTo(3);

            expect(filterValues.value.status).toBe('active');
        });
    });

    describe('page reset behaviour', () => {
        it('resets to 1 when a filter changes', () => {
            const { page, setFilter, goTo } = useListQuery(sharedDefinition);

            goTo(5);
            setFilter('status', 'active');

            expect(page.value).toBe(1);
        });

        it('resets to 1 when search changes', () => {
            const { page, search, goTo } = useListQuery(sharedDefinition);

            goTo(5);
            search('alice');

            expect(page.value).toBe(1);
        });

        it('resets to 1 when sort changes', () => {
            const { page, sortBy, goTo } = useListQuery(sharedDefinition);

            goTo(5);
            sortBy('createdAt', 'desc');

            expect(page.value).toBe(1);
        });

        it('keeps the page when a refinement overrides the change', () => {
            const { page, refine, search, goTo } = useListQuery(sharedDefinition);

            refine(q => q.search('fixed'));
            goTo(3);
            search('ignored');

            expect(page.value).toBe(3);
        });

        it('does not reset on next/previous/goTo', () => {
            const { page, setFilter, next, previous, goTo } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            goTo(4);
            next();

            expect(page.value).toBe(5);

            previous();

            expect(page.value).toBe(4);
        });
    });

    describe('refine', () => {
        it('appends a persistent advanced refinement after standard steps', () => {
            const { parameters, refine } = useListQuery(sharedDefinition);

            refine(q => q.aggregatesFor('users', ['posts_count']));

            expect(parameters.value['aggregates[users]']).toBe('posts_count');
        });

        it('multiple refinements are applied in call order', () => {
            const { parameters, refine } = useListQuery(sharedDefinition);

            refine(q => q.aggregatesFor('users', ['posts_count']));
            refine(q => q.fieldsFor('users', ['id', 'name']));

            expect(parameters.value['aggregates[users]']).toBe('posts_count');
            expect(parameters.value['fields[users]']).toBe('id,name');
        });

        it('refinements persist across filter changes', () => {
            const { parameters, setFilter, refine } = useListQuery(sharedDefinition);

            refine(q => q.aggregatesFor('users', ['posts_count']));
            setFilter('status', 'active');

            expect(parameters.value['aggregates[users]']).toBe('posts_count');
        });

        it('refinements are applied after sort and pagination', () => {
            const definition = defineListQuery({});
            const { parameters, refine } = useListQuery(definition);

            refine(q => q.fieldsFor('users', ['id']));

            expect(parameters.value['fields[users]']).toBe('id');
        });
    });

    describe('reset', () => {
        it('clears all active filters', () => {
            const { filterValues, setFilter, reset } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            reset();

            expect(filterValues.value).toEqual({});
        });

        it('clears the search term', () => {
            const { searchTerm, search, reset } = useListQuery(sharedDefinition);

            search('alice');
            reset();

            expect(searchTerm.value).toBe('');
        });

        it('clears the explicit sort (null)', () => {
            const { sort, sortBy, reset } = useListQuery(sharedDefinition);

            sortBy('age', 'desc');
            reset();

            expect(sort.value).toBeNull();
        });

        it('resets page to 1', () => {
            const { page, goTo, reset } = useListQuery(sharedDefinition);

            goTo(5);
            reset();

            expect(page.value).toBe(1);
        });

        it('clears all refinements', () => {
            const { parameters, refine, reset } = useListQuery(sharedDefinition);

            refine(q => q.aggregatesFor('users', ['posts_count']));
            reset();

            expect(parameters.value['aggregates[users]']).toBeUndefined();
        });

        it('restores defaultSort after reset', () => {
            const { parameters, sortBy, reset } = useListQuery(sharedDefinition);

            sortBy('age', 'desc');
            reset();

            expect(parameters.value['order']).toBe('name');
        });

        it('restores no filters, no search, no order when definition has no defaults', () => {
            const definition = defineListQuery({});
            const { parameters, search, sortBy, reset } = useListQuery(definition);

            search('test');
            sortBy('anyCol');
            reset();

            expect(parameters.value['search']).toBeUndefined();
            expect(parameters.value['order']).toBeUndefined();
        });
    });

    describe('compile order', () => {
        it('applies filters before search', () => {
            const { parameters, setFilter, search } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            search('alice');

            expect(parsedFilters(parameters.value)).toEqual({ status: 'active' });
            expect(parameters.value['search']).toBe('alice');
        });

        it('applies search before sort (both present in output)', () => {
            const { parameters, search, sortBy } = useListQuery(sharedDefinition);

            search('alice');
            sortBy('createdAt', 'desc');

            expect(parameters.value['order']).toBe('createdAt:desc');
            expect(parameters.value['search']).toBe('alice');
        });

        it('emits limit and page after filters/sort', () => {
            const { parameters } = useListQuery(sharedDefinition);

            expect(parameters.value['limit']).toBe(10);
            expect(parameters.value['page']).toBe(1);
        });
    });

    describe('reactivity', () => {
        it('parameters.value changes after setFilter', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);
            const before = parameters.value['filters'];

            setFilter('status', 'active');

            expect(parameters.value['filters']).not.toBe(before);
        });

        it('parameters.value changes after search', () => {
            const { parameters, search } = useListQuery(sharedDefinition);
            const before = parameters.value['search'];

            search('alice');

            expect(parameters.value['search']).not.toBe(before);
        });

        it('parameters.value changes after sortBy', () => {
            const { parameters, sortBy } = useListQuery(sharedDefinition);

            sortBy('age', 'desc');

            expect(parameters.value['order']).toBe('age:desc');
        });

        it('parameters.value changes after goTo', () => {
            const { parameters, goTo } = useListQuery(sharedDefinition);

            goTo(3);

            expect(parameters.value['page']).toBe(3);
        });

        it('parameters.value changes after refine', () => {
            const { parameters, refine } = useListQuery(sharedDefinition);

            refine(q => q.aggregatesFor('users', ['posts_count']));

            expect(parameters.value['aggregates[users]']).toBe('posts_count');
        });

        it('parameters.value changes after reset', () => {
            const { parameters, setFilter, reset } = useListQuery(sharedDefinition);

            setFilter('status', 'active');

            const before = parameters.value['filters'];

            reset();

            expect(parameters.value['filters']).not.toBe(before);
        });

        it.each([
            [
                'setting a filter to its current value',
                (list: SharedListQuery): void => list.setFilter('status', 'active'),
            ],
            ['setting a filter to an equal array', (list: SharedListQuery): void => list.setFilter('ids', [1, 2])],
            ['adding trailing whitespace to the search', (list: SharedListQuery): void => list.search('alice ')],
            ['re-applying the default sort', (list: SharedListQuery): void => list.sortBy('name', 'asc')],
        ])('keeps the same query, parameters and page when %s', (_, change) => {
            const list = useListQuery(sharedDefinition);

            list.setFilter('status', 'active');
            list.setFilter('ids', [1, 2]);
            list.search('alice');
            list.goTo(3);

            const query = list.query.value;
            const parameters = list.parameters.value;

            change(list);

            expect(list.query.value).toBe(query);
            expect(list.parameters.value).toBe(parameters);
            expect(list.page.value).toBe(3);
        });

        it('keeps the same query when reset leaves it at its defaults', () => {
            const list = useListQuery(sharedDefinition);
            const query = list.query.value;

            list.reset();

            expect(list.query.value).toBe(query);
        });
    });

    describe('custom filter', () => {
        it('applies via the escape hatch', () => {
            const definition = defineListQuery({
                filters: {
                    priority: filter.custom<number>((q, value) => q.where('priority', '$ge', value)),
                },
            });
            const { parameters, setFilter } = useListQuery(definition);

            setFilter('priority', 5);

            expect(parsedFilters(parameters.value)).toEqual(wire([['priority', wire([['$ge', 5]])]]));
        });
    });

    describe('class-based filters and values', () => {
        /**
         * A money value object holding its amount in a private field.
         */
        class Money {
            /** The amount in minor units. */
            readonly #minor: number;

            /**
             * Create a money value from minor units.
             */
            constructor(minor: number) {
                this.#minor = minor;
            }

            /**
             * Return the amount in minor units.
             */
            toMinor(): number {
                return this.#minor;
            }
        }

        /**
         * A minimum-price filter holding its field in a private field.
         */
        class MinimumPriceFilter implements ListFilter<Money> {
            /** The API field the filter applies to. */
            readonly #field: string;

            /**
             * Create the filter for an API field.
             */
            constructor(field: string) {
                this.#field = field;
            }

            /**
             * Apply a lower bound on the field.
             */
            apply(query: ApiQuery, value: Money): ApiQuery {
                return query.where(this.#field, '$ge', value.toMinor());
            }
        }

        it('compiles a filter class and a value object with private fields', () => {
            const definition = defineListQuery({ filters: { minPrice: new MinimumPriceFilter('price') } });
            const { parameters, filterValues, setFilter } = useListQuery(definition);
            const price = new Money(1500);

            setFilter('minPrice', price);

            expect(parsedFilters(parameters.value)).toEqual(wire([['price', wire([['$ge', 1500]])]]));
            expect(filterValues.value.minPrice).toBe(price);
        });
    });

    describe('pageSize defaults', () => {
        it('defaults to 25 when pageSize is not specified', () => {
            const definition = defineListQuery({ filters: { status: filter.equals('status') } });
            const { parameters } = useListQuery(definition);

            expect(parameters.value['limit']).toBe(25);
        });

        it('uses the explicit pageSize from the definition', () => {
            const definition = defineListQuery({ pageSize: 50 });
            const { parameters } = useListQuery(definition);

            expect(parameters.value['limit']).toBe(50);
        });
    });

    describe('defineListQuery freeze', () => {
        it('returns a frozen object', () => {
            const def = defineListQuery({ pageSize: 20 });

            expect(Object.isFrozen(def)).toBe(true);
        });

        it('frozen definition is still usable by useListQuery', () => {
            const def = defineListQuery({
                filters: { status: filter.equals('status') },
                pageSize: 5,
            });
            const { parameters, setFilter } = useListQuery(def);

            setFilter('status', 'active');

            expect(parsedFilters(parameters.value)).toEqual({ status: 'active' });
            expect(parameters.value['limit']).toBe(5);
        });
    });

    describe('defensive guard branches', () => {
        it('ignores setFilter for a key missing from the definition', () => {
            const definition = defineListQuery({
                filters: { status: filter.equals('status') },
            });
            const { parameters, setFilter } = useListQuery(definition);
            const setFilterUnsafe = setFilter as (name: string, value: unknown) => void;

            setFilterUnsafe('nonExistentKey', 'value');

            expect(parameters.value['filters']).toBeUndefined();
        });

        it('ignores the search term when the definition has no search filter', () => {
            const definition = defineListQuery({
                filters: { status: filter.equals('status') },
            });
            const { parameters, search } = useListQuery(definition);

            search('alice');

            expect(parameters.value['filters']).toBeUndefined();
        });
    });

    describe('filter insertion order', () => {
        it('applies filters in the order they were set', () => {
            const { parameters, setFilter } = useListQuery(sharedDefinition);

            setFilter('status', 'active');
            setFilter('name', 'alice');

            const filters = parsedFilters(parameters.value) as Record<string, unknown>;
            const keys = Object.keys(filters);

            expect(keys.indexOf('status')).toBeLessThan(keys.indexOf('name'));
        });
    });
});
