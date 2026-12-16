import { changeSets, guests, invitations } from '@schema';
import { type db as appDb, asc, eq, isNull, sql } from 'void/db';
import { type AnswerRow, type Answers, answersFromRows, type GuestId, type NamedGuest } from '../domain/answers';
import { type MissingAnswer, missingRequired } from '../domain/required';
import type { InvitationRow } from '../domain/roster';
import { type InvitationStatus, invitationStatus } from '../domain/status';
import { notifyFailed, notifyState } from '../notify/state';

type Db = typeof appDb;

/** One invitation as the list pages show it, read against its active guests only. */
export type InvitationSummary = {
  invitation: InvitationRow;
  /** Active guests in reply-card order. */
  guests: NamedGuest[];
  answers: Answers;
  missing: MissingAnswer[];
  status: InvitationStatus;
  /** When answers last changed, by the guest or an admin; null before any. */
  lastAnswerAt: Date | null;
  /** Whether the admins may have missed the mail of one of the guest's replies. */
  notifyFailed: boolean;
};

/**
 * Every invitation, archived ones too, in creation order. Four queries in one batch however many
 * invitations there are (Workers Free allows 50 a request): invitations, active guests, the latest
 * answer per (invitation, guest, field), and every answer change set.
 */
export async function loadSummaries(db: Db, now: Date): Promise<InvitationSummary[]> {
  const [invitationRows, guestRows, answerRows, answerSets] = await db.batch([
    db.select().from(invitations).orderBy(asc(invitations.createdAt), asc(invitations.id)),
    db.select().from(guests).where(isNull(guests.archivedAt)).orderBy(asc(guests.position), asc(guests.id)),
    db.all<AnswerRow & { invitationId: string }>(sql`
      SELECT invitation_id AS invitationId, guest_id AS guestId, field_key AS fieldKey, value FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY invitation_id, guest_id, field_key ORDER BY id DESC) AS n
        FROM answer_events
      ) WHERE n = 1`),
    db
      .select({
        invitationId: changeSets.invitationId,
        actor: changeSets.actor,
        createdAt: changeSets.createdAt,
        notifiedAt: changeSets.notifiedAt,
        notifyError: changeSets.notifyError,
      })
      .from(changeSets)
      .where(eq(changeSets.kind, 'answers')),
  ]);
  return invitationRows.map((invitation) => {
    const own: NamedGuest[] = guestRows
      .filter((g) => g.invitationId === invitation.id)
      .map((g) => ({ id: g.id as GuestId, kind: g.kind, nameJa: g.nameJa }));
    const answers = answersFromRows(
      own,
      answerRows.filter((a) => a.invitationId === invitation.id),
    );
    const missing = missingRequired(own, answers);
    const sets = answerSets.filter((s) => s.invitationId === invitation.id);
    return {
      invitation,
      guests: own,
      answers,
      missing,
      status: invitationStatus({ openedAt: invitation.openedAt, answers, missing }),
      lastAnswerAt: sets.reduce<Date | null>((last, s) => (last && last >= s.createdAt ? last : s.createdAt), null),
      notifyFailed: sets.some((s) => s.actor === 'guest' && notifyFailed(notifyState(s, now))),
    };
  });
}
