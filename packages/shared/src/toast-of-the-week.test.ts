import { describe, expect, it } from 'vitest';

import { submitTotwVoteSchema } from './toast-of-the-week.js';

const A = '01900000-0000-7000-8000-000000000001';
const B = '01900000-0000-7000-8000-000000000002';
const C = '01900000-0000-7000-8000-000000000003';
const D = '01900000-0000-7000-8000-000000000004';

describe('submitTotwVoteSchema', () => {
  it('accepts 0 to 3 distinct toast UUIDs', () => {
    expect(submitTotwVoteSchema.parse({ toastIds: [] })).toEqual({ toastIds: [] });
    expect(submitTotwVoteSchema.parse({ toastIds: [A] })).toEqual({ toastIds: [A] });
    expect(submitTotwVoteSchema.parse({ toastIds: [A, B, C] })).toEqual({ toastIds: [A, B, C] });
  });

  it('rejects more than 3 picks, duplicates, bad UUIDs and unknown fields', () => {
    expect(submitTotwVoteSchema.safeParse({ toastIds: [A, B, C, D] }).success).toBe(false);
    expect(submitTotwVoteSchema.safeParse({ toastIds: [A, B, A] }).success).toBe(false);
    expect(submitTotwVoteSchema.safeParse({ toastIds: ['not-a-uuid'] }).success).toBe(false);
    expect(submitTotwVoteSchema.safeParse({ toastIds: [A], extra: true }).success).toBe(false);
  });
});
