import { answerEvents, changeSets, guests, invitations } from '@schema';
import { and, type db as appDb, asc, desc, eq, isNull, type SQL, type SQLWrapper, sql } from 'void/db';
import { type AnswerChange, type Answers, answersFromRows, type GuestId } from '../domain/answers';
import type { GuestRow, InvitationRow } from '../domain/roster';
import { type Actor, guardedChangeSet } from './change-set';

type Db = typeof appDb;

const latestAnswerEventId = (invitationId: string | SQLWrapper) => sql<number>`COALESCE((
  SELECT MAX(id) FROM answer_events WHERE invitation_id = ${invitationId}), 0)`;

/** A live invitation as its guest sees it: its active guests in reply-card order and their current answers. */
export type GuestInvitation = {
  invitation: InvitationRow;
  guests: GuestRow[];
  answers: Answers;
  /** The id of the invitation's latest answer event, 0 when none; the reply card is drawn at it. */
  baseEventId: number;
  /** Whether the guest has sent a reply before; the admin's answers on their behalf do not count. */
  hasGuestAnswer: boolean;
};

/** The invitation behind a token, or null when there is none or it was archived. */
export function loadByToken(db: Db, token: string): Promise<GuestInvitation | null> {
  // Subqueries name the invitation through its token: Drizzle writes a column of the outer table
  // without its table name, which SQLite would read as a column of the inner one.
  return load(db, {
    match: and(eq(invitations.token, token), isNull(invitations.archivedAt)),
    invitationId: sql`(SELECT id FROM invitations WHERE token = ${token} AND archived_at IS NULL)`,
  });
}

/** An invitation by its id, archived or not, as the admin's proxy answers see it. Null when there is none. */
export function loadById(db: Db, invitationId: string): Promise<GuestInvitation | null> {
  return load(db, { match: eq(invitations.id, invitationId), invitationId });
}

async function load(
  db: Db,
  { match, invitationId }: { match: SQL | undefined; invitationId: string | SQL },
): Promise<GuestInvitation | null> {
  // The latest event per (guest, field). Built with the query builder: Drizzle's D1 batch cannot
  // bind the parameters of a raw db.all().
  const ranked = db
    .select({
      guestId: answerEvents.guestId,
      fieldKey: answerEvents.fieldKey,
      value: answerEvents.value,
      n: sql<number>`ROW_NUMBER() OVER (PARTITION BY ${answerEvents.guestId}, ${answerEvents.fieldKey}
        ORDER BY ${answerEvents.id} DESC)`.as('n'),
    })
    .from(answerEvents)
    .where(sql`${answerEvents.invitationId} = ${invitationId}`)
    .as('ranked');
  const [[found], guestRows, answerRows] = await db.batch([
    db
      .select({
        invitation: invitations,
        baseEventId: latestAnswerEventId(invitationId),
        hasGuestAnswer: sql<number>`EXISTS (SELECT 1 FROM change_sets
          WHERE invitation_id = ${invitationId} AND kind = 'answers' AND actor = 'guest')`,
      })
      .from(invitations)
      .where(match),
    db
      .select()
      .from(guests)
      .where(and(sql`${guests.invitationId} = ${invitationId}`, isNull(guests.archivedAt)))
      .orderBy(asc(guests.position), asc(guests.id)),
    db
      .select({ guestId: ranked.guestId, fieldKey: ranked.fieldKey, value: ranked.value })
      .from(ranked)
      .where(eq(ranked.n, 1)),
  ]);
  if (!found) return null;
  const active = guestRows.map((g) => ({ id: g.id as GuestId, kind: g.kind }));
  return {
    invitation: found.invitation,
    guests: guestRows,
    answers: answersFromRows(active, answerRows),
    baseEventId: found.baseEventId,
    hasGuestAnswer: Boolean(found.hasGuestAnswer),
  };
}

export type AnswerOutcome = 'applied' | 'duplicate' | 'stale';

/** Whether a save with this change set id went in, so a form sent again is the same save. */
export async function changeSetSaved(db: Db, changeSetId: string): Promise<boolean> {
  const [saved] = await db.select({ id: changeSets.id }).from(changeSets).where(eq(changeSets.id, changeSetId));
  return saved !== undefined;
}

/**
 * Appends changed answers and their change set in one batch, only while the form's base event is
 * still the invitation's latest answer event (see guardedChangeSet). A form sent twice comes back
 * as 'duplicate' and one drawn before another save as 'stale'; neither writes anything.
 */
export async function applyAnswerChange(
  db: Db,
  input: {
    changeSetId: string;
    invitationId: string;
    by: Actor;
    baseEventId: number;
    changes: readonly [AnswerChange, ...AnswerChange[]];
    now: Date;
  },
): Promise<AnswerOutcome> {
  const { changeSetId, invitationId, by, baseEventId, changes, now } = input;
  try {
    await db.batch([
      guardedChangeSet(
        db,
        { id: changeSetId, invitationId, kind: 'answers', ...by, now },
        { latestEventId: latestAnswerEventId(invitationId), baseEventId },
      ),
      ...changes.map((c) =>
        db.insert(answerEvents).values({
          changeSetId,
          invitationId,
          guestId: c.guestId,
          fieldKey: c.fieldKey,
          value: c.value === null ? null : JSON.stringify(c.value),
        }),
      ),
    ]);
    return 'applied';
  } catch (error) {
    if (await changeSetSaved(db, changeSetId)) return 'duplicate';
    const latest = await db.get<{ id: number }>(sql`SELECT ${latestAnswerEventId(invitationId)} AS id`);
    if (latest?.id !== baseEventId) return 'stale';
    throw error;
  }
}

/** The invitation's answer events, newest first, with who saved them and when. Values are stored JSON. */
export function loadAnswerHistory(db: Db, invitationId: string) {
  return db
    .select({
      id: answerEvents.id,
      guestId: answerEvents.guestId,
      fieldKey: answerEvents.fieldKey,
      value: answerEvents.value,
      at: changeSets.createdAt,
      actor: changeSets.actor,
      actorEmail: changeSets.actorEmail,
    })
    .from(answerEvents)
    .innerJoin(changeSets, eq(changeSets.id, answerEvents.changeSetId))
    .where(eq(answerEvents.invitationId, invitationId))
    .orderBy(desc(answerEvents.id));
}

export type AnswerHistoryEntry = Awaited<ReturnType<typeof loadAnswerHistory>>[number];
