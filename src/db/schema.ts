import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { AdapterAccountType } from 'next-auth/adapters';
import type { StoredChoice, TranslationRecord, WordState } from '@/core/types';

// Auth.js tables: as defined by @auth/drizzle-adapter for Postgres.
export const users = pgTable('user', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name'),
  email: text('email').unique(),
  emailVerified: timestamp('emailVerified', { mode: 'date' }),
  image: text('image'),
});

export const accounts = pgTable(
  'account',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').$type<AdapterAccountType>().notNull(),
    provider: text('provider').notNull(),
    providerAccountId: text('providerAccountId').notNull(),
    refresh_token: text('refresh_token'),
    access_token: text('access_token'),
    expires_at: integer('expires_at'),
    token_type: text('token_type'),
    scope: text('scope'),
    id_token: text('id_token'),
    session_state: text('session_state'),
  },
  (account) => [primaryKey({ columns: [account.provider, account.providerAccountId] })],
);

export const sessions = pgTable('session', {
  sessionToken: text('sessionToken').primaryKey(),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expires: timestamp('expires', { mode: 'date' }).notNull(),
});

export const verificationTokens = pgTable(
  'verificationToken',
  {
    identifier: text('identifier').notNull(),
    token: text('token').notNull(),
    expires: timestamp('expires', { mode: 'date' }).notNull(),
  },
  (vt) => [primaryKey({ columns: [vt.identifier, vt.token] })],
);

// App tables.
export const profiles = pgTable('profiles', {
  userId: text('userId')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  homeLang: text('homeLang').notNull(),
  targetLang: text('targetLang').notNull(),
  lastActiveAt: timestamp('lastActiveAt', { withTimezone: true }),
});

export const userSources = pgTable(
  'user_sources',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sourceId: text('sourceId').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sourceId] })],
);

export const items = pgTable(
  'items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sourceId: text('sourceId').notNull(),
    url: text('url').notNull().unique(),
    headline: text('headline').notNull(),
    body: text('body').notNull(),
    textHash: text('textHash').notNull(),
    author: text('author'), // from the feed entry, when it names one
    publishedAt: timestamp('publishedAt', { withTimezone: true }).notNull(),
    fetchedAt: timestamp('fetchedAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('items_source_published_idx').on(t.sourceId, t.publishedAt.desc())],
);

export const translations = pgTable(
  'translations',
  {
    itemId: uuid('itemId')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    targetLang: text('targetLang').notNull(),
    status: text('status').$type<'ok' | 'failed'>().notNull(),
    textHash: text('textHash').notNull(),
    record: jsonb('record').$type<TranslationRecord | null>(),
    createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.targetLang] })],
);

// One row per model call (first try, retry, bad output or thrown error). The daily cap counts these.
// No foreign key: the cost log outlives the items it mentions.
export const translationAttempts = pgTable(
  'translation_attempts',
  {
    id: serial('id').primaryKey(),
    itemId: uuid('itemId').notNull(),
    targetLang: text('targetLang').notNull(),
    sourceId: text('sourceId').notNull(),
    attemptedAt: timestamp('attemptedAt', { withTimezone: true }).notNull().defaultNow(),
    outcome: text('outcome').$type<'ok' | 'failed' | 'error'>().notNull(),
    reason: text('reason'), // short, for failed and error
  },
  (t) => [index('translation_attempts_pair_idx').on(t.sourceId, t.targetLang, t.attemptedAt)],
);

export const wordStates = pgTable(
  'word_states',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetLang: text('targetLang').notNull(),
    wordKey: text('wordKey').notNull(),
    lemma: text('lemma').notNull(),
    meaning: text('meaning').notNull(),
    status: text('status').$type<WordState['status']>().notNull(),
    step: integer('step').notNull().default(0),
    dueOn: date('dueOn', { mode: 'string' }).$type<WordState['dueOn']>(),
    gotItCount: integer('gotItCount').notNull().default(0),
    lastVerdict: text('lastVerdict').$type<WordState['lastVerdict']>(),
    pooled: boolean('pooled').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.targetLang, t.wordKey] })],
);

export const readerItems = pgTable(
  'reader_items',
  {
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: uuid('itemId')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    targetLang: text('targetLang').notNull(),
    offers: jsonb('offers').$type<StoredChoice['offers']>().notNull(),
    flipped: jsonb('flipped').$type<StoredChoice['flipped']>().notNull(),
    textHash: text('textHash').notNull(),
    firstShownAt: timestamp('firstShownAt', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId, t.targetLang] })],
);
