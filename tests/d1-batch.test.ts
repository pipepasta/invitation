import { changeSets, invitations, rosterEvents } from '@schema';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db, sql } from 'void/db';
import { createTestEnv, type TestEnv } from 'void/testing';

// applyRosterChange relies on both facts: a roster event whose change set is missing fails its
// foreign key, and that failure undoes every earlier statement of the same batch.
let t: TestEnv;
beforeAll(async () => {
  t = await createTestEnv();
});
beforeEach(() => t.reset());
afterAll(() => t.dispose());

const now = new Date('2026-12-16T00:00:00Z');
const invitation = {
  id: 'inv-1',
  token: 'token-1',
  addresseeJa: '試験 太郎 様',
  addresseeEn: 'Taro Shiken',
  createdAt: now,
  updatedAt: now,
};
const orphanEvent = { changeSetId: 'missing', entity: 'invitation', entityId: 'inv-1', after: '{}' } as const;

describe('local D1', () => {
  it('enforces foreign keys', async () => {
    await expect(t.run(() => db.batch([db.insert(rosterEvents).values(orphanEvent)]))).rejects.toThrow(/FOREIGN KEY/);
  });

  it('keeps nothing from a batch whose later statement fails', async () => {
    const batch = t.run(() =>
      db.batch([
        db.insert(invitations).values(invitation),
        db.insert(changeSets).values({
          id: 'cs-1',
          invitationId: 'inv-1',
          kind: 'roster',
          actor: 'admin',
          createdAt: now,
        }),
        db.insert(rosterEvents).values(orphanEvent),
      ]),
    );

    await expect(batch).rejects.toThrow(/FOREIGN KEY/);
    const counts = await t.run(() =>
      db.get<{ invitations: number; changeSets: number }>(
        sql`SELECT (SELECT COUNT(*) FROM invitations) AS invitations, (SELECT COUNT(*) FROM change_sets) AS changeSets`,
      ),
    );
    expect(counts).toEqual({ invitations: 0, changeSets: 0 });
  });
});
