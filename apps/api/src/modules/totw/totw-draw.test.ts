import { TotwDecisionMethod } from '@toasthub/shared';
import { describe, expect, it } from 'vitest';

import {
  eligibleEndDate,
  hasWeekEnded,
  isMonday,
  isSunday,
  pickWinner,
  pointsForRank,
  previousWeekStart,
  rankAdminResults,
  shuffleBallot,
  tallyTotwVotes,
} from './totw-draw';

describe('pickWinner', () => {
  it('has no winner without candidates', () => {
    expect(pickWinner([], () => 0)).toBeNull();
  });

  it('asks for an index below the number of candidates and takes that one', () => {
    const asked: number[] = [];
    const winner = pickWinner(['a', 'b', 'c'], (n) => {
      asked.push(n);
      return 2;
    });
    expect(asked).toEqual([3]);
    expect(winner).toBe('c');
  });

  it('gives every candidate the same chance', () => {
    const candidates = ['a', 'b', 'c', 'd'];
    const wins = new Map<string, number>();
    for (let i = 0; i < candidates.length; i++) {
      const winner = pickWinner(candidates, () => i);
      if (winner !== null) wins.set(winner, (wins.get(winner) ?? 0) + 1);
    }
    expect(Object.fromEntries(wins)).toEqual({ a: 1, b: 1, c: 1, d: 1 });
  });

  it('rejects an index the source should never give', () => {
    expect(() => pickWinner(['a', 'b'], () => 2)).toThrow(RangeError);
    expect(() => pickWinner(['a', 'b'], () => -1)).toThrow(RangeError);
    expect(() => pickWinner(['a', 'b'], () => 0.5)).toThrow(RangeError);
  });
});

describe('date helpers', () => {
  it('computes previousWeekStart, eligibleEndDate, isMonday, isSunday and hasWeekEnded', () => {
    expect(previousWeekStart('2026-11-02')).toBe('2026-10-26');
    expect(previousWeekStart('2026-11-08')).toBe('2026-10-26');
    expect(previousWeekStart('2027-01-04')).toBe('2026-12-28');

    // Mon 2026-10-26 .. Sat 2026-10-31 -> half-open end is Sun 2026-11-01 (BR-TOTW-1).
    expect(eligibleEndDate('2026-10-26')).toBe('2026-11-01');

    expect(isMonday('2026-10-26')).toBe(true);
    expect(isMonday('2026-10-27')).toBe(false);
    expect(isSunday('2026-11-01')).toBe(true);
    expect(isSunday('2026-10-31')).toBe(false);

    expect(hasWeekEnded('2026-10-26', '2026-11-01')).toBe(false);
    expect(hasWeekEnded('2026-10-26', '2026-11-02')).toBe(true);
  });

  it('maps rank 1..3 to 3/2/1 points', () => {
    expect(pointsForRank(1)).toBe(3);
    expect(pointsForRank(2)).toBe(2);
    expect(pointsForRank(3)).toBe(1);
    expect(() => pointsForRank(0)).toThrow(RangeError);
    expect(() => pointsForRank(4)).toThrow(RangeError);
  });
});

describe('shuffleBallot', () => {
  const candidates = Array.from({ length: 12 }, (_, i) => ({ id: `toast-${String(i)}` }));

  it('is deterministic for the same week and voter, and varies across voters and weeks', () => {
    const a1 = shuffleBallot(candidates, '2026-10-26', 'voter-a').map((c) => c.id);
    const a2 = shuffleBallot(candidates, '2026-10-26', 'voter-a').map((c) => c.id);
    const b1 = shuffleBallot(candidates, '2026-10-26', 'voter-b').map((c) => c.id);
    const nextWeek = shuffleBallot(candidates, '2026-11-02', 'voter-a').map((c) => c.id);

    expect(a1).toEqual(a2);
    expect(a1).not.toEqual(b1);
    expect(a1).not.toEqual(nextWeek);
    expect([...a1].sort()).toEqual(candidates.map((c) => c.id).sort());
  });
});

describe('tallyTotwVotes', () => {
  const c1 = { id: 'toast-1', userId: 'ann' };
  const c2 = { id: 'toast-2', userId: 'bob' };
  const c3 = { id: 'toast-3', userId: 'cyril' };

  it('returns no winner when there are no candidates', () => {
    const asked: number[] = [];
    const result = tallyTotwVotes([], [], (n) => {
      asked.push(n);
      return 0;
    });
    expect(result).toEqual({
      winner: null,
      decisionMethod: null,
      winningPoints: null,
      voterCount: 0,
      standings: [],
    });
    expect(asked).toEqual([]);
  });

  it('automatically crowns a sole candidate without calling random', () => {
    const asked: number[] = [];
    const result = tallyTotwVotes([c1], [], (n) => {
      asked.push(n);
      return 0;
    });
    expect(result.winner).toEqual(c1);
    expect(result.decisionMethod).toBe(TotwDecisionMethod.sole_candidate);
    expect(result.winningPoints).toBeNull();
    expect(result.voterCount).toBe(0);
    expect(asked).toEqual([]);
  });

  it('falls back to a uniform random pick when there are no valid votes', () => {
    const asked: number[] = [];
    const result = tallyTotwVotes(
      [c3, c1, c2],
      // Self-vote and vote for unknown toast are ignored -> 0 valid votes.
      [
        { voterId: 'ann', toastId: c1.id, rank: 1 },
        { voterId: 'dana', toastId: 'missing', rank: 1 },
      ],
      (n) => {
        asked.push(n);
        return 1;
      },
    );
    expect(asked).toEqual([3]);
    expect(result.winner).toEqual(c2);
    expect(result.decisionMethod).toBe(TotwDecisionMethod.random_fallback);
    expect(result.winningPoints).toBeNull();
    expect(result.voterCount).toBe(0);
  });

  it('awards 3/2/1 points and crowns the outright points leader without RNG', () => {
    const asked: number[] = [];
    const result = tallyTotwVotes(
      [c1, c2, c3],
      [
        { voterId: 'dana', toastId: c2.id, rank: 1 }, // +3
        { voterId: 'dana', toastId: c1.id, rank: 2 }, // +2
        { voterId: 'dana', toastId: c3.id, rank: 3 }, // +1
        { voterId: 'emil', toastId: c2.id, rank: 2 }, // +2 -> c2 = 5
        { voterId: 'emil', toastId: c1.id, rank: 1 }, // +3 -> c1 = 5... wait, let's make c2 win
        { voterId: 'frank', toastId: c2.id, rank: 3 }, // +1 -> c2 = 6
      ],
      (n) => {
        asked.push(n);
        return 0;
      },
    );
    expect(asked).toEqual([]);
    expect(result.winner).toEqual(c2);
    expect(result.decisionMethod).toBe(TotwDecisionMethod.voted);
    expect(result.winningPoints).toBe(6);
    expect(result.voterCount).toBe(3);
  });

  it('breaks point ties by most 1st-place votes, then most 2nd-place votes', () => {
    // c1 gets 1st (3 pts); c2 gets 2nd + 3rd (3 pts) -> c1 wins on 1st-place votes.
    const byFirst = tallyTotwVotes(
      [c1, c2],
      [
        { voterId: 'dana', toastId: c1.id, rank: 1 },
        { voterId: 'emil', toastId: c2.id, rank: 2 },
        { voterId: 'frank', toastId: c2.id, rank: 3 },
      ],
      () => {
        throw new Error('RNG should not be called');
      },
    );
    expect(byFirst.winner).toEqual(c1);
    expect(byFirst.winningPoints).toBe(3);

    // c1 gets 2nd (2 pts); c2 gets 3rd + 3rd (2 pts) -> c1 wins on 2nd-place votes.
    const bySecond = tallyTotwVotes(
      [c1, c2],
      [
        { voterId: 'dana', toastId: c1.id, rank: 2 },
        { voterId: 'emil', toastId: c2.id, rank: 3 },
        { voterId: 'frank', toastId: c2.id, rank: 3 },
      ],
      () => {
        throw new Error('RNG should not be called');
      },
    );
    expect(bySecond.winner).toEqual(c1);
    expect(bySecond.winningPoints).toBe(2);
  });

  it('uses uniform random among exact ties on points, 1st-place and 2nd-place votes', () => {
    const asked: number[] = [];
    const votes = [
      { voterId: 'dana', toastId: c1.id, rank: 1 },
      { voterId: 'emil', toastId: c2.id, rank: 1 },
      { voterId: 'frank', toastId: c3.id, rank: 3 },
    ];
    const first = tallyTotwVotes([c1, c2, c3], votes, (n) => {
      asked.push(n);
      return 0;
    });
    const second = tallyTotwVotes([c1, c2, c3], votes, (n) => {
      asked.push(n);
      return 1;
    });
    expect(asked).toEqual([2, 2]);
    expect(first.winner).toEqual(c1);
    expect(second.winner).toEqual(c2);
  });
});

describe('rankAdminResults', () => {
  it('places the winner first and assigns competition ranks (1, 1, 3)', () => {
    const ranked = rankAdminResults([
      { toastId: 'a', points: 3, firstPlaceVotes: 1, secondPlaceVotes: 0, isWinner: false },
      { toastId: 'b', points: 3, firstPlaceVotes: 1, secondPlaceVotes: 0, isWinner: true },
      { toastId: 'c', points: 2, firstPlaceVotes: 0, secondPlaceVotes: 1, isWinner: false },
    ]);
    expect(ranked.map((r) => ({ id: r.toastId, rank: r.rank }))).toEqual([
      { id: 'b', rank: 1 },
      { id: 'a', rank: 1 },
      { id: 'c', rank: 3 },
    ]);
  });
});
