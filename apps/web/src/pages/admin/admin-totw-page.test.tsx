import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AdminTotwResults, ToastOfTheWeek, ToastOfTheWeekPage } from '@toasthub/shared';

import { jsonResponse, mockApi } from '@/test/api';
import { renderWithApp } from '@/test/render';
import { testSession } from '@/test/sessions';

import { AdminTotwPage } from './admin-totw-page';

const wonWeek: ToastOfTheWeek = {
  weekStart: '2026-10-19',
  status: 'won',
  decisionMethod: 'voted',
  winningPoints: 6,
  voterCount: 2,
  toast: {
    id: '01900000-0000-7000-8000-000000000101',
    user: { id: '01900000-0000-7000-8000-000000000b0b', displayName: 'Bob', avatarId: null },
    eatenAt: '2026-10-22T07:30:00.000Z',
    photoUrl: 'https://photos.test/winner.webp',
  },
};

const history: ToastOfTheWeekPage = { items: [wonWeek], nextCursor: null };

const detailed: AdminTotwResults = {
  weekStart: '2026-10-19',
  status: 'won',
  decisionMethod: 'voted',
  winningPoints: 6,
  voterCount: 2,
  candidates: [
    {
      rank: 1,
      toastId: '01900000-0000-7000-8000-000000000101',
      user: { id: '01900000-0000-7000-8000-000000000b0b', displayName: 'Bob', avatarId: null },
      eatenAt: '2026-10-22T07:30:00.000Z',
      description: 'Golden crust',
      photoUrl: 'https://photos.test/winner.webp',
      removed: false,
      photoHidden: false,
      isWinner: true,
      points: 6,
      firstPlaceVotes: 2,
      secondPlaceVotes: 0,
      thirdPlaceVotes: 0,
    },
    {
      rank: 2,
      toastId: '01900000-0000-7000-8000-000000000102',
      user: { id: '01900000-0000-7000-8000-000000000a0a', displayName: 'Ann', avatarId: null },
      eatenAt: '2026-10-21T09:00:00.000Z',
      description: null,
      photoUrl: 'https://photos.test/ann.webp',
      removed: false,
      photoHidden: false,
      isWinner: false,
      points: 2,
      firstPlaceVotes: 0,
      secondPlaceVotes: 1,
      thirdPlaceVotes: 0,
    },
  ],
};

function renderPage() {
  return renderWithApp(<AdminTotwPage />, { session: testSession('admin'), path: '/admin/totw' });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AdminTotwPage', () => {
  it('shows read-only history with no redraw controls and expands detailed results', async () => {
    const user = userEvent.setup();
    const requests = mockApi((request) => {
      if (new URL(request.url).pathname === '/api/v1/admin/toast-of-the-week/2026-10-19/results') {
        return jsonResponse(200, detailed);
      }
      return jsonResponse(200, history);
    });
    renderPage();

    expect(await screen.findByText('Decided by Sunday vote · 2 voters')).toBeVisible();
    // No redraw button or draw-by-date form (BR-TOTW-5).
    expect(screen.queryByRole('button', { name: /Draw/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show detailed results' }));

    expect(await screen.findByText('Individual voter ballots stay secret.')).toBeVisible();
    expect(screen.getByText('6 pts')).toBeVisible();
    expect(screen.getByText('1st: 2 · 2nd: 0 · 3rd: 0')).toBeVisible();
    expect(screen.getByText('2 pts')).toBeVisible();
    expect(screen.getByText('1st: 0 · 2nd: 1 · 3rd: 0')).toBeVisible();
    expect(screen.getByText('Golden crust')).toBeVisible();
    expect(screen.getByText('Winner')).toBeVisible();

    expect(
      requests.some(
        (request) =>
          request.method === 'GET' &&
          new URL(request.url).pathname === '/api/v1/admin/toast-of-the-week/2026-10-19/results',
      ),
    ).toBe(true);
  });
});
