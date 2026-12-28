import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmailTestHarness, type EmailTestHarness } from 'void/email/testing';
import { newId, newToken } from '../src/admin/ids';
import { formFields, NOTIFY_TO, startAdminApp } from './admin-app';

let app: Awaited<ReturnType<typeof startAdminApp>>;
beforeAll(async () => {
  app = await startAdminApp();
});
beforeEach(() => app.t.reset());
afterEach(async () => {
  vi.useRealTimers();
  await app.settle();
});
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

/** What a visitor reads: the title and the body's text, without the markup. */
const shown = (html: string) => ({
  title: attr(html, /<title>([^<]*)<\/title>/),
  text: (attr(html, /<body[^>]*>([\s\S]*)<\/body>/) ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim(),
});

describe('the closed garden', () => {
  it('greets / with a 200 that sends the visitor to their invitation', async () => {
    const response = await guest('/');

    expect(response.status).toBe(200);
    expect(shown(await response.text())).toEqual({
      title: 'The Garden',
      text: 'The Garden a garden kept for invited guests 招待状をお届けした方のための庭です。 お手元に届いたURLからお越しください。',
    });
  });

  it('answers any other path with a 404 that asks the visitor to check their URL', async () => {
    const response = await guest('/nope');

    expect(response.status).toBe(404);
    expect(shown(await response.text())).toEqual({
      title: 'The Garden',
      text: 'Not Found no door opens here お探しのページは見つかりませんでした。 お手元に届いたURLをお確かめください。',
    });
  });
});

describe('the site icon', () => {
  it('is the same on the garden, the 404 page, the invitation and the admin screens', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const icons = async (response: Response) =>
      [...(await response.text()).matchAll(/<link rel="(icon|apple-touch-icon)"[^>]*href="([^"]*)"/g)].map((m) => [
        m[1],
        m[2],
      ]);

    const garden = await icons(await guest('/'));

    expect(garden).toEqual([
      ['icon', expect.stringMatching(/\/favicon\.png/)],
      ['apple-touch-icon', expect.stringMatching(/\/apple-touch-icon\.png/)],
    ]);
    expect(await icons(await guest('/nope'))).toEqual(garden);
    expect(await icons(await guest(`/i/${token}`))).toEqual(garden);
    expect(await icons(await app.request('/admin'))).toEqual(garden);
  });
});

describe('the guest page', () => {
  it.each([
    ['an unknown token', async () => ({ token: newToken() })],
    ['an archived invitation', () => invitation([{ name: '試験 太郎', kind: 'adult' }], { archived: true })],
  ])('answers %s with the 404 page of an unknown path', async (_, make) => {
    const { token } = await make();
    const unknown = await (await guest('/nope')).text();

    const response = await guest(`/i/${token}`);

    expect(response.status).toBe(404);
    expect(await response.text()).toBe(unknown);
  });

  it('ripens a different fruit beside each time of the day', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}`)).text();

    const fruits = [...html.matchAll(/<span class="dm">\s*<img src="([^"]+)"/g)].map((m) => m[1]);
    expect(fruits).toHaveLength(3);
    expect(new Set(fruits).size).toBe(fruits.length);
  });

  it('shows the next step of the day in place of the countdown when a preview asks for that day', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}?preview=1&at=2099-01-01T10:45`)).text();

    expect(html).toContain('id="today"');
    expect(html).not.toContain('data-until');
    const shownSteps = [...html.matchAll(/<div class="step"( hidden(?:="[^"]*")?)? data-step[^>]*>([\s\S]*?)<\/div>/g)];
    expect(shownSteps.filter((step) => !step[1]).map((step) => step[2])).toEqual([expect.stringContaining('挙式')]);
  });

  it('keeps to the real time for a guest who adds the preview time to their own URL', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const html = await (await guest(`/i/${token}?at=2099-01-01T10:45`)).text();

    expect(html).not.toContain('id="today"');
    expect(html).toContain('data-until');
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
    expect(attr(html, /<span class="seal"><img src="([^"]*)"/)).toMatch(/^\/assets\/seal-[0-9a-f]{10}\.webp$/);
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

  it('shows the answers in a preview without anything that could send a reply', async () => {
    const { token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
    ]);
    const db = app.t.env.DB as D1Database;
    // One guest answered: the guest would get the form back to fill in the rest, and the edit link.
    await db.batch([
      db.prepare(
        `INSERT INTO change_sets (id, invitation_id, kind, actor, created_at) SELECT 'cs', id, 'answers', 'guest', 0 FROM invitations`,
      ),
      db
        .prepare(
          `INSERT INTO answer_events (change_set_id, invitation_id, guest_id, field_key, value) SELECT 'cs', id, ?, 'attendance', '"no"' FROM invitations`,
        )
        .bind(guestIds[0]),
    ]);

    const htmls = await Promise.all(
      [`/i/${token}?preview=1`, `/i/${token}?preview=1&edit=1`].map(async (path) => (await guest(path)).text()),
    );

    for (const html of htmls) {
      expect(html).not.toContain('<form');
      expect(html).not.toContain('type="submit"');
      expect([...html.matchAll(/<button[^>]*>/g)].every(([tag]) => tag.includes('type="button"'))).toBe(true);
      expect(html).not.toContain('data-edit');
      expect(html).toContain('<h4>試験 太郎 様</h4><dl><div><dt>ご出欠</dt><dd>ご欠席</dd></div></dl>');
      expect(html).toContain('代理の回答は管理画面の招待のページから入れてください');
    }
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

describe('the portraits of the couple', () => {
  const portraitsIn = (html: string) =>
    [...html.matchAll(/src="(\/i\/[^"]+\/portraits\/[^"]+)"/g)].map((m) => m[1] ?? '');

  // What a browser says when an <img> asks.
  const image = (path: string) => guest(path, { headers: { Accept: 'image/webp,*/*', 'Sec-Fetch-Dest': 'image' } });

  it('come in the order of the content file, for the guest alone to keep', async () => {
    const { token } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const paths = portraitsIn(await (await guest(`/i/${token}`)).text());

    expect(paths).toHaveLength(3);
    for (const [i, path] of paths.entries()) {
      const response = await image(path);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/webp');
      expect(response.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
      expect(Buffer.from(await response.arrayBuffer())).toEqual(readFileSync(`content.example.portrait-${i + 1}.webp`));
    }
  });

  it('open to nobody without a live invitation', async () => {
    const live = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const gone = await invitation([{ name: '試験 花子', kind: 'adult' }], { archived: true });
    const [path = ''] = portraitsIn(await (await guest(`/i/${live.token}`)).text());

    for (const token of [gone.token, newToken()]) {
      const response = await image(path.replace(live.token, token));
      expect(response.status).toBe(404);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
    expect((await image(`/i/${live.token}/portraits/portrait-0000000000.webp`)).status).toBe(404);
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

const STALE = 'ほかの場所で更新されました。内容を確かめてからもう一度送ってください';
const address = { 'address.postalCode': '100-0001', 'address.address': '東京都千代田区千代田1-1' };
const changeSetCount = async () => (await app.query<{ n: number }>('SELECT COUNT(*) AS n FROM change_sets'))[0]?.n;
const answerEvents = () =>
  app.query<{ guest_id: string | null; field_key: string; value: string | null }>(
    'SELECT guest_id, field_key, value FROM answer_events ORDER BY id',
  );

/** The reply card as drawn on the guest page, with its hidden ids. */
async function card(token: string) {
  return formFields(await (await guest(`/i/${token}`)).text());
}
const send = (token: string, fields: Record<string, string>) => app.post(`/i/${token}/rsvp`, fields);

/** Answers some fields through the admin's proxy form, as the admin would on the guest's behalf. */
async function adminAnswers(invitationId: string, fields: Record<string, string>) {
  const action = `/admin/invitations/${invitationId}/answers`;
  const { html } = await app.open(`/admin/invitations/${invitationId}`);
  const response = await app.post(action, { ...formFields(html, action), ...fields });
  if (response.status !== 303) throw new Error(`Proxy answers failed: ${response.status}`);
}

describe('sending the reply card', () => {
  it('saves a reply as one change set by the guest, then appends only what a later reply changes', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const [taro] = guestIds;
    const first = { ...(await card(token)), [`g.${taro}.attendance`]: 'yes', ...address, message: 'おめでとう' };

    const response = await send(token, first);

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/i/${token}#rsvp`);
    expect(await app.query('SELECT kind, actor, actor_email FROM change_sets')).toEqual([
      { kind: 'answers', actor: 'guest', actor_email: null },
    ]);
    const saved = await answerEvents();
    expect(saved).toHaveLength(3);
    expect(saved).toEqual(
      expect.arrayContaining([
        { guest_id: taro, field_key: 'attendance', value: '"yes"' },
        { guest_id: null, field_key: 'address', value: '{"postalCode":"1000001","address":"東京都千代田区千代田1-1"}' },
        { guest_id: null, field_key: 'message', value: '"おめでとう"' },
      ]),
    );

    const second = await send(token, { ...(await card(token)), message: 'またね' });

    expect(second.status).toBe(303);
    expect(await changeSetCount()).toBe(2);
    expect((await answerEvents()).slice(3)).toEqual([{ guest_id: null, field_key: 'message', value: '"またね"' }]);
  });

  it('shows thanks and the answers once the reply is complete', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    await send(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'yes', ...address });

    const html = await (await guest(`/i/${token}`)).text();

    expect(html).toContain('<span class="foil">Thank you</span>');
    expect(html).toContain('<dt>ご出欠</dt><dd>ご出席</dd>');
    expect(html).toContain('当日お会いできるのを楽しみにしています');
  });

  it('asks for a send-off as long as someone attends', async () => {
    const { token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
      { name: '試験 次郎', kind: 'adult' },
    ]);
    const [taro, hanako, jiro] = guestIds;
    await send(token, {
      ...(await card(token)),
      [`g.${taro}.attendance`]: 'yes',
      [`g.${hanako}.attendance`]: 'no',
      [`g.${jiro}.attendance`]: 'yes',
      ...address,
    });

    const html = await (await guest(`/i/${token}`)).text();

    expect(html).toContain('data-attending');
  });

  it('thanks guests who all decline quietly, without a send-off', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    await send(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' });

    const html = await (await guest(`/i/${token}`)).text();

    expect(html).toContain('ご連絡ありがとうございます');
    expect(html).not.toContain('data-attending');
  });

  it('appends nothing for a card sent with nothing changed', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    await send(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' });

    const response = await send(token, await card(token));

    expect(response.status).toBe(303);
    expect(await changeSetCount()).toBe(1);
  });

  it('saves the same card once when it is sent twice at the same time', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const filled = { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'yes', ...address };

    const responses = await Promise.all([send(token, filled), send(token, filled)]);

    expect(responses.map((r) => [r.status, r.headers.get('location')])).toEqual([
      [303, `/i/${token}#rsvp`],
      [303, `/i/${token}#rsvp`],
    ]);
    expect(await changeSetCount()).toBe(1);
    expect(await answerEvents()).toHaveLength(2);
  });

  it('saves only one of two different cards drawn together and sent at the same time', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const one = { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' };
    const other = { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'yes', ...address };

    const responses = await Promise.all([send(token, one), send(token, other)]);

    expect(responses.map((r) => r.status).sort()).toEqual([303, 409]);
    expect(await changeSetCount()).toBe(1);
  });

  it('answers the same card sent again after its save as the first time, even with other values', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const filled = { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' };
    await send(token, filled);

    const again = await send(token, { ...filled, message: '二度目' });

    expect([again.status, again.headers.get('location')]).toEqual([303, `/i/${token}#rsvp`]);
    expect(await changeSetCount()).toBe(1);
  });

  it('refuses a card drawn before another reply was saved, and draws it again with the answers now', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const older = await card(token);
    const newer = await card(token);
    await send(token, { ...newer, [`g.${guestIds[0]}.attendance`]: 'no', message: '先に送信' });

    const response = await send(token, { ...older, [`g.${guestIds[0]}.attendance`]: 'yes', ...address });
    const html = await response.text();

    expect(response.status).toBe(409);
    expect(html).toContain(STALE);
    expect(html).toContain('先に送信');
    expect(html).not.toContain('id="stage"');
    expect(await changeSetCount()).toBe(1);
  });

  it.each([
    ['attendance', (_: string[]) => ({}), 'ご出席・ご欠席のどちらかを選んでください'],
    [
      "an attending child's meal",
      ([, child]: string[]) => ({ [`g.${child}.attendance`]: 'yes', ...address }),
      'お食事を選んでください',
    ],
    [
      'the address when anyone attends',
      ([, child]: string[]) => ({ [`g.${child}.attendance`]: 'yes', [`g.${child}.kidsMeal`]: 'kids' }),
      '郵便番号とご住所を入れてください',
    ],
  ])('asks for %s and keeps what was typed, writing nothing', async (_, fill, message) => {
    const { token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 陽向', kind: 'child' },
    ]);
    const [taro] = guestIds;

    const response = await send(token, {
      ...(await card(token)),
      [`g.${taro}.attendance`]: 'no',
      message: '書きかけ',
      ...fill(guestIds),
    });
    const html = await response.text();

    expect(response.status).toBe(400);
    expect(html).toContain(message);
    expect(html).toContain('>書きかけ</textarea>');
    expect(html).not.toContain('id="stage"');
    expect(await changeSetCount()).toBe(0);
  });

  it('needs no address when everyone declines', async () => {
    const { token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
    ]);
    const [taro, hanako] = guestIds;

    const response = await send(token, {
      ...(await card(token)),
      [`g.${taro}.attendance`]: 'no',
      [`g.${hanako}.attendance`]: 'no',
    });

    expect(response.status).toBe(303);
    expect((await answerEvents()).map((e) => [e.guest_id, e.field_key, e.value])).toEqual([
      [taro, 'attendance', '"no"'],
      [hanako, 'attendance', '"no"'],
    ]);
  });
});

describe('after the deadline', () => {
  // The dev and test deadline is 2098-12-31 in Japan.
  const afterDeadline = new Date('2099-01-15T00:00:00Z');

  it('refuses a change from a guest who replied before, and shows the answers instead of the form', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    await send(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' });
    const drawn = await card(token);
    vi.useFakeTimers({ toFake: ['Date'], now: afterDeadline });

    const response = await send(token, { ...drawn, [`g.${guestIds[0]}.attendance`]: 'yes', ...address });
    const page = await (await guest(`/i/${token}`)).text();

    expect(response.status).toBe(409);
    expect(await response.text()).toContain('変更はお二人へ直接ご連絡ください');
    expect(await changeSetCount()).toBe(1);
    expect(page).not.toContain('<form');
    expect(page).toContain('<dt>ご出欠</dt><dd>ご欠席</dd>');
  });

  it("accepts a guest's first reply even when the admin answered some fields for them", async () => {
    const { id, token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
    ]);
    const [taro, hanako] = guestIds;
    await adminAnswers(id, { [`g.${taro}.attendance`]: 'yes' });
    vi.useFakeTimers({ toFake: ['Date'], now: afterDeadline });
    const html = await (await guest(`/i/${token}`)).text();

    const response = await send(token, { ...formFields(html), [`g.${hanako}.attendance`]: 'no', ...address });

    expect(html).toContain('追加でお伺いしたい項目があります');
    expect(response.status).toBe(303);
    expect(await app.query('SELECT actor FROM change_sets ORDER BY created_at')).toEqual([
      { actor: 'admin' },
      { actor: 'guest' },
    ]);
  });
});

describe('notifying the admins', () => {
  let inbox: EmailTestHarness;
  beforeEach(() => {
    inbox = createEmailTestHarness();
  });
  afterEach(() => inbox.dispose());

  const notifyRecords = () =>
    app.query<{ notified_at: number | null; notify_error: string | null }>(
      'SELECT notified_at, notify_error FROM change_sets ORDER BY created_at',
    );
  const FAILED = '通知の失敗あり';
  const adminList = async () => (await app.request('/admin')).text();
  const sendAndSettle = async (token: string, fields: Record<string, string>) => {
    const response = await send(token, fields);
    await app.settle();
    return response;
  };

  it("mails a guest's first reply to every admin, without the address, allergy or message", async () => {
    const { id, token, guestIds } = await invitation([
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'adult' },
    ]);
    const [taro, hanako] = guestIds;

    const response = await sendAndSettle(token, {
      ...(await card(token)),
      [`g.${taro}.attendance`]: 'yes',
      [`g.${taro}.allergy`]: 'えびアレルギー',
      [`g.${hanako}.attendance`]: 'no',
      ...address,
      message: 'ひみつのメッセージ',
    });

    expect(response.status).toBe(303);
    expect(inbox.messages).toHaveLength(1);
    const [mail] = inbox.messages;
    expect(mail?.to.map((a) => a.email)).toEqual(NOTIFY_TO);
    expect(mail?.from.email).toBe('notify@invite-stg.pipepasta.com');
    expect(mail?.subject).toBe('[STG] 【返信】試験 太郎 様（出席1・欠席1）');
    expect(mail?.text).toContain(`https://invite.example.com/admin/invitations/${id}`);
    for (const secret of ['えびアレルギー', 'ひみつのメッセージ', '1000001', '100-0001', '千代田']) {
      expect(mail?.text).not.toContain(secret);
      expect(mail?.subject).not.toContain(secret);
    }
    const [record] = await notifyRecords();
    expect(record?.notified_at).toEqual(expect.any(Number));
    expect(record?.notify_error).toBeNull();
    expect(await adminList()).not.toContain(FAILED);
    expect(await (await app.request(`/admin/invitations/${id}`)).text()).toContain('<td>送信済み（');
  });

  it('marks a later reply that changes answers as a change, with the counts after it', async () => {
    const { token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    await sendAndSettle(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' });

    await sendAndSettle(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'yes', ...address });

    expect(inbox.messages.map((m) => m.subject)).toEqual([
      '[STG] 【返信】試験 太郎 様（出席0・欠席1）',
      '[STG] 【変更】試験 太郎 様（出席1・欠席0）',
    ]);
  });

  it('mails nothing for a card sent twice, a stale card, an unchanged card, an open or an admin save', async () => {
    const { id, token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const stale = await card(token);
    const filled = { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' };
    await Promise.all([send(token, filled), send(token, filled)]);
    await send(token, { ...stale, [`g.${guestIds[0]}.attendance`]: 'yes', ...address });
    await send(token, await card(token));
    await guest(`/i/${token}/opened`, { method: 'POST' });
    const { form } = await app.open(`/admin/invitations/${id}`);
    const saved = await app.post(`/admin/invitations/${id}`, { ...form, addressee_ja: '試験 次郎 様', intent: 'save' });
    await app.settle();

    expect(saved.status).toBe(303);
    expect(inbox.messages).toHaveLength(1);
  });

  it('records a failed send and marks the invitation in the list and on its page', async () => {
    inbox.dispose();
    const { id, token, guestIds } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);

    const response = await sendAndSettle(token, { ...(await card(token)), [`g.${guestIds[0]}.attendance`]: 'no' });

    expect(response.status).toBe(303);
    const [record] = await notifyRecords();
    expect(record?.notified_at).toBeNull();
    expect(record?.notify_error).toMatch(/^BINDING_MISSING: /);
    expect(await adminList()).toContain(FAILED);
    expect(await (await app.request(`/admin/invitations/${id}`)).text()).toContain('失敗：BINDING_MISSING');
  });

  it('marks a reply whose send recorded nothing for more than 10 minutes', async () => {
    const { id } = await invitation([{ name: '試験 太郎', kind: 'adult' }]);
    const db = app.t.env.DB as D1Database;
    const guestReply = (minutesAgo: number) =>
      db
        .prepare(
          `INSERT INTO change_sets (id, invitation_id, kind, actor, created_at) VALUES (?, ?, 'answers', 'guest', ?)`,
        )
        .bind(newId(), id, Date.now() - minutesAgo * 60_000)
        .run();

    await guestReply(5);
    const recent = await adminList();
    await guestReply(11);
    const late = await adminList();

    expect(recent).not.toContain(FAILED);
    expect(late).toContain(FAILED);
    const page = await (await app.request(`/admin/invitations/${id}`)).text();
    expect(page).toContain('記録なし（送信中）');
    expect(page).toContain('記録なし（送信が途中で止まりました）');
  });
});
