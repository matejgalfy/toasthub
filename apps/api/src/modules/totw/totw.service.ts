import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  AchievementTrigger,
  type AdminTotwResults,
  dayNumber,
  type HomeTotwVoting,
  type LocalDate,
  localDate,
  localDateSchema,
  type PageQuery,
  type ToastOfTheWeek,
  type ToastOfTheWeekPage,
  ToastOfTheWeekStatus,
  TotwDecisionMethod,
  type TotwVoteState,
  UserStatus,
  weekStart as mondayOf,
} from '@toasthub/shared';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';

import { AppError } from '../../common/errors/app-error';
import { decodeCursor, toPage } from '../../common/pagination';
import { ConfigService } from '../../config/config.service';
import { type Database, DB } from '../../db/db.module';
import {
  toast,
  toastOfTheWeek,
  toastSession,
  totwVote,
  totwVoteEmailLog,
  user,
} from '../../db/schema';
import { AchievementsService } from '../achievements/achievements.service';
import { MailService } from '../mail/mail.service';
import { StorageService } from '../storage/storage.service';
import { countableToasts } from '../toasts/countable-toasts';
import { canSeePhoto } from '../users/users.policy';
import {
  eligibleEndDate,
  hasWeekEnded,
  isMonday,
  isSunday,
  pointsForRank,
  previousWeekStart,
  type RandomIndex,
  rankAdminResults,
  shuffleBallot,
  tallyTotwVotes,
} from './totw-draw';

/** The random source for tie-breaks and 0-vote fallbacks; tests replace it. */
export const TOTW_RANDOM = Symbol('TOTW_RANDOM');

/** Clock used by voting windows and scheduled jobs; tests override it to test Sunday/Monday. */
export const TOTW_CLOCK = Symbol('TOTW_CLOCK');
export type TotwClock = () => Date;

export interface FinalizeResult {
  weekStart: LocalDate;
  toastId: string | null;
  decisionMethod: TotwDecisionMethod | null;
  winningPoints: number | null;
  voterCount: number;
}

export interface SendVoteRemindersResult {
  weekStart: LocalDate;
  sent: number;
  skipped?: 'not_sunday' | 'not_enough_candidates';
}

const keysetSchema = z.object({ weekStart: localDateSchema });

// Advisory lock keys serializing week finalization and per-user Sunday ballot writes.
const FINALIZE_LOCK = 'toast_of_the_week';
const VOTE_LOCK = 'totw_vote';

/** Toast of the week: Mon–Sat eligibility, Sunday ranked voting, Monday finalization (SPEC §4.10). */
@Injectable()
export class TotwService {
  private readonly logger = new Logger(TotwService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(TOTW_RANDOM) private readonly randomIndex: RandomIndex,
    @Inject(TOTW_CLOCK) private readonly clock: TotwClock,
    private readonly achievements: AchievementsService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /** Scheduled Monday 00:00 job: finalizes the previous week idempotently (BR-TOTW-4). */
  async finalizePreviousWeek(now = this.clock()): Promise<FinalizeResult> {
    return this.finalize(previousWeekStart(localDate(now)), now);
  }

  /**
   * Finalizes one ended week (Monday–Saturday eligible pool + Sunday ranked votes). Never overwrites
   * an already finalized week, so retried jobs and concurrent runs stay idempotent (BR-TOTW-4).
   */
  async finalize(weekStart: LocalDate, now = this.clock()): Promise<FinalizeResult> {
    if (!isMonday(weekStart)) {
      throw new AppError('VALIDATION_ERROR', 'Request validation failed', {
        weekStart: 'Must be a Monday',
      });
    }
    if (!hasWeekEnded(weekStart, localDate(now))) {
      throw new AppError('CONFLICT', 'The week has not ended yet');
    }

    const result = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${FINALIZE_LOCK}), ${dayNumber(weekStart)})`,
      );
      const [existing] = await tx
        .select({
          toastId: toastOfTheWeek.toastId,
          userId: toast.userId,
          decisionMethod: toastOfTheWeek.decisionMethod,
          winningPoints: toastOfTheWeek.winningPoints,
          voterCount: toastOfTheWeek.voterCount,
        })
        .from(toastOfTheWeek)
        .leftJoin(toast, eq(toast.id, toastOfTheWeek.toastId))
        .where(eq(toastOfTheWeek.weekStart, weekStart));
      if (existing) return { ...existing, fresh: false };

      const candidates = await this.eligibleCandidates(tx, weekStart);
      const votes = await tx
        .select({
          voterId: totwVote.voterId,
          toastId: totwVote.toastId,
          rank: totwVote.rank,
        })
        .from(totwVote)
        .innerJoin(user, eq(user.id, totwVote.voterId))
        .where(and(eq(totwVote.weekStart, weekStart), eq(user.status, UserStatus.active)));

      const tally = tallyTotwVotes(candidates, votes, this.randomIndex);
      const toastId = tally.winner?.id ?? null;

      await tx.insert(toastOfTheWeek).values({
        weekStart,
        toastId,
        drawnBy: null,
        decisionMethod: tally.decisionMethod,
        winningPoints: tally.winningPoints,
        voterCount: tally.voterCount,
      });

      return {
        toastId,
        userId: tally.winner?.userId ?? null,
        decisionMethod: tally.decisionMethod,
        winningPoints: tally.winningPoints,
        voterCount: tally.voterCount,
        fresh: true,
      };
    });

    if (result.fresh) {
      this.logger.log(
        {
          weekStart,
          toastId: result.toastId,
          decisionMethod: result.decisionMethod,
          winningPoints: result.winningPoints,
          voterCount: result.voterCount,
        },
        'Toast of the week finalized',
      );
    }
    // Also on a retry after a prior commit: if awarding failed earlier, the retry catches up.
    if (result.userId) {
      await this.achievements.evaluate(result.userId, { trigger: AchievementTrigger.totw_won });
    }
    return {
      weekStart,
      toastId: result.toastId,
      decisionMethod: result.decisionMethod,
      winningPoints: result.winningPoints,
      voterCount: result.voterCount,
    };
  }

  /** Sunday voting banner state for `/home`; null Mon–Sat or when < 2 Mon–Sat posts exist. */
  async votingSummary(userId: string | null): Promise<HomeTotwVoting | null> {
    const today = localDate(this.clock());
    if (!isSunday(today)) return null;
    const currentWeek = mondayOf(today);
    const eligible = await this.eligibleCandidates(this.db, currentWeek);
    if (eligible.length < 2) return null;

    if (userId === null) {
      return {
        weekStart: currentWeek,
        eligibleCount: eligible.length,
        votableCount: eligible.length,
        hasVoted: false,
      };
    }

    const votableIds = new Set(eligible.filter((c) => c.userId !== userId).map((c) => c.id));
    let hasVoted = false;
    if (votableIds.size > 0) {
      const saved = await this.db
        .select({ toastId: totwVote.toastId })
        .from(totwVote)
        .where(and(eq(totwVote.weekStart, currentWeek), eq(totwVote.voterId, userId)));
      hasVoted = saved.some((row) => votableIds.has(row.toastId));
    }

    return {
      weekStart: currentWeek,
      eligibleCount: eligible.length,
      votableCount: votableIds.size,
      hasVoted,
    };
  }

  /** Anonymous Sunday ballot for `/vote` (BR-TOTW-2): excludes caller's own toasts. */
  async getVoteState(userId: string): Promise<TotwVoteState> {
    const today = localDate(this.clock());
    const currentWeek = mondayOf(today);
    const eligible = await this.db
      .select({
        id: toast.id,
        userId: toast.userId,
        photoKey: toast.photoKey,
        description: toastSession.description,
      })
      .from(toast)
      .innerJoin(toastSession, eq(toastSession.id, toast.sessionId))
      .where(this.eligibleWhere(currentWeek))
      .orderBy(toast.id);

    const open = isSunday(today) && eligible.length >= 2;
    if (!open) {
      return {
        weekStart: currentWeek,
        open: false,
        eligibleCount: eligible.length,
        candidates: [],
        myVotes: [],
      };
    }

    const votable = shuffleBallot(
      eligible.filter((c) => c.userId !== userId && c.photoKey !== null),
      currentWeek,
      userId,
    );
    const votableIds = new Set(votable.map((c) => c.id));

    const [candidates, saved] = await Promise.all([
      Promise.all(
        votable.map(async (c) => ({
          toastId: c.id,
          photoUrl: await this.storage.presignGet(c.photoKey ?? ''),
          description: c.description,
        })),
      ),
      this.db
        .select({ toastId: totwVote.toastId })
        .from(totwVote)
        .where(and(eq(totwVote.weekStart, currentWeek), eq(totwVote.voterId, userId)))
        .orderBy(asc(totwVote.rank)),
    ]);

    return {
      weekStart: currentWeek,
      open: true,
      eligibleCount: eligible.length,
      candidates,
      myVotes: saved.map((row) => row.toastId).filter((id) => votableIds.has(id)),
    };
  }

  /** Saves or clears (`[]`) the caller's ranked top-3 Sunday ballot (BR-TOTW-2). */
  async submitVote(userId: string, toastIds: readonly string[]): Promise<TotwVoteState> {
    const [caller] = await this.db
      .select({ displayName: user.displayName })
      .from(user)
      .where(eq(user.id, userId));
    if (!caller || caller.displayName === '') {
      throw new AppError('FORBIDDEN', 'Finish onboarding before voting');
    }

    const today = localDate(this.clock());
    if (!isSunday(today)) {
      throw new AppError('CONFLICT', 'Voting is only open on Sunday');
    }
    const currentWeek = mondayOf(today);

    await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`${VOTE_LOCK}:${userId}`}), ${dayNumber(currentWeek)})`,
      );
      const eligible = await this.eligibleCandidates(tx, currentWeek);
      if (eligible.length < 2) {
        throw new AppError('CONFLICT', 'Voting is not open this week');
      }
      const byId = new Map(eligible.map((c) => [c.id, c]));
      for (const toastId of toastIds) {
        const candidate = byId.get(toastId);
        if (!candidate) {
          throw new AppError('CONFLICT', 'One of the selected toasts is not eligible for voting');
        }
        if (candidate.userId === userId) {
          throw new AppError('CONFLICT', 'You cannot vote for your own toast');
        }
      }

      await tx
        .delete(totwVote)
        .where(and(eq(totwVote.weekStart, currentWeek), eq(totwVote.voterId, userId)));

      if (toastIds.length > 0) {
        await tx.insert(totwVote).values(
          toastIds.map((toastId, index) => ({
            weekStart: currentWeek,
            voterId: userId,
            rank: index + 1,
            toastId,
          })),
        );
      }
    });

    return this.getVoteState(userId);
  }

  /**
   * Scheduled Sunday 09:00 job (BR-TOTW-3): sends localized voting reminders to active, onboarded,
   * opted-in users who have at least one votable post. Idempotent per `(weekStart, userId)`.
   */
  async sendVoteReminders(now = this.clock()): Promise<SendVoteRemindersResult> {
    const today = localDate(now);
    const currentWeek = mondayOf(today);
    if (!isSunday(today)) {
      return { weekStart: currentWeek, sent: 0, skipped: 'not_sunday' };
    }

    const eligible = await this.eligibleCandidates(this.db, currentWeek);
    if (eligible.length < 2) {
      return { weekStart: currentWeek, sent: 0, skipped: 'not_enough_candidates' };
    }

    const authors = new Set(eligible.map((c) => c.userId));
    // If every eligible post belongs to one person, they have nothing they can vote for.
    const soleAuthorId = authors.size === 1 ? [...authors][0] : undefined;

    const alreadySent = await this.db
      .select({ userId: totwVoteEmailLog.userId })
      .from(totwVoteEmailLog)
      .where(eq(totwVoteEmailLog.weekStart, currentWeek));
    const sentIds = new Set(alreadySent.map((row) => row.userId));

    const recipients = await this.db
      .select({ id: user.id, email: user.email, locale: user.locale })
      .from(user)
      .where(
        and(
          eq(user.status, UserStatus.active),
          ne(user.displayName, ''),
          eq(user.totwVoteEmail, true),
        ),
      );

    const webOrigin = this.config.get('WEB_ORIGIN').replace(/\/$/, '');
    const voteUrl = `${webOrigin}/vote`;
    const settingsUrl = `${webOrigin}/settings`;

    let sent = 0;
    for (const recipient of recipients) {
      if (sentIds.has(recipient.id) || recipient.id === soleAuthorId) continue;
      const candidateCount = eligible.filter((c) => c.userId !== recipient.id).length;
      if (candidateCount === 0) continue;

      await this.mail.sendTotwVoteReminder({
        to: recipient.email,
        locale: recipient.locale,
        voteUrl,
        settingsUrl,
        candidateCount,
      });
      await this.db
        .insert(totwVoteEmailLog)
        .values({ weekStart: currentWeek, userId: recipient.id })
        .onConflictDoNothing();
      sent += 1;
    }

    this.logger.log({ weekStart: currentWeek, sent }, 'Toast of the week vote reminders sent');
    return { weekStart: currentWeek, sent };
  }

  /** Read-only detailed results for a finalized week (BR-TOTW-5); ballots stay secret. */
  async adminResults(weekStart: LocalDate): Promise<AdminTotwResults> {
    if (!isMonday(weekStart)) {
      throw new AppError('VALIDATION_ERROR', 'Request validation failed', {
        weekStart: 'Must be a Monday',
      });
    }

    const finalized = await this.forWeek(weekStart);
    if (!finalized) {
      throw new AppError('NOT_FOUND', 'Toast of the week results not found');
    }

    const [weekRow] = await this.db
      .select({ toastId: toastOfTheWeek.toastId })
      .from(toastOfTheWeek)
      .where(eq(toastOfTheWeek.weekStart, weekStart));
    const winnerToastId = weekRow?.toastId ?? null;

    const votes = await this.db
      .select({
        voterId: totwVote.voterId,
        toastId: totwVote.toastId,
        rank: totwVote.rank,
      })
      .from(totwVote)
      .innerJoin(user, eq(user.id, totwVote.voterId))
      .where(and(eq(totwVote.weekStart, weekStart), eq(user.status, UserStatus.active)));

    const referencedIds = new Set<string>(votes.map((v) => v.toastId));
    if (winnerToastId) referencedIds.add(winnerToastId);

    const candidateConditions: SQL[] = [this.eligibleWhere(weekStart)];
    if (referencedIds.size > 0) {
      candidateConditions.push(inArray(toast.id, [...referencedIds]));
    }

    const rawCandidates = await this.db
      .select({
        toastId: toast.id,
        eatenAt: toast.eatenAt,
        photoKey: toast.photoKey,
        photoHiddenAt: toast.photoHiddenAt,
        countable: sql<boolean>`${countableToasts()}`,
        description: toastSession.description,
        userId: user.id,
        displayName: user.displayName,
        avatarId: user.avatarId,
      })
      .from(toast)
      .innerJoin(toastSession, eq(toastSession.id, toast.sessionId))
      .innerJoin(user, eq(user.id, toast.userId))
      .where(or(...candidateConditions));

    const voteCounts = new Map<
      string,
      { points: number; first: number; second: number; third: number }
    >();
    const ownerByToast = new Map(rawCandidates.map((c) => [c.toastId, c.userId]));
    for (const vote of votes) {
      if (ownerByToast.get(vote.toastId) === vote.voterId) continue;
      if (vote.rank < 1 || vote.rank > 3) continue;
      const tally = voteCounts.get(vote.toastId) ?? { points: 0, first: 0, second: 0, third: 0 };
      tally.points += pointsForRank(vote.rank);
      if (vote.rank === 1) tally.first += 1;
      else if (vote.rank === 2) tally.second += 1;
      else tally.third += 1;
      voteCounts.set(vote.toastId, tally);
    }

    const built = await Promise.all(
      rawCandidates.map(async (row) => {
        const counts = voteCounts.get(row.toastId) ?? { points: 0, first: 0, second: 0, third: 0 };
        return {
          toastId: row.toastId,
          user: { id: row.userId, displayName: row.displayName, avatarId: row.avatarId },
          eatenAt: row.eatenAt.toISOString(),
          description: row.description,
          photoUrl: row.photoKey ? await this.storage.presignGet(row.photoKey) : null,
          removed: !row.countable,
          photoHidden: row.photoHiddenAt !== null,
          isWinner: row.toastId === winnerToastId,
          points: counts.points,
          firstPlaceVotes: counts.first,
          secondPlaceVotes: counts.second,
          thirdPlaceVotes: counts.third,
        };
      }),
    );

    return {
      weekStart: finalized.weekStart,
      status: finalized.status,
      decisionMethod: finalized.decisionMethod,
      winningPoints: finalized.winningPoints,
      voterCount: finalized.voterCount,
      candidates: rankAdminResults(built),
    };
  }

  /** The finalized entry for one week; null while the week isn't finalized. */
  async forWeek(weekStart: LocalDate): Promise<ToastOfTheWeek | null> {
    const [row] = await this.rows(eq(toastOfTheWeek.weekStart, weekStart), 1);
    return row ? this.toEntry(row) : null;
  }

  /** Last week's winner, which the home screen shows all week. */
  async lastWeek(today: LocalDate): Promise<ToastOfTheWeek | null> {
    return this.forWeek(previousWeekStart(today));
  }

  /** Every finalized week, newest first. */
  async history({ cursor, limit }: PageQuery): Promise<ToastOfTheWeekPage> {
    const after = cursor === undefined ? null : decodeCursor(cursor, keysetSchema);
    const rows = await this.rows(
      after ? lt(toastOfTheWeek.weekStart, after.weekStart) : undefined,
      limit + 1,
    );
    const page = toPage(rows, limit, (row) => ({ weekStart: row.weekStart }));
    return {
      items: await Promise.all(page.items.map((row) => this.toEntry(row))),
      nextCursor: page.nextCursor,
    };
  }

  private eligibleWhere(weekStart: LocalDate): SQL {
    const condition = and(
      isNotNull(toast.photoKey),
      isNull(toast.photoHiddenAt),
      gte(toast.localDate, weekStart),
      lt(toast.localDate, eligibleEndDate(weekStart)),
      countableToasts(),
    );
    if (!condition) throw new Error('Failed to build eligible toast filter');
    return condition;
  }

  private eligibleCandidates(
    executor: Pick<Database, 'select'>,
    weekStart: LocalDate,
  ): Promise<{ id: string; userId: string }[]> {
    return executor
      .select({ id: toast.id, userId: toast.userId })
      .from(toast)
      .where(this.eligibleWhere(weekStart))
      .orderBy(toast.id);
  }

  private rows(where: SQL | undefined, limit: number) {
    return this.db
      .select({
        weekStart: toastOfTheWeek.weekStart,
        decisionMethod: toastOfTheWeek.decisionMethod,
        winningPoints: toastOfTheWeek.winningPoints,
        voterCount: toastOfTheWeek.voterCount,
        toastId: toast.id,
        eatenAt: toast.eatenAt,
        photoKey: toast.photoKey,
        photoHiddenAt: toast.photoHiddenAt,
        countable: sql<boolean>`${countableToasts()}`,
        userId: user.id,
        displayName: user.displayName,
        avatarId: user.avatarId,
      })
      .from(toastOfTheWeek)
      .leftJoin(toast, eq(toast.id, toastOfTheWeek.toastId))
      .leftJoin(user, eq(user.id, toast.userId))
      .where(where)
      .orderBy(desc(toastOfTheWeek.weekStart))
      .limit(limit);
  }

  private async toEntry(
    row: Awaited<ReturnType<TotwService['rows']>>[number],
  ): Promise<ToastOfTheWeek> {
    const { weekStart, decisionMethod, winningPoints, voterCount } = row;
    if (row.toastId === null || row.userId === null || row.eatenAt === null) {
      return {
        weekStart,
        status: ToastOfTheWeekStatus.none,
        toast: null,
        decisionMethod,
        winningPoints,
        voterCount,
      };
    }
    const visible = canSeePhoto({
      hasPhoto: row.photoKey !== null,
      hidden: row.photoHiddenAt !== null,
      removed: !row.countable,
    });
    if (!visible || row.photoKey === null) {
      return {
        weekStart,
        status: ToastOfTheWeekStatus.removed,
        toast: null,
        decisionMethod,
        winningPoints,
        voterCount,
      };
    }
    return {
      weekStart,
      status: ToastOfTheWeekStatus.won,
      toast: {
        id: row.toastId,
        user: { id: row.userId, displayName: row.displayName ?? '', avatarId: row.avatarId },
        eatenAt: row.eatenAt.toISOString(),
        photoUrl: await this.storage.presignGet(row.photoKey),
      },
      decisionMethod,
      winningPoints,
      voterCount,
    };
  }
}
