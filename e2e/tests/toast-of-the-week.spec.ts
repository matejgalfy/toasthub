import { expect, test } from '@playwright/test';

import { signUp } from '../support/auth.js';
import { execute } from '../support/db.js';
import { logToasts } from '../support/toasts.js';

// Last week's Monday in Europe/Bratislava, the week the home card shows.
const LAST_WEEK = `date_trunc('week', now() AT TIME ZONE 'Europe/Bratislava')::date - 7`;

test("last week's voted winner shows on home with points and read-only admin results", async ({
  page,
}) => {
  const name = `Winner ${String(Date.now())}`;
  const email = await signUp(page, name);

  // Settings lets the user opt out of the Sunday voting reminder email (BR-TOTW-3).
  await page.goto('/settings');
  const emailToggle = page.getByRole('checkbox', { name: 'Sunday Toast of the week voting email' });
  await expect(emailToggle).toBeChecked();
  await emailToggle.uncheck();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.reload();
  await expect(emailToggle).not.toBeChecked();

  await page.goto('/home');
  await logToasts(page);

  // Finalize last week with our toast as the voted winner (6 pts, 2 voters), as the Monday job would.
  await execute(`
    WITH moved AS (
      UPDATE toast SET eaten_at = ((${LAST_WEEK}) + 2 + time '12:00') AT TIME ZONE 'Europe/Bratislava'
      WHERE user_id = (SELECT id FROM "user" WHERE email = '${email}') AND photo_key IS NOT NULL
      RETURNING id
    )
    INSERT INTO toast_of_the_week (week_start, toast_id, decision_method, winning_points, voter_count)
    SELECT ${LAST_WEEK}, id, 'voted', 6, 2 FROM moved
    ON CONFLICT (week_start) DO UPDATE
      SET toast_id = EXCLUDED.toast_id,
          drawn_at = now(),
          drawn_by = NULL,
          decision_method = EXCLUDED.decision_method,
          winning_points = EXCLUDED.winning_points,
          voter_count = EXCLUDED.voter_count
  `);

  await page.reload();
  const card = page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole('heading', { name: 'Toast of the week' }) });
  await expect(card.getByRole('img', { name: `Toast of the week by ${name}` })).toBeVisible();
  await expect(card.getByRole('link', { name, exact: true })).toBeVisible();
  await expect(card.getByText(/Won with 6 pts/)).toBeVisible();

  // Admin TOTW page shows read-only detailed results and no redraw button (BR-TOTW-5).
  await execute(`UPDATE "user" SET role = 'admin' WHERE email = '${email}'`);
  await page.goto('/admin/totw');
  await expect(page.getByRole('button', { name: /Draw/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show detailed results' }).first().click();
  await expect(page.getByText('Individual voter ballots stay secret.')).toBeVisible();
  await expect(page.getByText('Winner', { exact: true }).first()).toBeVisible();
});
