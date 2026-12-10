import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { PageHeader } from '@/components/page-header';
import { PageSpinner } from '@/components/page-spinner';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useSession } from '@/features/auth/session';
import { GlobalFeed } from '@/features/feed/global-feed';
import { HomeCards } from '@/features/home/home-cards';
import { homeQueryOptions } from '@/features/home/home-query';
import { LogToastButton } from '@/features/home/log-toast-button';
import { useLocale } from '@/i18n';

export function HomePage() {
  const { t } = useTranslation();
  const session = useSession();
  const locale = useLocale();
  const signedIn = session.status === 'authenticated';
  const home = useQuery(homeQueryOptions(signedIn, locale));
  return (
    <>
      {/* No visible title on home; it still names the page and the browser tab. */}
      <PageHeader title={t('pages.home.title')} className="sr-only" />
      <div className="flex flex-col gap-4">
        {/* Usable before the counters load: logging never waits for /home. */}
        {signedIn ? <LogToastButton /> : <GuestWelcomeCard />}
        {home.isPending ? (
          <PageSpinner />
        ) : home.isError ? (
          <QueryError error={home.error} onRetry={() => void home.refetch()} />
        ) : (
          <HomeCards home={home.data} signedIn={signedIn} />
        )}
        {/* Under the Toast of the week, the last of the home cards (SPEC §4.14). */}
        <GlobalFeed />
      </div>
    </>
  );
}

/** Compact sign-in banner shown to guests in place of "+ Toast" and the personal streak cards (D73). */
function GuestWelcomeCard() {
  const { t } = useTranslation();
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 text-center">
        <span aria-hidden="true" className="text-5xl">
          🍞
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="text-2xl font-bold tracking-tight">{t('app.name')}</h2>
          <p className="max-w-sm text-muted-foreground">{t('home.guest.tagline')}</p>
        </div>
        <Button asChild size="lg">
          <Link to="/login">{t('home.guest.cta')}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
