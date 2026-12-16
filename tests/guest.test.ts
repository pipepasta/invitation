import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId, newToken } from '../src/admin/ids';
import { startAdminApp } from './admin-app';

let app: Awaited<ReturnType<typeof startAdminApp>>;
beforeAll(async () => {
  app = await startAdminApp();
});
beforeEach(() => app.t.reset());
afterEach(() => vi.useRealTimers());
afterAll(() => app.t.dispose());

type GuestSpec = { name: string; kind: 'adult' | 'child' };

/** Puts an invitation and its guests straight into D1, as the admin screens would have. */
async function invitation(guests: GuestSpec[], { archived = false } = {}) {
  const db = app.t.env.DB as D1Database;
  const id = newId();
  const token = newToken();
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO invitations (id, token, addressee_ja, addressee_en, memo, opened_at, archived_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
    )
    .bind(id, token, '試験 太郎 様', 'Taro Shiken', archived ? now : null, now, now)
    .run();
  const guestIds: string[] = [];
  for (const [index, guest] of guests.entries()) {
    const guestId = newId();
    guestIds.push(guestId);
    await db
      .prepare(
        `INSERT INTO guests (id, invitation_id, position, name_ja, kind, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`,
      )
      .bind(guestId, id, index + 1, guest.name, guest.kind, now, now)
      .run();
  }
  return { id, token, guestIds };
}

const guest = (path: string, init: RequestInit = {}) => app.request(path, init, { signedIn: false });
const openedAt = async () => (await app.query<{ opened_at: number | null }>('SELECT opened_at FROM invitations'))[0];

describe('recording the open', () => {
  it('sets opened_at on the first tap and keeps it on later ones', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T01:00:00Z') });

    const first = await guest(`/i/${token}/opened`, { method: 'POST' });
    vi.setSystemTime(new Date('2026-12-21T01:00:00Z'));
    const second = await guest(`/i/${token}/opened`, { method: 'POST' });

    expect([first.status, second.status]).toEqual([204, 204]);
    expect(await openedAt()).toEqual({ opened_at: Date.parse('2026-12-20T01:00:00Z') });
  });

  it.each([
    ['an unknown token', async () => ({ token: newToken() })],
    ['an archived invitation', () => invitation([{ name: '試験 太郎', kind: 'adult' }], { archived: true })],
  ])('answers 404 for %s and records nothing', async (_, make) => {
    const { token } = await make();

    const response = await guest(`/i/${token}/opened`, { method: 'POST' });

    expect(response.status).toBe(404);
    expect((await openedAt())?.opened_at ?? null).toBeNull();
  });
});
