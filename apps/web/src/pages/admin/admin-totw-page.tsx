import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
  type AdminTotwCandidateResult,
  type LocalDate,
  type ToastOfTheWeek,
  TotwDecisionMethod,
} from '@toasthub/shared';

import { LoadMore } from '@/components/load-more';
import { PageHeader } from '@/components/page-header';
import { PageSpinner } from '@/components/page-spinner';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { UserAvatar } from '@/components/user-avatar';
import { adminTotwResultsQueryOptions } from '@/features/admin/admin-api';
import { totwHistoryQueryOptions } from '@/features/toast-of-the-week/totw-api';
import { TotwEntry, useWeekLabel } from '@/features/toast-of-the-week/totw-entry';

/** Read-only Toast of the week history and detailed voting results (SPEC §4.10 BR-TOTW-5, §4.13). */
export function AdminTotwPage() {
  const { t } = useTranslation();
  const history = useInfiniteQuery(totwHistoryQueryOptions);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = history;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (history.isPending) {
    return (
      <>
        <PageHeader title={t('admin.nav.totw')} />
        <PageSpinner className="min-h-40" />
      </>
    );
  }
  if (history.isError) {
    return (
      <>
        <PageHeader title={t('admin.nav.totw')} />
        <QueryError error={history.error} onRetry={() => void history.refetch()} />
      </>
    );
  }

  const items = history.data.pages.flatMap((page) => page.items);
  return (
    <>
      <PageHeader title={t('admin.nav.totw')} />
      <section className="flex flex-col gap-4">
        <h2 className="font-semibold">{t('admin.totw.history')}</h2>
        {items.length === 0 ? (
          <p className="text-muted-foreground">{t('totw.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {items.map((entry) => (
              <li key={entry.weekStart}>
                <WeekResultCard entry={entry} />
              </li>
            ))}
          </ul>
        )}
        {hasNextPage && (
          <LoadMore label={t('totw.loadMore')} onLoad={loadMore} loading={isFetchingNextPage} />
        )}
      </section>
    </>
  );
}

function decisionMethodLabel(
  t: ReturnType<typeof useTranslation>['t'],
  method: TotwDecisionMethod | null,
): string {
  switch (method) {
    case TotwDecisionMethod.voted:
      return t('admin.totw.methodVoted');
    case TotwDecisionMethod.sole_candidate:
      return t('admin.totw.methodSole');
    case TotwDecisionMethod.random_fallback:
      return t('admin.totw.methodRandom');
    case null:
      return t('admin.totw.methodLegacy');
  }
}

function WeekResultCard({ entry }: { entry: ToastOfTheWeek }) {
  const { t } = useTranslation();
  const weekLabel = useWeekLabel()(entry.weekStart);
  const [expanded, setExpanded] = useState(false);

  return (
    <Card className="py-4">
      <CardContent className="flex flex-col gap-4 px-4">
        <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
          <TotwEntry entry={entry} />
          <div className="flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h3 className="font-semibold">{weekLabel}</h3>
              <p className="text-sm text-muted-foreground">
                {decisionMethodLabel(t, entry.decisionMethod)} ·{' '}
                {t('totw.voters', { count: entry.voterCount })}
              </p>
            </div>
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-expanded={expanded}
                onClick={() => {
                  setExpanded((open) => !open);
                }}
              >
                {expanded ? (
                  <>
                    <ChevronUp className="size-4" aria-hidden="true" />
                    {t('admin.totw.hideResults')}
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-4" aria-hidden="true" />
                    {t('admin.totw.showResults')}
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
        {expanded && <DetailedResults weekStart={entry.weekStart} />}
      </CardContent>
    </Card>
  );
}

function DetailedResults({ weekStart }: { weekStart: LocalDate }) {
  const { t } = useTranslation();
  const query = useQuery(adminTotwResultsQueryOptions(weekStart));

  if (query.isPending) return <PageSpinner className="min-h-24" />;
  if (query.isError) {
    return <QueryError error={query.error} onRetry={() => void query.refetch()} />;
  }

  const { candidates } = query.data;
  if (candidates.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin.totw.noCandidates')}</p>;
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className="text-xs text-muted-foreground">{t('admin.totw.secretBallotsNote')}</p>
      <ol className="flex flex-col gap-3">
        {candidates.map((candidate) => (
          <li key={candidate.toastId}>
            <CandidateResultRow candidate={candidate} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function CandidateResultRow({ candidate }: { candidate: AdminTotwCandidateResult }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="w-7 text-center text-sm font-semibold text-muted-foreground">
          #{candidate.rank}
        </span>
        {candidate.photoUrl && (
          <img
            src={candidate.photoUrl}
            alt={t('totw.photoAlt', { name: candidate.user.displayName })}
            loading="lazy"
            className="size-14 shrink-0 rounded-md bg-muted object-cover"
          />
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <UserAvatar
              name={candidate.user.displayName}
              avatarId={candidate.user.avatarId}
              size="sm"
            />
            <Link
              to={`/u/${candidate.user.id}`}
              className="font-medium wrap-break-word hover:underline"
            >
              {candidate.user.displayName}
            </Link>
            {candidate.isWinner && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                {t('admin.totw.winnerBadge')}
              </span>
            )}
            {candidate.removed && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                {t('admin.totw.removedBadge')}
              </span>
            )}
            {candidate.photoHidden && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                {t('admin.totw.hiddenBadge')}
              </span>
            )}
          </div>
          {candidate.description && (
            <p className="text-xs wrap-anywhere whitespace-pre-wrap text-muted-foreground">
              {candidate.description}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-col items-end gap-0.5 text-right">
        <span className="font-semibold">{t('admin.totw.points', { count: candidate.points })}</span>
        <span className="text-xs text-muted-foreground">
          {t('admin.totw.breakdown', {
            first: candidate.firstPlaceVotes,
            second: candidate.secondPlaceVotes,
            third: candidate.thirdPlaceVotes,
          })}
        </span>
      </div>
    </div>
  );
}
