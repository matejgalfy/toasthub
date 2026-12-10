import { createHash } from 'node:crypto';

import {
  addDays,
  isoWeekday,
  type LocalDate,
  TOTW_RANK_POINTS,
  TotwDecisionMethod,
  weekStart,
} from '@toasthub/shared';

/** Returns a random integer in `[0, n)`. Injected, so tests decide tie-breaks and fallbacks. */
export type RandomIndex = (n: number) => number;

/** A uniform pick: every candidate has the same chance. Null when there is none. */
export function pickWinner<T>(candidates: readonly T[], randomIndex: RandomIndex): T | null {
  if (candidates.length === 0) return null;
  const index = randomIndex(candidates.length);
  const winner = Number.isInteger(index) ? candidates[index] : undefined;
  if (winner === undefined) {
    throw new RangeError(
      `Random index ${String(index)} is outside 0..${String(candidates.length - 1)}`,
    );
  }
  return winner;
}

/** The Monday of the week before the one `today` is in: the week finalized on Monday 00:00. */
export function previousWeekStart(today: LocalDate): LocalDate {
  return addDays(weekStart(today), -7);
}

export function isMonday(date: LocalDate): boolean {
  return isoWeekday(date) === 1;
}

export function isSunday(date: LocalDate): boolean {
  return isoWeekday(date) === 7;
}

/** Exclusive upper bound of a week's eligible Mon–Sat window: `[weekStart, Sunday)` (BR-TOTW-1). */
export function eligibleEndDate(start: LocalDate): LocalDate {
  return addDays(start, 6);
}

/** A week can be finalized once its Sunday is over (BR-TOTW-4). */
export function hasWeekEnded(start: LocalDate, today: LocalDate): boolean {
  return addDays(start, 7) <= today;
}

/** Ranked points: 1st = 3, 2nd = 2, 3rd = 1 (BR-TOTW-2). */
export function pointsForRank(rank: number): number {
  const points = TOTW_RANK_POINTS[rank - 1];
  if (points === undefined) {
    throw new RangeError(`Rank ${String(rank)} is outside 1..${String(TOTW_RANK_POINTS.length)}`);
  }
  return points;
}

/**
 * Deterministic per-user ballot order for a week (BR-TOTW-2): different for each user and week,
 * stable across reloads, and resilient if another candidate is removed mid-Sunday.
 */
export function shuffleBallot<T extends { id: string }>(
  candidates: readonly T[],
  week: LocalDate,
  voterId: string,
): T[] {
  return candidates
    .map((candidate) => ({
      candidate,
      key: createHash('sha256').update(`${week}:${voterId}:${candidate.id}`).digest('hex'),
    }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.candidate.id.localeCompare(b.candidate.id))
    .map((entry) => entry.candidate);
}

export interface TallyCandidate {
  id: string;
  userId: string;
}

export interface TallyVote {
  voterId: string;
  toastId: string;
  rank: number;
}

export interface CandidateScore {
  id: string;
  userId: string;
  points: number;
  firstPlaceVotes: number;
  secondPlaceVotes: number;
  thirdPlaceVotes: number;
}

export interface TallyResult {
  winner: TallyCandidate | null;
  decisionMethod: TotwDecisionMethod | null;
  winningPoints: number | null;
  voterCount: number;
  standings: CandidateScore[];
}

function compareScoreDesc(
  a: Pick<CandidateScore, 'points' | 'firstPlaceVotes' | 'secondPlaceVotes'>,
  b: Pick<CandidateScore, 'points' | 'firstPlaceVotes' | 'secondPlaceVotes'>,
): number {
  return (
    b.points - a.points ||
    b.firstPlaceVotes - a.firstPlaceVotes ||
    b.secondPlaceVotes - a.secondPlaceVotes
  );
}

/**
 * Finalizes one week's eligible Mon–Sat candidates from active voters' ranked ballots (BR-TOTW-4):
 * - 0 candidates → no winner
 * - 1 candidate → automatic win (`sole_candidate`)
 * - >= 2 candidates, 0 valid votes → uniform random pick (`random_fallback`)
 * - >= 2 candidates, >= 1 valid vote → highest points, then most 1st-place votes, then most 2nd-place
 *   votes, then uniform random among tied leaders (`voted`).
 */
export function tallyTotwVotes(
  candidates: readonly TallyCandidate[],
  votes: readonly TallyVote[],
  randomIndex: RandomIndex,
): TallyResult {
  if (candidates.length === 0) {
    return {
      winner: null,
      decisionMethod: null,
      winningPoints: null,
      voterCount: 0,
      standings: [],
    };
  }

  const ordered = [...candidates].sort((a, b) => a.id.localeCompare(b.id));
  const scores = new Map<string, CandidateScore>(
    ordered.map((c) => [
      c.id,
      {
        id: c.id,
        userId: c.userId,
        points: 0,
        firstPlaceVotes: 0,
        secondPlaceVotes: 0,
        thirdPlaceVotes: 0,
      },
    ]),
  );

  const validVoters = new Set<string>();
  for (const vote of votes) {
    const score = scores.get(vote.toastId);
    // Ignore votes for ineligible toasts and self-votes (defense in depth alongside PUT validation).
    if (!score || score.userId === vote.voterId) continue;
    if (vote.rank < 1 || vote.rank > TOTW_RANK_POINTS.length) continue;
    score.points += pointsForRank(vote.rank);
    if (vote.rank === 1) score.firstPlaceVotes += 1;
    else if (vote.rank === 2) score.secondPlaceVotes += 1;
    else score.thirdPlaceVotes += 1;
    validVoters.add(vote.voterId);
  }

  const standings = [...scores.values()].sort(
    (a, b) => compareScoreDesc(a, b) || a.id.localeCompare(b.id),
  );

  if (ordered.length === 1) {
    const sole = ordered[0] ?? null;
    return {
      winner: sole,
      decisionMethod: TotwDecisionMethod.sole_candidate,
      winningPoints: null,
      voterCount: 0,
      standings,
    };
  }

  if (validVoters.size === 0) {
    const winner = pickWinner(ordered, randomIndex);
    return {
      winner,
      decisionMethod: TotwDecisionMethod.random_fallback,
      winningPoints: null,
      voterCount: 0,
      standings,
    };
  }

  const top = standings[0];
  if (!top) {
    return {
      winner: null,
      decisionMethod: null,
      winningPoints: null,
      voterCount: 0,
      standings: [],
    };
  }
  const tiedLeaders = standings.filter((entry) => compareScoreDesc(entry, top) === 0);
  const winningScore =
    tiedLeaders.length === 1 ? top : (pickWinner(tiedLeaders, randomIndex) ?? top);

  return {
    winner: { id: winningScore.id, userId: winningScore.userId },
    decisionMethod: TotwDecisionMethod.voted,
    winningPoints: winningScore.points,
    voterCount: validVoters.size,
    standings,
  };
}

/**
 * Orders admin detailed results: winner first (so a tie-break or random winner sits at the top), then
 * by `(points, firstPlaceVotes, secondPlaceVotes)` descending and toastId ascending, with competition
 * ranks (`1, 1, 3`) shared on equal `(points, firstPlaceVotes, secondPlaceVotes)`.
 */
export function rankAdminResults<
  T extends {
    toastId: string;
    points: number;
    firstPlaceVotes: number;
    secondPlaceVotes: number;
    isWinner: boolean;
  },
>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    return compareScoreDesc(a, b) || a.toastId.localeCompare(b.toastId);
  });

  const ranked: (T & { rank: number })[] = [];
  for (const [index, row] of sorted.entries()) {
    const prev = ranked[index - 1];
    const tiedWithPrev = prev !== undefined && compareScoreDesc(prev, row) === 0;
    ranked.push({ ...row, rank: tiedWithPrev ? prev.rank : index + 1 });
  }
  return ranked;
}
