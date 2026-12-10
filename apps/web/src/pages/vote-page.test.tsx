import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TotwVoteState } from '@toasthub/shared';

import { Toaster } from '@/components/ui/sonner';
import { jsonResponse, mockApi } from '@/test/api';
import { renderWithApp } from '@/test/render';
import { testSession } from '@/test/sessions';

import { VotePage } from './vote-page';

const A = '01900000-0000-7000-8000-0000000000a1';
const B = '01900000-0000-7000-8000-0000000000b2';
const C = '01900000-0000-7000-8000-0000000000c3';

const openState: TotwVoteState = {
  weekStart: '2026-10-26',
  open: true,
  eligibleCount: 4,
  candidates: [
    { toastId: A, photoUrl: 'https://photos.test/a.webp', description: 'Crispy sourdough' },
    { toastId: B, photoUrl: 'https://photos.test/b.webp', description: null },
    { toastId: C, photoUrl: 'https://photos.test/c.webp', description: 'Avocado melt' },
  ],
  myVotes: [],
};

function renderPage() {
  return renderWithApp(
    <>
      <VotePage />
      <Toaster />
    </>,
    { session: testSession('user'), path: '/vote' },
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('VotePage', () => {
  it('explains voting opens on Sunday when closed on a weekday', async () => {
    vi.setSystemTime(new Date('2026-10-29T10:00:00Z')); // Thursday
    mockApi(() =>
      jsonResponse(200, {
        weekStart: '2026-10-26',
        open: false,
        eligibleCount: 3,
        candidates: [],
        myVotes: [],
      } satisfies TotwVoteState),
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Voting opens on Sunday' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/home');
  });

  it('explains automatic win when only 1 eligible toast exists on Sunday', async () => {
    vi.setSystemTime(new Date('2026-11-01T10:00:00Z')); // Sunday
    mockApi(() =>
      jsonResponse(200, {
        weekStart: '2026-10-26',
        open: false,
        eligibleCount: 1,
        candidates: [],
        myVotes: [],
      } satisfies TotwVoteState),
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: 'No voting this week' })).toBeVisible();
    expect(screen.getByText(/wins automatically on Monday/)).toBeVisible();
  });

  it('explains when all eligible toasts belong to the caller', async () => {
    mockApi(() =>
      jsonResponse(200, {
        weekStart: '2026-10-26',
        open: true,
        eligibleCount: 2,
        candidates: [],
        myVotes: [],
      } satisfies TotwVoteState),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'All eligible toasts are yours' }),
    ).toBeVisible();
  });

  it('ranks anonymous candidates, reorders picks, saves and clears the ballot', async () => {
    const user = userEvent.setup();
    let savedVotes: string[] = [];
    const submittedPayloads: unknown[] = [];

    mockApi(async (request) => {
      if (request.method === 'PUT') {
        const body = (await request.json()) as { toastIds: string[] };
        submittedPayloads.push(body);
        savedVotes = body.toastIds;
        return jsonResponse(200, { ...openState, myVotes: savedVotes } satisfies TotwVoteState);
      }
      return jsonResponse(200, { ...openState, myVotes: savedVotes } satisfies TotwVoteState);
    });
    renderPage();

    expect(await screen.findByText('Crispy sourdough')).toBeVisible();
    expect(screen.getByText('Avocado melt')).toBeVisible();
    // Save button starts disabled while nothing changed.
    expect(screen.getByRole('button', { name: 'Save vote' })).toBeDisabled();

    // Pick candidate #1 as 1st and candidate #3 as 2nd.
    const [firstPick] = screen.getAllByRole('button', { name: 'Pick as #1' });
    if (!firstPick) throw new Error('Expected Pick as #1 button');
    await user.click(firstPick);
    const [, secondPick] = screen.getAllByRole('button', { name: 'Pick as #2' });
    if (!secondPick) throw new Error('Expected second Pick as #2 button');
    await user.click(secondPick);

    // Move the 2nd pick up to 1st.
    const [, secondMoveUp] = screen.getAllByRole('button', { name: 'Move up' });
    if (!secondMoveUp) throw new Error('Expected Move up button');
    await user.click(secondMoveUp);

    await user.click(screen.getByRole('button', { name: 'Save vote' }));
    expect(await screen.findByText('Your vote has been saved.')).toBeVisible();
    expect(submittedPayloads[0]).toEqual({ toastIds: [C, A] });

    // Clear all picks.
    await user.click(screen.getByRole('button', { name: 'Clear picks' }));
    expect(await screen.findByText('Your vote has been cleared.')).toBeVisible();
    expect(submittedPayloads[1]).toEqual({ toastIds: [] });
  });

  it('shows a refresh message when the server rejects a stale ballot with 409', async () => {
    const user = userEvent.setup();
    mockApi((request) =>
      request.method === 'PUT'
        ? jsonResponse(409, { error: { code: 'CONFLICT', message: 'Toast no longer eligible' } })
        : jsonResponse(200, openState),
    );
    renderPage();

    const [firstButton] = await screen.findAllByRole('button', { name: 'Pick as #1' });
    if (!firstButton) throw new Error('Expected Pick as #1 button');
    await user.click(firstButton);
    await user.click(screen.getByRole('button', { name: 'Save vote' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Voting closed or a selected toast is no longer eligible. The ballot has been refreshed.',
      );
    });
  });
});
