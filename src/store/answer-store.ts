import { answerEvents, changeSets, guests, invitations } from '@schema';
import { and, type db as appDb, asc, eq, isNull, type SQLWrapper, sql } from 'void/db';
import { type Answers, answersFromRows, type GuestId } from '../domain/answers';
import type { GuestRow, InvitationRow } from '../domain/roster';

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
export async function loadByToken(db: Db, token: string): Promise<GuestInvitation | null> {
  const live = and(eq(invitations.token, token), isNull(invitations.archivedAt));
  const invitationId = sql`(SELECT id FROM invitations WHERE token = ${token} AND archived_at IS NULL)`;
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
    // Subqueries name the invitation through its token: Drizzle writes a column of the outer table
    // without its table name, which SQLite would read as a column of the inner one.
    db
      .select({
        invitation: invitations,
        baseEventId: latestAnswerEventId(invitationId),
        hasGuestAnswer: sql<number>`EXISTS (SELECT 1 FROM change_sets
          WHERE invitation_id = ${invitationId} AND kind = 'answers' AND actor = 'guest')`,
      })
      .from(invitations)
      .where(live),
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
