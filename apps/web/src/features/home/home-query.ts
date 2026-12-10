import { queryOptions } from '@tanstack/react-query';

import type { HomeResponse, Locale } from '@toasthub/shared';

import { api, unwrap } from '@/api/client';

export const homeQueryKey = ['home'] as const;

/**
 * Home screen query: signed-in users share the exact `['home']` key (for optimistic toast updates),
 * while guests include the active UI locale so the daily fact matches it (SPEC §12 D73).
 */
export function homeQueryOptions(signedIn: boolean, locale: Locale) {
  const queryKey: readonly string[] = signedIn ? homeQueryKey : [...homeQueryKey, 'guest', locale];
  return queryOptions({
    queryKey,
    queryFn: (): Promise<HomeResponse> =>
      signedIn
        ? unwrap(api.GET('/api/v1/home'))
        : unwrap(api.GET('/api/v1/home', { params: { query: { locale } } })),
  });
}

/**
 * The home data as it will be once the `count` toasts being logged are saved, so the counters update at
 * once. The current streak already counts up to yesterday, so only the first toast of the day extends it.
 * The clan streak is left to the refetch: another member may already have toasted today.
 */
export function withLoggedToasts(home: HomeResponse, count: number): HomeResponse {
  if (count === 0 || home.todayCount === null || home.streak === null) return home;
  const todayCount = home.todayCount + count;
  if (home.todayCount > 0) return { ...home, todayCount };
  const current = home.streak.current + 1;
  return {
    ...home,
    todayCount,
    streak: { current, longest: Math.max(home.streak.longest, current) },
  };
}
