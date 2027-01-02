/**
 * Users list screen state over the list query and a users query.
 *
 * @author      Ben Carey <bdmc@sinemacula.co.uk>
 * @copyright   2026 Sine Macula Limited
 */

import type { QueryParameters } from '@sinemacula/foundation/http/http-client';
import type { ResourceClient } from '@sinemacula/foundation/query/resource-client';
import type { ListResult, PaginationMeta } from '@sinemacula/foundation/query/envelope';
import type { SortDefault } from '@sinemacula/foundation/query/list-query-definition';
import { useListQuery } from '@sinemacula/foundation-web/query/use-list-query';
import type { UseQueryReturnType } from '@tanstack/vue-query';
import { keepPreviousData, useQuery } from '@tanstack/vue-query';
import type { ComputedRef, Ref } from 'vue';
import { computed, onScopeDispose, ref, watch } from 'vue';

import { api } from '@/services/api';

import { USERS_PAGE_SIZE, userList } from '../queries/user-list';
import type { UserListItem } from '../services/users-api';
import { createUsersClient } from '../services/users-api';

/** Debounce window applied to free-text search input, in milliseconds. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Reactive state and controls for the users list screen.
 */
export interface UsersList {
    /** The rows of the page on screen. */
    readonly rows: ComputedRef<readonly UserListItem[]>;

    /** Pagination metadata for the page on screen, or null before the first response. */
    readonly meta: ComputedRef<PaginationMeta | null>;

    /** The number of the last page, or null before the first response or when the list does not report a total. */
    readonly lastPage: ComputedRef<number | null>;

    /** True while there is no page to show yet, including while waiting to come back online. */
    readonly isPending: Ref<boolean>;

    /** True while a request is in flight. */
    readonly isFetching: Ref<boolean>;

    /** What the latest request failed with when there is no page to show, or null. */
    readonly error: ComputedRef<unknown>;

    /** Two-way bound search field value; debounces into the list query. */
    readonly searchInput: Ref<string>;

    /** The search term currently committed to the list query. */
    readonly searchTerm: ComputedRef<string>;

    /**
     * Commit a search term immediately, bypassing the debounce.
     */
    search(term: string): void;

    /** The active sort, or null when none is set. */
    readonly sort: ComputedRef<SortDefault | null>;

    /**
     * Sort by a column, toggling direction when the column is already active.
     */
    sortBy(column: string): void;

    /** The current 1-based page number. */
    readonly page: ComputedRef<number>;

    /** True when the page on screen is the one asked for and `meta` does not report it as the last. */
    readonly hasNextPage: ComputedRef<boolean>;

    /**
     * Advance to the next page; a no-op while `hasNextPage` is false.
     */
    next(): void;

    /**
     * Go to the previous page, clamped at page 1.
     */
    previous(): void;

    /**
     * Re-run the current request.
     */
    refetch(): Promise<void>;
}

/**
 * A page of users and the parameters it was fetched with.
 */
interface UsersPage {
    /** The query parameters the page was fetched with. */
    readonly parameters: QueryParameters;

    /** The mapped page of users. */
    readonly result: ListResult<UserListItem>;
}

/**
 * Build a search input ref that commits its value once typing settles.
 */
function useSearchDebounce(commit: (term: string) => void, initial: string): Ref<string> {
    const searchInput = ref(initial);
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;

    watch(searchInput, value => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => commit(value), SEARCH_DEBOUNCE_MS);
    });

    onScopeDispose(() => clearTimeout(debounceTimer), true);

    return searchInput;
}

/**
 * Whether two flat query-parameter records hold the same values.
 */
function isEqualParameters(left: QueryParameters, right: QueryParameters): boolean {
    const keys = Object.keys(left);

    return keys.length === Object.keys(right).length && keys.every(key => left[key] === right[key]);
}

/**
 * Query the page of users `parameters` asks for, keeping the previous page on
 * screen while it loads.
 */
function useUsersPage(
    client: ResourceClient<UserListItem>,
    parameters: ComputedRef<QueryParameters>,
): UseQueryReturnType<UsersPage, Error> {
    return useQuery({
        queryKey: ['users', 'list', parameters] as const,
        queryFn: async ({ queryKey: [, , query], signal }): Promise<UsersPage> => ({
            parameters: query,
            result: await client.list(undefined, { query, signal }),
        }),
        placeholderData: keepPreviousData,
    });
}

/**
 * Build the reactive state and controls for the users list screen, loading each
 * page through the query cache and keeping the previous page on screen while
 * the next loads.
 */
export function useUsersList(): UsersList {
    const list = useListQuery(userList);
    const users = useUsersPage(createUsersClient(api()), list.parameters);

    const rows = computed<readonly UserListItem[]>(() => users.data.value?.result.items ?? []);
    const meta = computed<PaginationMeta | null>(() => users.data.value?.result.meta ?? null);
    const error = computed<unknown>(() => (users.data.value === undefined ? users.error.value : null));
    const hasNextPage = computed<boolean>(() => {
        const shown = users.data.value;

        return (
            shown !== undefined &&
            isEqualParameters(shown.parameters, list.parameters.value) &&
            shown.result.meta?.hasMore !== false
        );
    });
    const lastPage = computed<number | null>(() =>
        meta.value?.mode === 'length-aware' ? Math.max(1, Math.ceil(meta.value.total / USERS_PAGE_SIZE)) : null,
    );
    const searchInput = useSearchDebounce(list.search, list.searchTerm.value);

    return {
        rows,
        meta,
        lastPage,
        isPending: users.isPending,
        isFetching: users.isFetching,
        error,
        searchInput,
        searchTerm: list.searchTerm,
        search: list.search,
        sort: list.sort,
        sortBy: list.sortBy,
        page: list.page,
        hasNextPage,
        next: (): void => {
            if (hasNextPage.value) {
                list.next();
            }
        },
        previous: list.previous,
        refetch: async (): Promise<void> => {
            await users.refetch();
        },
    };
}
