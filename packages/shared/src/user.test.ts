import { describe, expect, it } from 'vitest';

import { emailSchema, updateMeSchema } from './user.js';

describe('updateMeSchema', () => {
  it('accepts an empty patch', () => {
    expect(updateMeSchema.parse({})).toEqual({});
  });

  it('trims the display name before checking its length', () => {
    expect(updateMeSchema.parse({ displayName: '  Jo  ' })).toEqual({ displayName: 'Jo' });
    expect(updateMeSchema.safeParse({ displayName: ' J ' }).success).toBe(false);
  });

  it.each([
    [1, false],
    [2, true],
    [30, true],
    [31, false],
  ])('a display name of %i chars is valid: %s', (length, valid) => {
    expect(updateMeSchema.safeParse({ displayName: 'x'.repeat(length) }).success).toBe(valid);
  });

  it.each([0, 9, 2.5])('rejects avatarId %s', (avatarId) => {
    expect(updateMeSchema.safeParse({ avatarId }).success).toBe(false);
  });

  it('allows clearing the avatar', () => {
    expect(updateMeSchema.parse({ avatarId: null })).toEqual({ avatarId: null });
  });

  it('rejects unknown fields such as role', () => {
    expect(updateMeSchema.safeParse({ role: 'admin' }).success).toBe(false);
  });

  it('rejects an unknown locale', () => {
    expect(updateMeSchema.safeParse({ locale: 'de' }).success).toBe(false);
  });

  it('accepts totwVoteEmail boolean and rejects non-booleans', () => {
    expect(updateMeSchema.parse({ totwVoteEmail: false })).toEqual({ totwVoteEmail: false });
    expect(updateMeSchema.parse({ totwVoteEmail: true })).toEqual({ totwVoteEmail: true });
    expect(updateMeSchema.safeParse({ totwVoteEmail: 'false' }).success).toBe(false);
  });

  it('rejects profileVisibility, which is gone (SPEC §12 D67)', () => {
    expect(updateMeSchema.safeParse({ profileVisibility: 'public' }).success).toBe(false);
  });
});

describe('emailSchema', () => {
  it('trims before checking', () => {
    expect(emailSchema.parse('  ann@example.com ')).toBe('ann@example.com');
  });

  it.each(['', 'ann', 'ann@', '@example.com', 'ann @example.com'])('rejects %j', (email) => {
    expect(emailSchema.safeParse(email).success).toBe(false);
  });
});
