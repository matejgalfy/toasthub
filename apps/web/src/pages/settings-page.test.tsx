import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, mockApi } from '@/test/api';
import { renderWithApp } from '@/test/render';
import { testSession, testUser } from '@/test/sessions';

import { SettingsPage } from './settings-page';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SettingsPage', () => {
  it('lets the user opt out of the Sunday Toast of the week voting email', async () => {
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    mockApi(async (request) => {
      if (request.method === 'PATCH') {
        const body = (await request.json()) as { totwVoteEmail?: boolean };
        bodies.push(body);
        return jsonResponse(200, {
          user: { ...testUser, totwVoteEmail: body.totwVoteEmail ?? true },
        });
      }
      return jsonResponse(200, { user: testUser });
    });

    renderWithApp(<SettingsPage />, { session: testSession('user'), path: '/settings' });

    const toggle = screen.getByRole('checkbox', { name: 'Sunday Toast of the week voting email' });
    expect(toggle).toBeChecked();

    await user.click(toggle);
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(bodies).toEqual([{ totwVoteEmail: false }]);
  });
});
