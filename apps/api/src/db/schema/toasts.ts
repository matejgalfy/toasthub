import {
  TIME_ZONE,
  TOAST_SESSION_DESCRIPTION_MAX_LENGTH,
  ToastStatus,
  TotwDecisionMethod,
} from '@toasthub/shared';
import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { clan } from './clans';
import { createdAt, enumValues, id, timestamptz } from './columns';

export const toastStatusEnum = pgEnum('toast_status', enumValues(ToastStatus));
export const totwDecisionMethodEnum = pgEnum(
  'totw_decision_method',
  enumValues(TotwDecisionMethod),
);

// One log of 1–10 toasts eaten in one sitting (SPEC §4.3 BR-TOAST-5). Not named `session`, which is Better
// Auth's table.
export const toastSession = pgTable(
  'toast_session',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    // The only day the session can be edited (BR-TOAST-7), derived like `toast.local_date` (SPEC §12 D29).
    localDate: date()
      .generatedAlwaysAs(sql.raw(`(created_at AT TIME ZONE '${TIME_ZONE}')::date`))
      .notNull(),
    description: varchar({ length: TOAST_SESSION_DESCRIPTION_MAX_LENGTH }),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
  },
  // The history list and the global feed (§4.14), newest first.
  (t) => [
    index('toast_session_user_id_created_at_idx').on(t.userId, t.createdAt.desc(), t.id.desc()),
    index('toast_session_created_at_idx').on(t.createdAt.desc(), t.id.desc()),
  ],
);

export const toast = pgTable(
  'toast',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sessionId: uuid()
      .notNull()
      .references(() => toastSession.id, { onDelete: 'cascade' }),
    // The clan at logging time; leaving later doesn't move the toast (SPEC §12 D9).
    clanId: uuid().references(() => clan.id, { onDelete: 'set null' }),
    eatenAt: timestamptz().defaultNow().notNull(),
    // Derived by Postgres so it can never disagree with `eaten_at` (SPEC §12 D29).
    localDate: date()
      .generatedAlwaysAs(sql.raw(`(eaten_at AT TIME ZONE '${TIME_ZONE}')::date`))
      .notNull(),
    // Only on a session's lead toast: its first one, which lowering the count never removes.
    photoKey: text(),
    photoHiddenAt: timestamptz(),
    status: toastStatusEnum().default(ToastStatus.active).notNull(),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    index('toast_user_id_local_date_idx').on(t.userId, t.localDate),
    index('toast_clan_id_local_date_idx').on(t.clanId, t.localDate),
    index('toast_session_id_idx').on(t.sessionId),
    // Toast of the week candidates.
    index('toast_photo_local_date_idx')
      .on(t.localDate)
      .where(sql`${t.photoKey} IS NOT NULL`),
  ],
);

// Photos taken off a toast by a replace or remove. The object stays until the cleanup job (M15) deletes
// it, since an open `photo_report` on the toast may still need it (SPEC §12 D44).
export const discardedPhoto = pgTable(
  'discarded_photo',
  {
    key: text().primaryKey(),
    toastId: uuid()
      .notNull()
      .references(() => toast.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [index('discarded_photo_toast_id_idx').on(t.toastId)],
);

export const like = pgTable(
  'like',
  {
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    toastId: uuid()
      .notNull()
      .references(() => toast.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  // Toast first, so like counts per toast use the PK index.
  (t) => [primaryKey({ columns: [t.toastId, t.userId] })],
);

export const toastOfTheWeek = pgTable(
  'toast_of_the_week',
  {
    weekStart: date().primaryKey(),
    // Null when no toast was eligible.
    toastId: uuid().references(() => toast.id, { onDelete: 'set null' }),
    drawnAt: timestamptz().defaultNow().notNull(),
    // Legacy column kept nullable for backwards compatibility with older releases and historical rows.
    drawnBy: uuid().references(() => user.id, { onDelete: 'set null' }),
    // How the winner was decided (SPEC §4.10 BR-TOTW-4); null for `none` or pre-voting legacy rows.
    decisionMethod: totwDecisionMethodEnum(),
    // Winner's total ranked points when `decisionMethod = 'voted'`; null otherwise.
    winningPoints: integer(),
    // Distinct voters with at least one valid vote in the final tally.
    voterCount: integer().default(0).notNull(),
    createdAt: createdAt(),
  },
  (t) => [check('toast_of_the_week_monday', sql`extract(isodow from ${t.weekStart}) = 1`)],
);

// One ranked pick (1st = 3 pts, 2nd = 2 pts, 3rd = 1 pt) cast during Sunday voting (BR-TOTW-2).
export const totwVote = pgTable(
  'totw_vote',
  {
    weekStart: date().notNull(),
    voterId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    rank: smallint().notNull(),
    toastId: uuid()
      .notNull()
      .references(() => toast.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    updatedAt: timestamptz()
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.weekStart, t.voterId, t.rank] }),
    uniqueIndex('totw_vote_week_voter_toast_idx').on(t.weekStart, t.voterId, t.toastId),
    index('totw_vote_week_toast_idx').on(t.weekStart, t.toastId),
    check('totw_vote_monday', sql`extract(isodow from ${t.weekStart}) = 1`),
    check('totw_vote_rank_range', sql`${t.rank} BETWEEN 1 AND 3`),
  ],
);

// Records sent Sunday voting reminder emails so retried jobs never double-email a user (BR-TOTW-3).
export const totwVoteEmailLog = pgTable(
  'totw_vote_email_log',
  {
    weekStart: date().notNull(),
    userId: uuid()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sentAt: timestamptz().defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.weekStart, t.userId] }),
    check('totw_vote_email_log_monday', sql`extract(isodow from ${t.weekStart}) = 1`),
  ],
);
