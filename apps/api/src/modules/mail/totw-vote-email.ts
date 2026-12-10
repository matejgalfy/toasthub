import type { Locale } from '@toasthub/shared';

import type { RenderedEmail } from './magic-link-email';

export interface TotwVoteEmailContent {
  voteUrl: string;
  settingsUrl: string;
  candidateCount: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function skToastsPhrase(count: number): string {
  if (count === 1) return '1 toast z tohto týždňa čaká na tvoj hlas.';
  if (count >= 2 && count <= 4) {
    return `${String(count)} toasty z tohto týždňa čakajú na tvoj hlas.`;
  }
  return `${String(count)} toastov z tohto týždňa čaká na tvoj hlas.`;
}

function enToastsPhrase(count: number): string {
  return count === 1
    ? '1 toast from this week is waiting for your vote.'
    : `${String(count)} toasts from this week are waiting for your vote.`;
}

export function renderTotwVoteEmail(
  locale: Locale,
  { voteUrl, settingsUrl, candidateCount }: TotwVoteEmailContent,
): RenderedEmail {
  const t =
    locale === 'sk'
      ? {
          subject: 'Hlasuj za Toast týždňa',
          intro: `${skToastsPhrase(candidateCount)} Zoraď až 3 svojich favoritov (1. miesto = 3 body, 2. = 2 body, 3. = 1 bod). Hlasovanie je anonymné a končí dnes o polnoci.`,
          button: 'Hlasovať teraz',
          optOutPrefix: 'Nechceš dostávať tieto nedeľné pripomienky? Vypni ich v ',
          optOutLink: 'nastaveniach',
          optOutSuffix: '.',
        }
      : {
          subject: 'Vote for Toast of the week',
          intro: `${enToastsPhrase(candidateCount)} Rank up to 3 favourites (1st = 3 pts, 2nd = 2 pts, 3rd = 1 pt). Voting is anonymous and closes tonight at midnight.`,
          button: 'Vote now',
          optOutPrefix: "Don't want these Sunday reminders? Turn them off in ",
          optOutLink: 'settings',
          optOutSuffix: '.',
        };

  const voteHref = escapeHtml(voteUrl);
  const settingsHref = escapeHtml(settingsUrl);
  const text = `${t.intro}\n\n${voteUrl}\n\n${t.optOutPrefix}${t.optOutLink}: ${settingsUrl}\n`;
  const html = `<!doctype html>
<html lang="${locale}">
  <body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #3b2a1a">
    <p>${escapeHtml(t.intro)}</p>
    <p><a href="${voteHref}" style="display: inline-block; padding: 12px 20px; background: #c8752a; color: #fff; border-radius: 8px; text-decoration: none">${escapeHtml(t.button)}</a></p>
    <p style="font-size: 13px; word-break: break-all"><a href="${voteHref}">${voteHref}</a></p>
    <p style="font-size: 13px; color: #7a6450">${escapeHtml(t.optOutPrefix)}<a href="${settingsHref}" style="color: #7a6450">${escapeHtml(t.optOutLink)}</a>${escapeHtml(t.optOutSuffix)}</p>
  </body>
</html>
`;
  return { subject: t.subject, text, html };
}
