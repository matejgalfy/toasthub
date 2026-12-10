import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import { api, unwrap } from '@/api/client';
import { ApiError } from '@/api/errors';
import { homeQueryKey } from '@/features/home/home-query';

export const totwQueryKey = ['toast-of-the-week'] as const;
export const totwVoteQueryKey = [...totwQueryKey, 'vote'] as const;

/** Finalized weeks, newest first, a page at a time (`GET /toast-of-the-week`). */
export const totwHistoryQueryOptions = infiniteQueryOptions({
  queryKey: totwQueryKey,
  queryFn: ({ pageParam }) =>
    unwrap(
      api.GET('/api/v1/toast-of-the-week', {
        params: { query: pageParam ? { cursor: pageParam } : {} },
      }),
    ),
  initialPageParam: null as string | null,
  getNextPageParam: (page) => page.nextCursor,
});

/** Current Sunday anonymous ballot and caller's saved picks (`GET /toast-of-the-week/vote`). */
export const totwVoteQueryOptions = queryOptions({
  queryKey: totwVoteQueryKey,
  queryFn: () => unwrap(api.GET('/api/v1/toast-of-the-week/vote')),
});

/** Replaces or clears (`[]`) the caller's ranked top-3 Sunday ballot (`PUT /toast-of-the-week/vote`). */
export function useSubmitTotwVote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (toastIds: string[]) =>
      unwrap(api.PUT('/api/v1/toast-of-the-week/vote', { body: { toastIds } })),
    onSuccess: (state) => {
      queryClient.setQueryData(totwVoteQueryKey, state);
      void queryClient.invalidateQueries({ queryKey: homeQueryKey });
    },
    onError: (error) => {
      // Voting closed or a candidate was moderated mid-Sunday: refresh the ballot.
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: totwVoteQueryKey });
        void queryClient.invalidateQueries({ queryKey: homeQueryKey });
      }
    },
  });
}
