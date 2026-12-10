import { z } from 'zod';

import { pageSchema } from './pagination.js';
import { userSummarySchema } from './profile.js';
import { localDateSchema } from './time.js';

/** Maximum ranked picks a user may cast on a Sunday ballot (BR-TOTW-2). */
export const TOTW_MAX_VOTES = 3;

/** Points awarded by rank: 1st = 3, 2nd = 2, 3rd = 1 (BR-TOTW-2). */
export const TOTW_RANK_POINTS = [3, 2, 1] as const;

/**
 * How a finalized week turned out (SPEC §4.10): `won` has a winner to show; `none` had no eligible
 * toast; `removed` had a winner that can't be shown any more (deleted, rejected, photo hidden or owner
 * banned).
 */
export const ToastOfTheWeekStatus = { won: 'won', none: 'none', removed: 'removed' } as const;
export const toastOfTheWeekStatusSchema = z.enum(ToastOfTheWeekStatus);
export type ToastOfTheWeekStatus = z.infer<typeof toastOfTheWeekStatusSchema>;

/** How the winning toast was decided on Monday 00:00 (BR-TOTW-4). */
export const TotwDecisionMethod = {
  voted: 'voted',
  sole_candidate: 'sole_candidate',
  random_fallback: 'random_fallback',
} as const;
export const totwDecisionMethodSchema = z.enum(TotwDecisionMethod);
export type TotwDecisionMethod = z.infer<typeof totwDecisionMethodSchema>;

/** The winning toast: the lead toast of a session with a photo. */
export const toastOfTheWeekToastSchema = z.object({
  id: z.uuid(),
  user: userSummarySchema,
  eatenAt: z.iso.datetime(),
  // Presigned and valid for 1 hour. Every signed-in user may see it (BR-TOTW-4).
  photoUrl: z.url(),
});
export type ToastOfTheWeekToast = z.infer<typeof toastOfTheWeekToastSchema>;

export const toastOfTheWeekSchema = z.object({
  // The Monday of the week the toast was eligible in.
  weekStart: localDateSchema,
  status: toastOfTheWeekStatusSchema,
  // Only when `status` is `won`.
  toast: toastOfTheWeekToastSchema.nullable(),
  // Null for `none` or pre-voting legacy weeks.
  decisionMethod: totwDecisionMethodSchema.nullable(),
  // Winning total points when `decisionMethod === 'voted'`; null otherwise.
  winningPoints: z.int().nonnegative().nullable(),
  // Distinct voters with at least one valid vote in the final tally.
  voterCount: z.int().nonnegative(),
});
export type ToastOfTheWeek = z.infer<typeof toastOfTheWeekSchema>;

/** Finalized weeks, newest first. */
export const toastOfTheWeekPageSchema = pageSchema(toastOfTheWeekSchema);
export type ToastOfTheWeekPage = z.infer<typeof toastOfTheWeekPageSchema>;

/** Sunday voting banner state on `/home` (non-null only on Sunday with >= 2 eligible Mon–Sat posts). */
export const homeTotwVotingSchema = z.object({
  weekStart: localDateSchema,
  eligibleCount: z.int().min(2),
  // Eligible posts not owned by the caller (0 if all eligible posts are theirs).
  votableCount: z.int().nonnegative(),
  // True when the caller currently has at least one valid pick saved for this week.
  hasVoted: z.boolean(),
});
export type HomeTotwVoting = z.infer<typeof homeTotwVotingSchema>;

/** One anonymous candidate on a user's Sunday ballot (BR-TOTW-2): no author info. */
export const totwBallotCandidateSchema = z.object({
  toastId: z.uuid(),
  photoUrl: z.url(),
  description: z.string().nullable(),
});
export type TotwBallotCandidate = z.infer<typeof totwBallotCandidateSchema>;

/** The caller's current Sunday voting state (`GET` / `PUT /toast-of-the-week/vote`). */
export const totwVoteStateSchema = z.object({
  weekStart: localDateSchema,
  open: z.boolean(),
  eligibleCount: z.int().nonnegative(),
  // Populated only while `open` is true; excludes caller's own toasts.
  candidates: z.array(totwBallotCandidateSchema),
  // Caller's ranked picks (0–3 distinct toast IDs: index 0 = 1st = 3 pts, 1 = 2nd = 2 pts, 2 = 3rd = 1 pt).
  myVotes: z.array(z.uuid()).max(TOTW_MAX_VOTES),
});
export type TotwVoteState = z.infer<typeof totwVoteStateSchema>;

/** Replaces the caller's ranked picks for the current Sunday (`[]` clears all picks). */
export const submitTotwVoteSchema = z.strictObject({
  toastIds: z
    .array(z.uuid())
    .max(TOTW_MAX_VOTES)
    .refine((ids) => new Set(ids).size === ids.length, 'Each toast can only be picked once'),
});
export type SubmitTotwVote = z.infer<typeof submitTotwVoteSchema>;
