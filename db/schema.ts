import { integer, sqliteTable, text } from 'void/schema-d1';

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });

/** The current roster: one row per invitation. */
export const invitations = sqliteTable('invitations', {
  id: text('id').primaryKey(),
  token: text('token').notNull().unique(),
  addresseeJa: text('addressee_ja').notNull(),
  addresseeEn: text('addressee_en').notNull(),
  memo: text('memo'),
  openedAt: timestamp('opened_at'),
  archivedAt: timestamp('archived_at'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

/** The current roster: guests of an invitation, in reply-card order. */
export const guests = sqliteTable('guests', {
  id: text('id').primaryKey(),
  invitationId: text('invitation_id')
    .notNull()
    .references(() => invitations.id),
  position: integer('position').notNull(),
  nameJa: text('name_ja').notNull(),
  kind: text('kind', { enum: ['adult', 'child'] }).notNull(),
  archivedAt: timestamp('archived_at'),
  createdAt: timestamp('created_at').notNull(),
  updatedAt: timestamp('updated_at').notNull(),
});

/** One submission or save. Append-only; the id is issued when the form is drawn, so a repeat is a duplicate. */
export const changeSets = sqliteTable('change_sets', {
  id: text('id').primaryKey(),
  invitationId: text('invitation_id')
    .notNull()
    .references(() => invitations.id),
  kind: text('kind', { enum: ['answers', 'roster'] }).notNull(),
  actor: text('actor', { enum: ['guest', 'admin'] }).notNull(),
  actorEmail: text('actor_email'),
  createdAt: timestamp('created_at').notNull(),
  notifiedAt: timestamp('notified_at'),
  notifyError: text('notify_error'),
});

/** Answer changes. Append-only; the latest row per (invitation, guest, field) is the current answer. */
export const answerEvents = sqliteTable('answer_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  changeSetId: text('change_set_id')
    .notNull()
    .references(() => changeSets.id),
  invitationId: text('invitation_id')
    .notNull()
    .references(() => invitations.id),
  guestId: text('guest_id').references(() => guests.id),
  fieldKey: text('field_key').notNull(),
  value: text('value'),
});

/** Roster changes. Append-only; before is null for a new row. */
export const rosterEvents = sqliteTable('roster_events', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  changeSetId: text('change_set_id')
    .notNull()
    .references(() => changeSets.id),
  entity: text('entity', { enum: ['invitation', 'guest'] }).notNull(),
  entityId: text('entity_id').notNull(),
  before: text('before'),
  after: text('after').notNull(),
});
