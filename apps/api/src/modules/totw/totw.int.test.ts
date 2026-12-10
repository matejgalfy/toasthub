import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  addDays,
  type HomeResponse,
  type LocalDate,
  localDate,
  type ToastOfTheWeekPage,
  TotwDecisionMethod,
  type TotwVoteState,
  weekStart as mondayOf,
} from '@toasthub/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type SignedIn, signIn, WEB_ORIGIN } from '../../../test/auth';
import { createTestApp } from '../../../test/create-app';
import { clearMailbox, messagesTo } from '../../../test/mailpit';
import { insertToasts } from '../../../test/toasts';
import { ConfigService } from '../../config/config.service';
import { type Database, DB } from '../../db/db.module';
import {
  toast,
  toastOfTheWeek,
  toastSession,
  totwVote,
  user,
  userAchievement,
} from '../../db/schema';
import { AchievementsService } from '../achievements/achievements.service';
import { MailService } from '../mail/mail.service';
import { StorageService } from '../storage/storage.service';
import { previousWeekStart, type RandomIndex } from './totw-draw';
import { TotwService } from './totw.service';

let app: NestFastifyApplication;
let db: Database;
let ann: SignedIn;
let bob: SignedIn;
let cyril: SignedIn;
let lastWeek: LocalDate;
let thisWeek: LocalDate;
let fakeNow: Date;

beforeEach(async () => {
  fakeNow = new Date();
  app = await createTestApp({}, { totwClock: () => fakeNow });
  db = app.get<Database>(DB);
  ann = await signIn(app, 'ann@example.com');
  bob = await signIn(app, 'bob@example.com');
  cyril = await signIn(app, 'cyril@example.com');
  await db.update(user).set({ displayName: 'Ann' }).where(eq(user.id, ann.userId));
  await db.update(user).set({ displayName: 'Bob' }).where(eq(user.id, bob.userId));
  await db.update(user).set({ displayName: 'Cyril' }).where(eq(user.id, cyril.userId));
  thisWeek = mondayOf(localDate(new Date()));
  lastWeek = previousWeekStart(localDate(new Date()));
});

afterEach(async () => {
  await app.close();
});

/** The service with a controllable random source and clock. */
function totwWith(pick: (n: number) => number = () => 0) {
  const asked: number[] = [];
  const randomIndex: RandomIndex = (n) => {
    asked.push(n);
    return pick(n);
  };
  const service = new TotwService(
    db,
    randomIndex,
    () => fakeNow,
    app.get(AchievementsService, { strict: false }),
    app.get(StorageService, { strict: false }),
    app.get(MailService, { strict: false }),
    app.get(ConfigService, { strict: false }),
  );
  return { service, asked };
}

/** Midday in Bratislava on `day` days after `weekStart` (0 = Monday … 5 = Saturday, 6 = Sunday). */
function on(week: LocalDate, day: number): Date {
  return new Date(`${addDays(week, day)}T10:00:00Z`);
}

let photoCount = 0;
function photo(): string {
  photoCount++;
  return `toasts/test/${String(photoCount)}.webp`;
}

async function photoToast(
  userId: string,
  eatenAt: Date,
  extra: Partial<typeof toast.$inferInsert> & { description?: string | null } = {},
) {
  const { description, ...toastFields } = extra;
  const [row] = await insertToasts(db, [{ userId, eatenAt, photoKey: photo(), ...toastFields }]);
  if (!row) throw new Error('No toast');
  if (description !== undefined) {
    await db.update(toastSession).set({ description }).where(eq(toastSession.id, row.sessionId));
  }
  return row;
}

async function getHistory(as: SignedIn, query = ''): Promise<ToastOfTheWeekPage> {
  const res = await app.inject({
    method: 'GET',
    url: `/api/v1/toast-of-the-week${query}`,
    headers: { cookie: as.cookie },
  });
  expect(res.statusCode).toBe(200);
  return res.json<ToastOfTheWeekPage>();
}

function getVote(as: SignedIn | null) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/toast-of-the-week/vote',
    headers: as ? { cookie: as.cookie } : {},
  });
}

function putVote(as: SignedIn | null, payload: object) {
  return app.inject({
    method: 'PUT',
    url: '/api/v1/toast-of-the-week/vote',
    headers: as ? { cookie: as.cookie, origin: WEB_ORIGIN } : {},
    payload,
  });
}

describe('TotwService.finalize', () => {
  it('records no winner when no Mon–Sat photo toast is eligible (Sunday is excluded)', async () => {
    const { service, asked } = totwWith();
    await insertToasts(db, [{ userId: ann.userId, eatenAt: on(lastWeek, 2) }]); // no photo
    await photoToast(ann.userId, on(lastWeek, -1)); // previous Sunday
    await photoToast(ann.userId, on(lastWeek, 6)); // this week's Sunday (excluded, BR-TOTW-1)
    await photoToast(ann.userId, on(lastWeek, 7)); // next Monday

    expect(await service.finalize(lastWeek)).toEqual({
      weekStart: lastWeek,
      toastId: null,
      decisionMethod: null,
      winningPoints: null,
      voterCount: 0,
    });
    expect(asked).toEqual([]);
    const [row] = await db.select().from(toastOfTheWeek);
    expect(row).toMatchObject({
      weekStart: lastWeek,
      toastId: null,
      decisionMethod: null,
      winningPoints: null,
      voterCount: 0,
    });
  });

  it('automatically crowns a sole eligible Mon–Sat photo toast without RNG', async () => {
    const { service, asked } = totwWith();
    const eligible = await photoToast(ann.userId, on(lastWeek, 5)); // Saturday
    await photoToast(bob.userId, on(lastWeek, 6)); // Sunday -> ignored
    await photoToast(ann.userId, on(lastWeek, 1), { photoHiddenAt: new Date() });
    await photoToast(ann.userId, on(lastWeek, 2), { deletedAt: new Date() });
    await photoToast(ann.userId, on(lastWeek, 3), { status: 'rejected' });
    const dana = await signIn(app, 'dana@example.com');
    await photoToast(dana.userId, on(lastWeek, 4));
    await db.update(user).set({ status: 'banned' }).where(eq(user.id, dana.userId));

    expect(await service.finalize(lastWeek)).toEqual({
      weekStart: lastWeek,
      toastId: eligible.id,
      decisionMethod: TotwDecisionMethod.sole_candidate,
      winningPoints: null,
      voterCount: 0,
    });
    expect(asked).toEqual([]);
  });

  it('falls back to uniform random when >= 2 candidates exist and 0 valid votes were cast', async () => {
    const toasts = [
      await photoToast(ann.userId, on(lastWeek, 0)),
      await photoToast(bob.userId, on(lastWeek, 3)),
      await photoToast(cyril.userId, on(lastWeek, 5)),
    ];
    const byId = toasts.map((t) => t.id).sort();
    const { service, asked } = totwWith(() => 2);

    const result = await service.finalize(lastWeek);
    expect(asked).toEqual([3]);
    expect(result).toEqual({
      weekStart: lastWeek,
      toastId: byId[2] ?? null,
      decisionMethod: TotwDecisionMethod.random_fallback,
      winningPoints: null,
      voterCount: 0,
    });
  });

  it('tallies ranked votes (3/2/1), excludes banned voters and moderated candidates, and awards golden_toast', async () => {
    const tAnn = await photoToast(ann.userId, on(lastWeek, 0));
    const tBob = await photoToast(bob.userId, on(lastWeek, 2));
    const tHidden = await photoToast(cyril.userId, on(lastWeek, 4), { photoHiddenAt: new Date() });
    const dana = await signIn(app, 'dana@example.com');
    await db.update(user).set({ displayName: 'Dana' }).where(eq(user.id, dana.userId));

    await db.insert(totwVote).values([
      // Cyril gives Bob 1st (3 pts) and Ann 2nd (2 pts).
      { weekStart: lastWeek, voterId: cyril.userId, rank: 1, toastId: tBob.id },
      { weekStart: lastWeek, voterId: cyril.userId, rank: 2, toastId: tAnn.id },
      // Ann gives hidden 1st (ignored) and Bob 2nd (2 pts -> Bob = 5 pts).
      { weekStart: lastWeek, voterId: ann.userId, rank: 1, toastId: tHidden.id },
      { weekStart: lastWeek, voterId: ann.userId, rank: 2, toastId: tBob.id },
      // Dana votes for Ann 1st, then gets banned -> ignored.
      { weekStart: lastWeek, voterId: dana.userId, rank: 1, toastId: tAnn.id },
    ]);
    await db.update(user).set({ status: 'banned' }).where(eq(user.id, dana.userId));

    const { service, asked } = totwWith();
    const result = await service.finalize(lastWeek);
    expect(asked).toEqual([]);
    expect(result).toEqual({
      weekStart: lastWeek,
      toastId: tBob.id,
      decisionMethod: TotwDecisionMethod.voted,
      winningPoints: 5,
      voterCount: 2,
    });

    const earned = await db.select().from(userAchievement);
    expect(earned).toEqual([
      expect.objectContaining({ userId: bob.userId, achievementCode: 'golden_toast' }),
    ]);

    // Idempotent on retry: never changes an already finalized week.
    const retry = totwWith(() => 1);
    expect(await retry.service.finalize(lastWeek)).toEqual(result);
    expect(retry.asked).toEqual([]);
  });

  it('finalizes the previous week on schedule and refuses non-Monday or ongoing week', async () => {
    const winner = await photoToast(ann.userId, on(lastWeek, 4));
    expect(await totwWith().service.finalizePreviousWeek()).toMatchObject({
      weekStart: lastWeek,
      toastId: winner.id,
      decisionMethod: TotwDecisionMethod.sole_candidate,
    });

    const { service } = totwWith();
    await expect(service.finalize(addDays(lastWeek, 1))).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    await expect(service.finalize(thisWeek)).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('Sunday voting (GET/PUT /toast-of-the-week/vote and /home totwVoting)', () => {
  it('is closed on Monday–Saturday and refuses PUT with 409', async () => {
    fakeNow = on(thisWeek, 3); // Thursday
    await photoToast(ann.userId, on(thisWeek, 0));
    const tBob = await photoToast(bob.userId, on(thisWeek, 1));

    expect((await getVote(null)).statusCode).toBe(401);
    const state = (await getVote(ann)).json<TotwVoteState>();
    expect(state).toEqual({
      weekStart: thisWeek,
      open: false,
      eligibleCount: 2,
      candidates: [],
      myVotes: [],
    });
    expect((await putVote(ann, { toastIds: [tBob.id] })).statusCode).toBe(409);

    const home = (
      await app.inject({ url: '/api/v1/home', headers: { cookie: ann.cookie } })
    ).json<HomeResponse>();
    expect(home.totwVoting).toBeNull();
  });

  it('is closed on Sunday when fewer than 2 Mon–Sat posts exist', async () => {
    fakeNow = on(thisWeek, 6); // Sunday
    await photoToast(ann.userId, on(thisWeek, 2));
    await photoToast(bob.userId, on(thisWeek, 6)); // Sunday post doesn't count

    const state = (await getVote(bob)).json<TotwVoteState>();
    expect(state).toEqual({
      weekStart: thisWeek,
      open: false,
      eligibleCount: 1,
      candidates: [],
      myVotes: [],
    });
    const home = (
      await app.inject({ url: '/api/v1/home', headers: { cookie: bob.cookie } })
    ).json<HomeResponse>();
    expect(home.totwVoting).toBeNull();
  });

  it('serves an anonymous ballot excluding own posts, saves/edits/clears ranked picks, and rejects invalid votes', async () => {
    fakeNow = on(thisWeek, 6); // Sunday
    const tAnn = await photoToast(ann.userId, on(thisWeek, 0), { description: 'Crispy sourdough' });
    const tBob1 = await photoToast(bob.userId, on(thisWeek, 1), { description: 'Avocado' });
    const tBob2 = await photoToast(bob.userId, on(thisWeek, 4), { description: null });
    const tCyril = await photoToast(cyril.userId, on(thisWeek, 5), { description: 'Cheese melt' });
    const tSunday = await photoToast(bob.userId, on(thisWeek, 6)); // excluded

    // Ann sees Bob's 2 + Cyril's 1, NOT her own and NOT Sunday's, with no author fields.
    const initial = (await getVote(ann)).json<TotwVoteState>();
    expect(initial.open).toBe(true);
    expect(initial.eligibleCount).toBe(4);
    expect(initial.myVotes).toEqual([]);
    expect(initial.candidates.map((c) => c.toastId).sort()).toEqual(
      [tBob1.id, tBob2.id, tCyril.id].sort(),
    );
    for (const candidate of initial.candidates) {
      expect(Object.keys(candidate).sort()).toEqual(['description', 'photoUrl', 'toastId']);
    }

    // Home shows Sunday voting state with hasVoted: false (and guests see all eligible posts).
    const homeBefore = (
      await app.inject({ url: '/api/v1/home', headers: { cookie: ann.cookie } })
    ).json<HomeResponse>();
    expect(homeBefore.totwVoting).toEqual({
      weekStart: thisWeek,
      eligibleCount: 4,
      votableCount: 3,
      hasVoted: false,
    });
    const guestHome = (await app.inject({ url: '/api/v1/home' })).json<HomeResponse>();
    expect(guestHome.totwVoting).toEqual({
      weekStart: thisWeek,
      eligibleCount: 4,
      votableCount: 4,
      hasVoted: false,
    });

    // Not-onboarded user gets 403.
    const rookie = await signIn(app, 'rookie@example.com');
    expect((await putVote(rookie, { toastIds: [tBob1.id] })).statusCode).toBe(403);

    // Rejects own toast (409), Sunday toast (409), duplicates (400), > 3 (400).
    expect((await putVote(ann, { toastIds: [tAnn.id] })).statusCode).toBe(409);
    expect((await putVote(ann, { toastIds: [tSunday.id] })).statusCode).toBe(409);
    expect((await putVote(ann, { toastIds: [tBob1.id, tBob1.id] })).statusCode).toBe(400);
    expect(
      (await putVote(ann, { toastIds: [tBob1.id, tBob2.id, tCyril.id, tAnn.id] })).statusCode,
    ).toBe(400);

    // Save 2 picks (partial ballot), then update to 3 picks, then clear with [].
    const saved2 = await putVote(ann, { toastIds: [tCyril.id, tBob1.id] });
    expect(saved2.statusCode).toBe(200);
    expect(saved2.json<TotwVoteState>().myVotes).toEqual([tCyril.id, tBob1.id]);

    const homeAfter = (
      await app.inject({ url: '/api/v1/home', headers: { cookie: ann.cookie } })
    ).json<HomeResponse>();
    expect(homeAfter.totwVoting?.hasVoted).toBe(true);

    const updated = await putVote(ann, { toastIds: [tBob2.id, tCyril.id, tBob1.id] });
    expect(updated.statusCode).toBe(200);
    expect(updated.json<TotwVoteState>().myVotes).toEqual([tBob2.id, tCyril.id, tBob1.id]);

    // Hiding a voted photo drops it from myVotes on read.
    await db.update(toast).set({ photoHiddenAt: new Date() }).where(eq(toast.id, tBob2.id));
    expect((await getVote(ann)).json<TotwVoteState>().myVotes).toEqual([tCyril.id, tBob1.id]);

    // Clearing removes all picks.
    const cleared = await putVote(ann, { toastIds: [] });
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json<TotwVoteState>().myVotes).toEqual([]);
  });

  it('shows empty candidates when all eligible Mon–Sat posts belong to the caller', async () => {
    fakeNow = on(thisWeek, 6); // Sunday
    await photoToast(ann.userId, on(thisWeek, 0));
    await photoToast(ann.userId, on(thisWeek, 2));

    const state = (await getVote(ann)).json<TotwVoteState>();
    expect(state).toEqual({
      weekStart: thisWeek,
      open: true,
      eligibleCount: 2,
      candidates: [],
      myVotes: [],
    });
  });
});

describe('TotwService.sendVoteReminders (BR-TOTW-3)', () => {
  it('skips non-Sundays and weeks with fewer than 2 eligible posts', async () => {
    const { service } = totwWith();
    await clearMailbox();
    await photoToast(ann.userId, on(thisWeek, 0));
    await photoToast(bob.userId, on(thisWeek, 1));

    expect(await service.sendVoteReminders(on(thisWeek, 5))).toEqual({
      weekStart: thisWeek,
      sent: 0,
      skipped: 'not_sunday',
    });
    expect(await messagesTo('ann@example.com')).toHaveLength(0);

    // On a week with only 1 post -> skips.
    const emptyWeek = addDays(thisWeek, 7);
    await photoToast(ann.userId, on(emptyWeek, 1));
    expect(await service.sendVoteReminders(on(emptyWeek, 6))).toEqual({
      weekStart: emptyWeek,
      sent: 0,
      skipped: 'not_enough_candidates',
    });
  });

  it('sends localized SK/EN reminders to opted-in active onboarded users with votable posts, once per week', async () => {
    const { service } = totwWith();
    await clearMailbox();

    // Only Ann posted 2 eligible toasts: Ann has 0 votable posts so she gets no email;
    // Bob (SK, opted in) gets Slovak email; Cyril opted out -> no email;
    // Dana banned -> no email; Emil not onboarded -> no email.
    await photoToast(ann.userId, on(thisWeek, 0));
    await photoToast(ann.userId, on(thisWeek, 2));
    await db.update(user).set({ locale: 'sk' }).where(eq(user.id, bob.userId));
    await db.update(user).set({ totwVoteEmail: false }).where(eq(user.id, cyril.userId));
    await db.insert(user).values([
      { email: 'dana@example.com', displayName: 'Dana', status: 'banned', locale: 'en' },
      { email: 'emil@example.com', displayName: '', status: 'active', locale: 'en' },
      { email: 'frank@example.com', displayName: 'Frank', status: 'active', locale: 'en' },
    ]);
    await clearMailbox();

    const first = await service.sendVoteReminders(on(thisWeek, 6));
    expect(first).toEqual({ weekStart: thisWeek, sent: 2 });

    expect(await messagesTo('ann@example.com')).toHaveLength(0);
    expect(await messagesTo('cyril@example.com')).toHaveLength(0);
    expect(await messagesTo('dana@example.com')).toHaveLength(0);
    expect(await messagesTo('emil@example.com')).toHaveLength(0);

    const bobMails = await messagesTo('bob@example.com');
    expect(bobMails).toHaveLength(1);
    expect(bobMails[0]?.Subject).toBe('Hlasuj za Toast týždňa');
    expect(bobMails[0]?.Text).toContain('/vote');
    expect(bobMails[0]?.Text).toContain('/settings');

    const frankMails = await messagesTo('frank@example.com');
    expect(frankMails).toHaveLength(1);
    expect(frankMails[0]?.Subject).toBe('Vote for Toast of the week');
    expect(frankMails[0]?.Text).toContain('2 toasts from this week');

    // Retrying the job sends zero duplicates.
    const retry = await service.sendVoteReminders(on(thisWeek, 6));
    expect(retry).toEqual({ weekStart: thisWeek, sent: 0 });
    expect(await messagesTo('bob@example.com')).toHaveLength(1);
    expect(await messagesTo('frank@example.com')).toHaveLength(1);
  });
});

describe('GET /toast-of-the-week', () => {
  it('requires a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/toast-of-the-week' });
    expect(res.statusCode).toBe(401);
  });

  it('is empty before the first finalization', async () => {
    expect(await getHistory(ann)).toEqual({ items: [], nextCursor: null });
  });

  it('lists finalized weeks newest first, with winner metadata, none or removed', async () => {
    const weeks = [0, 1, 2, 3].map((n) => addDays(lastWeek, -7 * n));
    const [week0, week1, week2, week3] = weeks as [LocalDate, LocalDate, LocalDate, LocalDate];
    const winner = await photoToast(bob.userId, on(week0, 2));
    await photoToast(ann.userId, on(week0, 3));
    await db
      .insert(totwVote)
      .values({ weekStart: week0, voterId: cyril.userId, rank: 1, toastId: winner.id });
    const deleted = await photoToast(ann.userId, on(week2, 2));
    const hidden = await photoToast(bob.userId, on(week3, 2));
    const { service } = totwWith();
    for (const week of weeks) await service.finalize(week);
    await db.update(toast).set({ deletedAt: new Date() }).where(eq(toast.id, deleted.id));
    await db.update(toast).set({ photoHiddenAt: new Date() }).where(eq(toast.id, hidden.id));

    const history = await getHistory(ann);
    expect(history).toEqual({
      items: [
        {
          weekStart: week0,
          status: 'won',
          decisionMethod: 'voted',
          winningPoints: 3,
          voterCount: 1,
          toast: {
            id: winner.id,
            user: { id: bob.userId, displayName: 'Bob', avatarId: null },
            eatenAt: winner.eatenAt.toISOString(),
            photoUrl: expect.stringContaining(winner.photoKey ?? '-') as string,
          },
        },
        {
          weekStart: week1,
          status: 'none',
          decisionMethod: null,
          winningPoints: null,
          voterCount: 0,
          toast: null,
        },
        {
          weekStart: week2,
          status: 'removed',
          decisionMethod: 'sole_candidate',
          winningPoints: null,
          voterCount: 0,
          toast: null,
        },
        {
          weekStart: week3,
          status: 'removed',
          decisionMethod: 'sole_candidate',
          winningPoints: null,
          voterCount: 0,
          toast: null,
        },
      ],
      nextCursor: null,
    });
  });

  it('shows a winner who was banned since as removed', async () => {
    await photoToast(bob.userId, on(lastWeek, 0));
    await totwWith().service.finalize(lastWeek);
    await db.update(user).set({ status: 'banned' }).where(eq(user.id, bob.userId));
    expect((await getHistory(ann)).items).toEqual([
      {
        weekStart: lastWeek,
        status: 'removed',
        decisionMethod: 'sole_candidate',
        winningPoints: null,
        voterCount: 0,
        toast: null,
      },
    ]);
  });

  it('pages with a cursor and rejects a bad cursor', async () => {
    const { service } = totwWith();
    const weeks = [0, 1, 2].map((n) => addDays(lastWeek, -7 * n));
    for (const week of weeks) await service.finalize(week);

    const first = await getHistory(ann, '?limit=2');
    expect(first.items.map((item) => item.weekStart)).toEqual(weeks.slice(0, 2));
    expect(first.nextCursor).not.toBeNull();
    const second = await getHistory(ann, `?limit=2&cursor=${first.nextCursor ?? ''}`);
    expect(second.items.map((item) => item.weekStart)).toEqual([weeks[2]]);
    expect(second.nextCursor).toBeNull();

    const bad = await app.inject({
      method: 'GET',
      url: '/api/v1/toast-of-the-week?cursor=nope',
      headers: { cookie: ann.cookie },
    });
    expect(bad.statusCode).toBe(400);
  });
});

describe('GET /home toastOfTheWeek', () => {
  async function home(): Promise<HomeResponse> {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/home',
      headers: { cookie: ann.cookie },
    });
    expect(res.statusCode).toBe(200);
    return res.json<HomeResponse>();
  }

  it("shows last week's finalized winner once it has run", async () => {
    expect((await home()).toastOfTheWeek).toBeNull();
    const winner = await photoToast(bob.userId, on(lastWeek, 5));
    await totwWith().service.finalize(addDays(lastWeek, -7));
    expect((await home()).toastOfTheWeek).toBeNull();

    await totwWith().service.finalize(lastWeek);
    expect((await home()).toastOfTheWeek).toMatchObject({
      weekStart: lastWeek,
      status: 'won',
      decisionMethod: 'sole_candidate',
      toast: { id: winner.id, user: { id: bob.userId, displayName: 'Bob' } },
    });
  });
});
