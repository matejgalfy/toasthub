import { Check, Lightbulb, Trophy, Vote } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import type { HomeResponse, HomeTotwVoting, Streak } from '@toasthub/shared';

import { ClanAvatar } from '@/components/clan-avatar';
import { StatCard } from '@/components/stat-card';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TotwEntry } from '@/features/toast-of-the-week/totw-entry';
import { useFormat } from '@/i18n/format';

/** The streaks (when signed in), the fact of the day, Sunday voting card and Toast of the week (SPEC §9 `/home`). */
export function HomeCards({ home, signedIn }: { home: HomeResponse; signedIn: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {home.streak !== null && (
        <div className="grid grid-cols-2 gap-3">
          {/* Announces the new streak after "+ Toast". */}
          <StreakCard label={t('home.streak.label')} streak={home.streak} live />
          {home.clan && home.clanStreak && (
            <Link
              to={`/clans/${home.clan.id}`}
              className="rounded-xl transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&>*]:hover:bg-accent"
            >
              <StreakCard
                label={t('home.clanStreak.label')}
                streak={home.clanStreak}
                media={<ClanAvatar name={home.clan.name} avatarId={home.clan.avatarId} size="sm" />}
              />
            </Link>
          )}
        </div>
      )}
      {home.fact && (
        <InfoCard icon={<Lightbulb aria-hidden="true" />} title={t('home.fact.title')}>
          <p>{home.fact.text}</p>
        </InfoCard>
      )}
      {home.totwVoting && <SundayVotingCard voting={home.totwVoting} signedIn={signedIn} />}
      <InfoCard icon={<Trophy aria-hidden="true" />} title={t('home.toastOfTheWeek.title')}>
        {home.toastOfTheWeek ? (
          <TotwEntry entry={home.toastOfTheWeek} eager />
        ) : (
          <p className="text-muted-foreground">{t('home.toastOfTheWeek.empty')}</p>
        )}
      </InfoCard>
    </>
  );
}

function SundayVotingCard({ voting, signedIn }: { voting: HomeTotwVoting; signedIn: boolean }) {
  const { t } = useTranslation();
  if (!signedIn) {
    return (
      <InfoCard icon={<Vote aria-hidden="true" />} title={t('home.totwVoting.title')}>
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            {t('home.totwVoting.guestBody', { count: voting.eligibleCount })}
          </p>
          <div>
            <Button asChild>
              <Link to="/login" state={{ from: { pathname: '/vote' } }}>
                {t('home.totwVoting.guestCta')}
              </Link>
            </Button>
          </div>
        </div>
      </InfoCard>
    );
  }
  return (
    <InfoCard icon={<Vote aria-hidden="true" />} title={t('home.totwVoting.title')}>
      <div className="flex flex-col gap-3">
        {voting.votableCount === 0 ? (
          <p className="text-muted-foreground">
            {t('home.totwVoting.allYours', { count: voting.eligibleCount })}
          </p>
        ) : (
          <>
            <p className="text-muted-foreground">
              {t('home.totwVoting.body', { count: voting.votableCount })}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild variant={voting.hasVoted ? 'outline' : 'default'}>
                <Link to="/vote">
                  {voting.hasVoted ? t('home.totwVoting.changeCta') : t('home.totwVoting.cta')}
                </Link>
              </Button>
              {voting.hasVoted && (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-primary">
                  <Check className="size-4" aria-hidden="true" />
                  {t('home.totwVoting.votedBadge')}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </InfoCard>
  );
}

function StreakCard({
  label,
  streak,
  media,
  live,
}: {
  label: string;
  streak: Streak;
  media?: ReactNode;
  live?: boolean;
}) {
  const { t } = useTranslation();
  const format = useFormat();
  return (
    <StatCard
      label={label}
      value={format.number(streak.current)}
      unit={t('home.streak.unit', { count: streak.current })}
      hint={t('home.streak.longest', { value: format.number(streak.longest) })}
      media={media}
      live={live}
      centered
      className="h-full"
    />
  );
}

function InfoCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 [&_svg]:size-5 [&_svg]:text-primary">
          {icon}
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
