import { changeSets } from '@schema';
import { type db as appDb, type BatchItem, type SQL, sql } from 'void/db';

type Db = typeof appDb;

/** Who saved: the guest through their reply card, or an admin signed in with Access. */
export type Actor = { actor: 'guest'; actorEmail: null } | { actor: 'admin'; actorEmail: string };

export type ChangeSetRow = Actor & {
  id: string;
  invitationId: string;
  kind: 'answers' | 'roster';
  now: Date;
};

/**
 * The change set of one save, for the head of its batch. It goes in only while `latestEventId` is
 * still `baseEventId`; otherwise it is left out and the history rows after it fail their foreign key,
 * so the batch writes nothing. A change set id that is already saved is inserted again on purpose:
 * its primary key fails the batch, so a form sent twice never appends to its first save.
 */
export function guardedChangeSet(
  db: Db,
  row: ChangeSetRow,
  guard: { latestEventId: SQL<number>; baseEventId: number },
): BatchItem<'sqlite'> {
  // Values for every change_sets column, in table order (Drizzle's batch cannot bind a raw db.run).
  return db.insert(changeSets).select(sql`SELECT ${row.id}, ${row.invitationId}, ${row.kind}, ${row.actor},
      ${row.actorEmail}, ${row.now.getTime()}, NULL, NULL
    WHERE ${guard.latestEventId} = ${guard.baseEventId}
      OR EXISTS (SELECT 1 FROM change_sets WHERE id = ${row.id})`);
}
