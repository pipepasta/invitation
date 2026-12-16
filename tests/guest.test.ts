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
const rowCounts = async () =>
  (
    await app.query<{ sets: number; answers: number }>(
      'SELECT (SELECT COUNT(*) FROM change_sets) AS sets, (SELECT COUNT(*) FROM answer_events) AS answers',
    )
  )[0];
const attr = (html: string, pattern: RegExp) => pattern.exec(html)?.[1];

describe('the guest page', () => {
  it.each([
    ['an unknown token', async () => ({ token: newToken() })],
    ['an archived invitation', () => invitation([{ name: '試験 太郎', kind: 'adult' }], { archived: true })],
  ])('answers %s with the empty page of / and a 404', async (_, make) => {
    const { token } = await make();
    const home = await (await guest('/')).text();

    const response = await guest(`/i/${token}`);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(home);
  });

  it('writes nothing when fetched, as a link preview crawler would', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const responses = [await guest(`/i/${token}`), await guest(`/i/${token}`, { method: 'HEAD' })];

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(await openedAt()).toEqual({ opened_at: null });
    expect(await rowCounts()).toEqual({ sets: 0, answers: 0 });
  });

  it('addresses the envelope and the link preview to the guest, with an absolute image', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}`)).text();

    expect(attr(html, /<meta property="og:title" content="([^"]*)"/)).toBe('試験 太郎 様へ　結婚式のご案内');
    expect(attr(html, /<meta property="og:image" content="([^"]*)"/)).toBe('https://invite.example.com/og.jpg');
    expect(html).toMatch(/<p class="to"><span class="foil">Taro Shiken<\/span><small>試験 太郎 様<\/small><\/p>/);
    expect(attr(html, /<span class="seal"><img src="([^"]*)"/)).toMatch(/^\/assets\/seal-[0-9a-f]{10}\.svg$/);
  });

  it('records and remembers the open, except in a preview from the admin screen', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}`)).text();
    const preview = await (await guest(`/i/${token}?preview=1`)).text();

    expect(attr(html, /data-opened-url="([^"]*)"/)).toBe(`/i/${token}/opened`);
    expect(attr(html, /data-remember="([^"]*)"/)).toBe(`opened:/i/${token}`);
    expect(preview).not.toContain('data-opened-url');
    expect(preview).not.toContain('data-remember');
  });

  it('draws one guest without a name heading', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}`)).text();

    expect(html).not.toContain('<legend>試験 太郎 様');
    expect(html).toContain(`name="g.${guestIds[0]}.attendance" value="yes"`);
    expect(html).not.toContain(`g.${guestIds[0]}.kidsMeal`);
  });

  it('draws each guest under their name, with the meal only for the child, shown once they attend', async () => {
    const { token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
      { name: '試験 陽向', kind: 'child' },
    ]);
    const [, hanako, hinata] = guestIds;

    const html = await (await guest(`/i/${token}`)).text();

    expect([...html.matchAll(/<legend>([^<]*)/g)].map((m) => m[1])).toEqual([
      '試験 太郎 様',
      '試験 花子 様',
      '試験 陽向 様',
      'お食事',
    ]);
    expect(html).toContain('<small>（お子さま）</small>');
    expect(html).not.toContain(`g.${hanako}.kidsMeal`);
    expect(html).toMatch(
      new RegExp(
        `<fieldset class="field opts" data-when="yes"[^>]*>\\s*<legend>お食事</legend>[\\s\\S]*?name="g\\.${hinata}\\.kidsMeal"`,
      ),
    );
    expect(html).toContain('ご住所（ご出席の方がいらっしゃる場合は必須）');
  });
});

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
