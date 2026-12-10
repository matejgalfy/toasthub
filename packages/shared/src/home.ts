import { z } from 'zod';

import { clanAvatarIdSchema } from './clan.js';
import { streakSchema } from './streak.js';
import { homeTotwVotingSchema, toastOfTheWeekSchema } from './toast-of-the-week.js';
import { localeSchema } from './user.js';

/** `?locale=` for `GET /home`: chooses the fact language for guests (signed-in users default to their saved locale). */
export const homeQuerySchema = z.object({
  locale: localeSchema.optional(),
});
export type HomeQuery = z.infer<typeof homeQuerySchema>;

/** The toast fact of the day in the user's locale (SPEC §4.11). */
export const factSchema = z.object({
  id: z.int(),
  text: z.string(),
});
export type Fact = z.infer<typeof factSchema>;

/** The caller's clan, as the clan streak card shows it. */
export const homeClanSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  avatarId: clanAvatarIdSchema.nullable(),
});
export type HomeClan = z.infer<typeof homeClanSchema>;

export const homeResponseSchema = z.object({
  // The caller's countable toasts today (Europe/Bratislava); null for guests.
  todayCount: z.int().nonnegative().nullable(),
  // The caller's streak; null for guests.
  streak: streakSchema.nullable(),
  // The caller's clan and its streak; both null when not in a clan or for guests.
  clan: homeClanSchema.nullable(),
  clanStreak: streakSchema.nullable(),
  // Null only while there are no facts at all.
  fact: factSchema.nullable(),
  // Last week's winner; null until finalized.
  toastOfTheWeek: toastOfTheWeekSchema.nullable(),
  // Active Sunday voting status; null Mon–Sat or when fewer than 2 Mon–Sat toasts are eligible.
  totwVoting: homeTotwVotingSchema.nullable(),
});
export type HomeResponse = z.infer<typeof homeResponseSchema>;
