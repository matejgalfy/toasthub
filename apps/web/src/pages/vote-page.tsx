import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';

import {
  isoWeekday,
  localDate,
  TOTW_MAX_VOTES,
  TOTW_RANK_POINTS,
  type TotwBallotCandidate,
  type TotwVoteState,
} from '@toasthub/shared';

import { ApiError, errorMessageKey } from '@/api/errors';
import { PageHeader } from '@/components/page-header';
import { PageSpinner } from '@/components/page-spinner';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { totwVoteQueryOptions, useSubmitTotwVote } from '@/features/toast-of-the-week/totw-api';

const RANK_KEYS = ['vote.rank1', 'vote.rank2', 'vote.rank3'] as const;

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/** Sunday anonymous ranked top-3 voting page (SPEC §4.10 BR-TOTW-2, §9 `/vote`). */
export function VotePage() {
  const { t } = useTranslation();
  const query = useQuery(totwVoteQueryOptions);

  if (query.isPending) {
    return (
      <>
        <PageHeader title={t('vote.title')} />
        <PageSpinner />
      </>
    );
  }
  if (query.isError) {
    return (
      <>
        <PageHeader title={t('vote.title')} />
        <QueryError error={query.error} onRetry={() => void query.refetch()} />
      </>
    );
  }

  return <VoteContent state={query.data} />;
}

function VoteContent({ state }: { state: TotwVoteState }) {
  const { t } = useTranslation();
  // `null` means the draft matches the server's `state.myVotes`.
  const [draft, setDraft] = useState<string[] | null>(null);
  const submit = useSubmitTotwVote();

  if (!state.open) {
    const todayIsSunday = isoWeekday(localDate(new Date())) === 7;
    const title = todayIsSunday ? t('vote.notEnoughTitle') : t('vote.closedTitle');
    const body = todayIsSunday
      ? state.eligibleCount === 1
        ? t('vote.notEnoughOne')
        : t('vote.notEnoughZero')
      : t('vote.closedBody');
    return <EmptyVoteState title={title} body={body} />;
  }

  if (state.candidates.length === 0) {
    return <EmptyVoteState title={t('vote.allYoursTitle')} body={t('vote.allYoursBody')} />;
  }

  const candidateById = new Map(state.candidates.map((c, index) => [c.toastId, { c, index }]));
  // Drop any draft pick that disappeared after a ballot refresh.
  const activePicks = (draft ?? state.myVotes).filter((id) => candidateById.has(id));
  const isDirty = !sameOrder(activePicks, state.myVotes);

  const edit = (next: string[]) => {
    if (!submit.isIdle) submit.reset();
    setDraft(next);
  };

  const pick = (toastId: string) => {
    if (activePicks.includes(toastId) || activePicks.length >= TOTW_MAX_VOTES) return;
    edit([...activePicks, toastId]);
  };

  const remove = (toastId: string) => {
    edit(activePicks.filter((id) => id !== toastId));
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= activePicks.length) return;
    const next = [...activePicks];
    const current = next[index];
    const swapped = next[target];
    if (current === undefined || swapped === undefined) return;
    next[index] = swapped;
    next[target] = current;
    edit(next);
  };

  const save = (toastIds: string[]) => {
    submit.mutate(toastIds, {
      onSuccess: () => {
        setDraft(null);
        toast.success(toastIds.length === 0 ? t('vote.cleared') : t('vote.saved'));
      },
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) {
          setDraft(null);
        }
      },
    });
  };

  const errorText =
    submit.error instanceof ApiError && submit.error.status === 409
      ? t('vote.conflictRefresh')
      : submit.error
        ? t(errorMessageKey(submit.error))
        : null;

  return (
    <>
      <PageHeader title={t('vote.title')} />
      <div className="flex flex-col gap-6">
        <p className="text-sm text-muted-foreground">{t('vote.subtitle')}</p>
        <BallotSummary
          picks={activePicks}
          candidateById={candidateById}
          isDirty={isDirty}
          hasSavedVotes={state.myVotes.length > 0}
          pending={submit.isPending}
          errorText={errorText}
          onMove={move}
          onRemove={remove}
          onSave={() => {
            save(activePicks);
          }}
          onClear={() => {
            save([]);
          }}
        />
        <ul className="grid gap-4 sm:grid-cols-2">
          {state.candidates.map((candidate, index) => {
            const rankIndex = activePicks.indexOf(candidate.toastId);
            return (
              <li key={candidate.toastId}>
                <CandidateCard
                  candidate={candidate}
                  number={index + 1}
                  rankIndex={rankIndex}
                  nextRank={activePicks.length + 1}
                  full={activePicks.length >= TOTW_MAX_VOTES}
                  disabled={submit.isPending}
                  onPick={() => {
                    pick(candidate.toastId);
                  }}
                  onRemove={() => {
                    remove(candidate.toastId);
                  }}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

function EmptyVoteState({ title, body }: { title: string; body: string }) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t('vote.title')} />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{title}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4">
          <p className="text-muted-foreground">{body}</p>
          <Button asChild variant="outline">
            <Link to="/home">{t('vote.backHome')}</Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}

function BallotSummary({
  picks,
  candidateById,
  isDirty,
  hasSavedVotes,
  pending,
  errorText,
  onMove,
  onRemove,
  onSave,
  onClear,
}: {
  picks: string[];
  candidateById: Map<string, { c: TotwBallotCandidate; index: number }>;
  isDirty: boolean;
  hasSavedVotes: boolean;
  pending: boolean;
  errorText: string | null;
  onMove: (index: number, delta: -1 | 1) => void;
  onRemove: (toastId: string) => void;
  onSave: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <h2>{t('vote.ballotTitle')}</h2>
          {isDirty && <span className="text-xs font-normal text-primary">{t('vote.unsaved')}</span>}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t('vote.ballotHint')}</p>
        <ol className="flex flex-col gap-2">
          {RANK_KEYS.map((rankKey, slotIndex) => {
            const toastId = picks[slotIndex];
            const entry = toastId ? candidateById.get(toastId) : undefined;
            return (
              <li
                key={rankKey}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-3 py-2"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="text-sm font-medium whitespace-nowrap">{t(rankKey)}</span>
                  {entry ? (
                    <img
                      src={entry.c.photoUrl}
                      alt={t('vote.photoAlt', { number: entry.index + 1 })}
                      className="size-10 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="text-sm text-muted-foreground">{t('vote.slotEmpty')}</span>
                  )}
                </div>
                {toastId && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || slotIndex === 0}
                      aria-label={t('vote.moveUp')}
                      onClick={() => {
                        onMove(slotIndex, -1);
                      }}
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || slotIndex === picks.length - 1}
                      aria-label={t('vote.moveDown')}
                      onClick={() => {
                        onMove(slotIndex, 1);
                      }}
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending}
                      aria-label={t('vote.removePick')}
                      onClick={() => {
                        onRemove(toastId);
                      }}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {errorText && (
          <p role="alert" className="text-sm text-destructive">
            {errorText}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={pending || !isDirty} onClick={onSave}>
            {pending ? t('vote.saving') : t('vote.save')}
          </Button>
          {(picks.length > 0 || hasSavedVotes) && (
            <Button type="button" variant="outline" disabled={pending} onClick={onClear}>
              {t('vote.clear')}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function CandidateCard({
  candidate,
  number,
  rankIndex,
  nextRank,
  full,
  disabled,
  onPick,
  onRemove,
}: {
  candidate: TotwBallotCandidate;
  number: number;
  rankIndex: number;
  nextRank: number;
  full: boolean;
  disabled: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const picked = rankIndex !== -1;
  const points = picked ? (TOTW_RANK_POINTS[rankIndex] ?? 1) : null;

  return (
    <Card className={picked ? 'h-full gap-3 py-4 ring-2 ring-primary' : 'h-full gap-3 py-4'}>
      <CardContent className="flex h-full flex-col gap-3 px-4">
        <div className="relative">
          <img
            src={candidate.photoUrl}
            alt={t('vote.photoAlt', { number })}
            loading="lazy"
            className="aspect-square w-full rounded-md bg-muted object-cover"
          />
          {picked && points !== null && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
              <Check className="size-3.5" aria-hidden="true" />
              {t('vote.pickedBadge', { rank: rankIndex + 1, count: points })}
            </span>
          )}
        </div>
        {candidate.description && (
          <p className="text-sm wrap-anywhere whitespace-pre-wrap">{candidate.description}</p>
        )}
        <div className="mt-auto pt-1">
          {picked ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              disabled={disabled}
              onClick={onRemove}
            >
              {t('vote.removePick')}
            </Button>
          ) : (
            <Button
              type="button"
              variant="default"
              size="sm"
              className="w-full"
              disabled={disabled || full}
              onClick={onPick}
            >
              {full ? t('vote.ballotFull') : t('vote.pickAs', { rank: nextRank })}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
