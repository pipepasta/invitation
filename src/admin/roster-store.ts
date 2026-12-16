import { changeSets, guests, invitations, rosterEvents } from '@schema';
import { and, type db as appDb, asc, type BatchItem, desc, eq, isNull, sql } from 'void/db';
import type { AnswerRow } from '../domain/answers';
import { changedColumns, type Roster, type RosterChange } from '../domain/roster';
import { guardedChangeSet } from '../store/change-set';

type Db = typeof appDb;

const latestEventId = (invitationId: string) => sql<number>`COALESCE((
  SELECT MAX(e.id) FROM roster_events e JOIN change_sets c ON c.id = e.change_set_id
  WHERE c.invitation_id = ${invitationId}), 0)`;

/** The invitation, all its guests in reply-card order, and the id of its latest roster event (0 when none). */
export async function loadRoster(
  db: Db,
  invitationId: string,
): Promise<{ roster: Roster; baseEventId: number } | null> {
  const [[found], guestRows] = await db.batch([
    db
      .select({ invitation: invitations, baseEventId: latestEventId(invitationId) })
      .from(invitations)
      .where(eq(invitations.id, invitationId)),
    db.select().from(guests).where(eq(guests.invitationId, invitationId)).orderBy(asc(guests.position), asc(guests.id)),
  ]);
  return found ? { roster: { invitation: found.invitation, guests: guestRows }, baseEventId: found.baseEventId } : null;
}

export type RosterOutcome = 'applied' | 'duplicate' | 'stale';

/**
 * Writes one roster save in a single batch, the only writer of roster rows. The change set goes in
 * only while `baseEventId` is still the invitation's latest roster event; otherwise the first
 * roster event fails its foreign key and the batch writes nothing. A change set id that is already
 * saved means the same form came twice; its primary key fails the batch.
 */
export async function applyRosterChange(
  db: Db,
  input: {
    changeSetId: string;
    invitationId: string;
    actorEmail: string;
    baseEventId: number;
    changes: readonly [RosterChange, ...RosterChange[]];
    now: Date;
  },
): Promise<RosterOutcome> {
  const { changeSetId, invitationId, actorEmail, baseEventId, changes, now } = input;
  const created = changes.find((c) => c.entity === 'invitation' && c.before === null);
  const statements: BatchItem<'sqlite'>[] = [
    // A new invitation goes in first, so the same create form a second time fails on its id.
    ...(created ? [rowWrite(db, created)] : []),
    guardedChangeSet(
      db,
      { id: changeSetId, invitationId, kind: 'roster', actor: 'admin', actorEmail, now },
      { latestEventId: latestEventId(invitationId), baseEventId },
    ),
    ...changes.map((c) =>
      db.insert(rosterEvents).values({
        changeSetId,
        entity: c.entity,
        entityId: c.entityId,
        before: c.before && JSON.stringify(c.before),
        after: JSON.stringify(c.after),
      }),
    ),
    ...changes.filter((c) => c !== created).map((c) => rowWrite(db, c)),
  ];
  try {
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]);
    return 'applied';
  } catch (error) {
    const [saved] = await db.select({ id: changeSets.id }).from(changeSets).where(eq(changeSets.id, changeSetId));
    if (saved) return 'duplicate';
    const latest = await loadRoster(db, invitationId);
    if (latest?.baseEventId !== baseEventId) return 'stale';
    throw error;
  }
}

/** Inserts a new row, or updates only the columns that changed so other writers' columns stay. */
function rowWrite(db: Db, change: RosterChange): BatchItem<'sqlite'> {
  if (change.entity === 'invitation') {
    if (!change.before) return db.insert(invitations).values(change.after);
    return db
      .update(invitations)
      .set(changedColumns(change.before, change.after))
      .where(eq(invitations.id, change.entityId));
  }
  if (!change.before) return db.insert(guests).values(change.after);
  return db.update(guests).set(changedColumns(change.before, change.after)).where(eq(guests.id, change.entityId));
}

export type HistoryEntry = {
  id: number;
  entity: 'invitation' | 'guest';
  entityId: string;
  before: string | null;
  after: string;
  at: Date;
  actor: 'guest' | 'admin';
  actorEmail: string | null;
};

/** The invitation's roster events, newest first, with who made them and when. */
export function loadHistory(db: Db, invitationId: string): Promise<HistoryEntry[]> {
  return db
    .select({
      id: rosterEvents.id,
      entity: rosterEvents.entity,
      entityId: rosterEvents.entityId,
      before: rosterEvents.before,
      after: rosterEvents.after,
      at: changeSets.createdAt,
      actor: changeSets.actor,
      actorEmail: changeSets.actorEmail,
    })
    .from(rosterEvents)
    .innerJoin(changeSets, eq(changeSets.id, rosterEvents.changeSetId))
    .where(eq(changeSets.invitationId, invitationId))
    .orderBy(desc(rosterEvents.id));
}

const guestReplies = and(eq(changeSets.kind, 'answers'), eq(changeSets.actor, 'guest'));
const notifyColumns = {
  invitationId: changeSets.invitationId,
  createdAt: changeSets.createdAt,
  notifiedAt: changeSets.notifiedAt,
  notifyError: changeSets.notifyError,
};

/** The guest's replies to one invitation, newest first, with what became of their notifications. */
export function loadGuestReplies(db: Db, invitationId: string) {
  return db
    .select(notifyColumns)
    .from(changeSets)
    .where(and(guestReplies, eq(changeSets.invitationId, invitationId)))
    .orderBy(desc(changeSets.createdAt));
}

/**
 * Every invitation, every active guest, the latest answer per (invitation, guest, field), and the
 * notification record of every guest reply: four queries, however many invitations there are.
 */
export async function loadOverview(db: Db) {
  const [invitationRows, guestRows, answerRows, replyRows] = await db.batch([
    db.select().from(invitations).orderBy(asc(invitations.createdAt), asc(invitations.id)),
    db.select().from(guests).where(isNull(guests.archivedAt)).orderBy(asc(guests.position), asc(guests.id)),
    db.all<AnswerRow & { invitationId: string }>(sql`
      SELECT invitation_id AS invitationId, guest_id AS guestId, field_key AS fieldKey, value FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY invitation_id, guest_id, field_key ORDER BY id DESC) AS n
        FROM answer_events
      ) WHERE n = 1`),
    db.select(notifyColumns).from(changeSets).where(guestReplies),
  ]);
  return { invitations: invitationRows, guests: guestRows, answers: answerRows, replies: replyRows };
}
