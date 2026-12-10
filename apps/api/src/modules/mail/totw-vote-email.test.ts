import { describe, expect, it } from 'vitest';

import { renderTotwVoteEmail } from './totw-vote-email';

describe('renderTotwVoteEmail', () => {
  it('renders English and Slovak emails with vote and settings links', () => {
    const en = renderTotwVoteEmail('en', {
      voteUrl: 'https://toasthub.live/vote',
      settingsUrl: 'https://toasthub.live/settings',
      candidateCount: 6,
    });
    expect(en.subject).toBe('Vote for Toast of the week');
    expect(en.text).toContain('6 toasts from this week are waiting for your vote.');
    expect(en.text).toContain('https://toasthub.live/vote');
    expect(en.text).toContain('https://toasthub.live/settings');
    expect(en.html).toContain('href="https://toasthub.live/vote"');
    expect(en.html).toContain('href="https://toasthub.live/settings"');

    const skFew = renderTotwVoteEmail('sk', {
      voteUrl: 'https://toasthub.live/vote',
      settingsUrl: 'https://toasthub.live/settings',
      candidateCount: 3,
    });
    expect(skFew.subject).toBe('Hlasuj za Toast týždňa');
    expect(skFew.text).toContain('3 toasty z tohto týždňa čakajú na tvoj hlas.');

    const skMany = renderTotwVoteEmail('sk', {
      voteUrl: 'https://toasthub.live/vote',
      settingsUrl: 'https://toasthub.live/settings',
      candidateCount: 5,
    });
    expect(skMany.text).toContain('5 toastov z tohto týždňa čaká na tvoj hlas.');
  });

  it('escapes HTML characters in URLs', () => {
    const mail = renderTotwVoteEmail('en', {
      voteUrl: 'https://example.test/vote?a=1&b="x"',
      settingsUrl: 'https://example.test/settings?c=<y>',
      candidateCount: 2,
    });
    expect(mail.html).toContain('https://example.test/vote?a=1&amp;b=&quot;x&quot;');
    expect(mail.html).toContain('https://example.test/settings?c=&lt;y&gt;');
  });
});
