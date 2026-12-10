import type { UseInfiniteQueryResult } from '@tanstack/react-query';
import { Flag } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';

import { FLAG_REASON_MAX, type FeedItem } from '@toasthub/shared';

import { ApiError, errorMessageKey } from '@/api/errors';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { LoadMore } from '@/components/load-more';
import { PageSpinner } from '@/components/page-spinner';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useSession } from '@/features/auth/session';
import { Comments } from '@/features/comments/comments';
import { useFormat } from '@/i18n/format';
import { cn } from '@/lib/utils';

import { EditDescriptionDialog } from './edit-description-dialog';
import { type FeedData, useReportPhoto, useToggleLike } from './feed-api';

/**
 * Toast sessions, newest first, with 🍞 likes and photo reports (SPEC §4.8, §4.9, §4.14): the global feed
 * on home and a clan's feed. `feed` is the caller's infinite query; `empty` is shown without any session.
 */
export function FeedList({
  feed,
  empty,
}: {
  feed: UseInfiniteQueryResult<FeedData>;
  empty: string;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const user = session.status === 'authenticated' ? session.user : null;
  const like = useToggleLike();
  const [reporting, setReporting] = useState<FeedItem | null>(null);
  const [editing, setEditing] = useState<FeedItem | null>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = feed;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (feed.isPending) return <PageSpinner className="min-h-40" />;
  if (feed.isError) return <QueryError error={feed.error} onRetry={() => void feed.refetch()} />;
  const items = feed.data.pages.flatMap((page) => page.items);
  if (items.length === 0) return <p className="text-muted-foreground">{empty}</p>;

  const toggleLike = (item: FeedItem) => {
    like.mutate(
      { toastId: item.toastId, liked: !item.likedByMe },
      {
        onError: (error) => {
          toast.error(t(errorMessageKey(error)));
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item.sessionId}>
            <FeedItem
              item={item}
              signedIn={user !== null}
              onLike={() => {
                toggleLike(item);
              }}
              onReport={() => {
                setReporting(item);
              }}
              onEditDescription={
                user?.id === item.user.id
                  ? () => {
                      setEditing(item);
                    }
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
      {hasNextPage && (
        <LoadMore label={t('feed.loadMore')} onLoad={loadMore} loading={isFetchingNextPage} />
      )}
      {editing && (
        <EditDescriptionDialog
          key={editing.sessionId}
          item={editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      <ReportDialog
        item={reporting}
        onClose={() => {
          setReporting(null);
        }}
      />
    </div>
  );
}

function FeedItem({
  item,
  signedIn,
  onLike,
  onReport,
  onEditDescription,
}: {
  item: FeedItem;
  signedIn: boolean;
  onLike: () => void;
  onReport: () => void;
  onEditDescription?: () => void;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  const { user } = item;
  const toasts = t('toasts.count', { count: item.count });
  return (
    <Card className="gap-3 py-4">
      <CardContent className="flex flex-col gap-3 px-4">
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
            <span className="text-xs text-muted-foreground">{format.dateTime(item.loggedAt)}</span>
          </div>
          <span className="ml-auto shrink-0 font-semibold tabular-nums">{toasts}</span>
        </div>
        {item.photoUrl && (
          <img
            src={item.photoUrl}
            alt={t('feed.photoAlt', { name: user.displayName, toasts })}
            loading="lazy"
            className="aspect-square w-full rounded-md bg-muted object-cover"
          />
        )}
        {item.description && (
          <p className="wrap-anywhere whitespace-pre-wrap">{item.description}</p>
        )}
        {onEditDescription && (
          <Button
            variant="ghost"
            size="sm"
            className="self-start text-muted-foreground"
            onClick={onEditDescription}
          >
            {t('feed.editDescription')}
          </Button>
        )}
        <div className="flex items-center justify-between gap-2">
          {signedIn ? (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={item.likedByMe}
              onClick={onLike}
              className={cn(
                'tabular-nums',
                item.likedByMe && 'bg-secondary text-secondary-foreground',
              )}
            >
              <span aria-hidden="true" className={cn(!item.likedByMe && 'grayscale')}>
                🍞
              </span>
              {/* Named "Like 3": the visible count must be part of the name (WCAG 2.5.3). */}
              <span className="sr-only">{t('feed.like')}</span>{' '}
              <span>{format.number(item.likeCount)}</span>
            </Button>
          ) : (
            <span className="inline-flex items-center gap-1.5 py-1 text-sm font-medium text-muted-foreground tabular-nums">
              <span aria-hidden="true" className="grayscale">
                🍞
              </span>
              <span className="sr-only">{t('feed.likes')}</span>{' '}
              <span>{format.number(item.likeCount)}</span>
            </span>
          )}
          {/* Only photos can be reported, and only by signed-in users (BR-MOD-3, D73). */}
          {signedIn && item.photoUrl && (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onReport}>
              <Flag aria-hidden="true" />
              {t('feed.report')}
            </Button>
          )}
        </div>
        <Comments toastId={item.toastId} />
      </CardContent>
    </Card>
  );
}

/** Reports a photo with an optional reason. `item` is null while the dialog is closed. */
function ReportDialog({ item, onClose }: { item: FeedItem | null; onClose: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const report = useReportPhoto();
  const [reason, setReason] = useState('');

  const close = () => {
    setReason('');
    report.reset();
    onClose();
  };
  // A photo hidden or removed meanwhile can't be reported any more.
  const gone = report.error instanceof ApiError && report.error.status === 409;

  return (
    <ConfirmDialog
      open={item !== null}
      onCancel={close}
      onConfirm={() => {
        if (!item) return;
        report.mutate(
          { toastId: item.toastId, reason },
          {
            onSuccess: () => {
              toast.success(t('feed.reportDialog.done'));
              close();
            },
          },
        );
      }}
      title={t('feed.reportDialog.title')}
      description={t('feed.reportDialog.description')}
      confirmLabel={t('feed.reportDialog.submit')}
      pending={report.isPending}
      error={report.error}
      errorMessage={gone ? t('feed.reportDialog.gone') : undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-reason`}>{t('feed.reportDialog.reason')}</Label>
        <Textarea
          id={`${id}-reason`}
          rows={3}
          maxLength={FLAG_REASON_MAX}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </div>
    </ConfirmDialog>
  );
}
