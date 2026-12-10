import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
  addDays,
  type LocalDate,
  type ToastOfTheWeek,
  ToastOfTheWeekStatus,
  TotwDecisionMethod,
} from '@toasthub/shared';

import { UserAvatar } from '@/components/user-avatar';
import { useSession } from '@/features/auth/session';
import { useFormat } from '@/i18n/format';

/** "19 Oct – 25 Oct 2026" for the week starting on `weekStart`. */
export function useWeekLabel() {
  const { t } = useTranslation();
  const format = useFormat();
  return (weekStart: LocalDate) =>
    t('totw.week', {
      start: format.localDate(weekStart, { day: 'numeric', month: 'short' }),
      end: format.localDate(addDays(weekStart, 6), { dateStyle: 'medium' }),
    });
}

function useOutcomeLabel(entry: ToastOfTheWeek): string | null {
  const { t } = useTranslation();
  if (entry.decisionMethod === TotwDecisionMethod.voted && entry.winningPoints !== null) {
    return t('totw.wonPoints', { count: entry.winningPoints });
  }
  if (entry.decisionMethod === TotwDecisionMethod.random_fallback) {
    return t('totw.randomFallback');
  }
  if (entry.decisionMethod === TotwDecisionMethod.sole_candidate) {
    return t('totw.soleCandidate');
  }
  return null;
}

/**
 * One finalized week: the winning photo, its owner and outcome, or why there is none (SPEC §4.10).
 * On home the photo is usually the largest thing on screen, so `eager` loads it at once (LCP).
 */
export function TotwEntry({ entry, eager = false }: { entry: ToastOfTheWeek; eager?: boolean }) {
  const { t } = useTranslation();
  const signedIn = useSession().status === 'authenticated';
  const week = useWeekLabel()(entry.weekStart);
  const outcome = useOutcomeLabel(entry);

  if (entry.status !== ToastOfTheWeekStatus.won || !entry.toast) {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{week}</p>
        <p className="text-muted-foreground">
          {entry.status === ToastOfTheWeekStatus.removed ? t('totw.removed') : t('totw.none')}
        </p>
      </div>
    );
  }

  const { user } = entry.toast;
  return (
    <div className="flex flex-col gap-3">
      <img
        src={entry.toast.photoUrl}
        alt={t('totw.photoAlt', { name: user.displayName })}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        className="aspect-square w-full rounded-md bg-muted object-cover"
      />
      <div className="flex items-center gap-3">
        <UserAvatar name={user.displayName} avatarId={user.avatarId} size="sm" />
        <div className="flex min-w-0 flex-col">
          {signedIn ? (
            <Link to={`/u/${user.id}`} className="font-medium wrap-break-word hover:underline">
              {user.displayName}
            </Link>
          ) : (
            <span className="font-medium wrap-break-word">{user.displayName}</span>
          )}
          <span className="text-xs text-muted-foreground">
            {outcome ? `${week} · ${outcome}` : week}
          </span>
        </div>
      </div>
    </div>
  );
}
