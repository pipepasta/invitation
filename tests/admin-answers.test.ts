import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmailTestHarness, type EmailTestHarness } from 'void/email/testing';
import { newId, newToken } from '../src/admin/ids';
import { ADMIN_EMAIL, decode, formFields, startAdminApp } from './admin-app';

let app: Awaited<ReturnType<typeof startAdminApp>>;
let inbox: EmailTestHarness;
beforeAll(async () => {
  app = await startAdminApp();
});
beforeEach(async () => {
  await app.t.reset();
  inbox = createEmailTestHarness();
});
afterEach(async () => {
  vi.useRealTimers();
  await app.settle();
  inbox.dispose();
});
afterAll(() => app.t.dispose());

const STALE = 'ほかの場所で更新されました。内容を確かめてからもう一度送ってください';
// The dev and test deadline is 2098-12-31 in Japan.
const afterDeadline = new Date('2099-01-15T00:00:00Z');

type GuestSpec = { name: string; kind: 'adult' | 'child'; archived?: boolean };

/** Puts an invitation and its guests straight into D1, as the roster screens would have. */
async function invitation(addresseeJa: string, guests: GuestSpec[], { archived = false, createdAt = Date.now() } = {}) {
  const db = app.t.env.DB as D1Database;
  const id = newId();
  const token = newToken();
  await db
    .prepare(
      `INSERT INTO invitations (id, token, addressee_ja, addressee_en, created_at, updated_at, archived_at)
       VALUES (?, ?, ?, 'Shiken', ?, ?, ?)`,
    )
    .bind(id, token, addresseeJa, createdAt, createdAt, archived ? createdAt : null)
    .run();
  const guestIds: string[] = [];
  for (const [index, guest] of guests.entries()) {
    const guestId = newId();
    guestIds.push(guestId);
    await db
      .prepare(
        `INSERT INTO guests (id, invitation_id, position, name_ja, kind, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(guestId, id, index + 1, guest.name, guest.kind, guest.archived ? createdAt : null, createdAt, createdAt)
      .run();
  }
  return { id, token, guestIds };
}

const changeSets = () =>
  app.query<{ kind: string; actor: string; actor_email: string | null }>(
    'SELECT kind, actor, actor_email FROM change_sets ORDER BY created_at, id',
  );
const answerEvents = () =>
  app.query<{ guest_id: string | null; field_key: string; value: string | null }>(
    'SELECT guest_id, field_key, value FROM answer_events ORDER BY id',
  );

/** The proxy form on the invitation page, as drawn. */
async function proxyForm(id: string) {
  const { html } = await app.open(`/admin/invitations/${id}`);
  return formFields(html, `/admin/invitations/${id}/answers`);
}
const sendProxy = (id: string, fields: Record<string, string>) => app.post(`/admin/invitations/${id}/answers`, fields);

describe('answering on a guest’s behalf', () => {
  it('saves what is known as one admin change set, after the deadline, without mail', async () => {
    const { id, guestIds } = await invitation('試験 太郎 様／花子 様', [
      { name: '試験 太郎', kind: 'adult' },
      { name: '試験 花子', kind: 'child' },
    ]);
    const [taro, hanako] = guestIds;
    const form = await proxyForm(id);
    vi.useFakeTimers({ toFake: ['Date'], now: afterDeadline });

    const response = await sendProxy(id, {
      ...form,
      [`g.${taro}.attendance`]: 'yes',
      [`g.${hanako}.attendance`]: 'yes',
    });
    await app.settle();

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/admin/invitations/${id}?done=answered`);
    expect(await changeSets()).toEqual([{ kind: 'answers', actor: 'admin', actor_email: ADMIN_EMAIL }]);
    expect(await answerEvents()).toEqual([
      { guest_id: taro, field_key: 'attendance', value: '"yes"' },
      { guest_id: hanako, field_key: 'attendance', value: '"yes"' },
    ]);
    expect(inbox.messages).toEqual([]);
    const { html } = await app.open(`/admin/invitations/${id}?done=answered`);
    expect(html).toContain('代理の回答を保存しました：試験 太郎 様／花子 様');
    // The status shows as 未記入あり, however it is decorated.
    expect(html).toMatch(/<span id="answer-status">(?:<[^>]*>)*未記入あり</);
    expect(html).toContain('未記入：試験 花子 様のお食事、ご住所');
    // An agent finds a button by its text, which Playwright matches as a substring by default.
    const buttons = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map(([, text]) => text ?? '');
    expect(buttons).toContain('代理で回答する');
    expect(buttons.filter((a) => buttons.some((b) => a !== b && b.includes(a)))).toEqual([]);
  });

  it('appends only the fields a later save changes, and nothing for a form sent unchanged', async () => {
    const { id, guestIds } = await invitation('試験 花子 様', [{ name: '試験 花子', kind: 'child' }]);
    const [hanako] = guestIds;
    await sendProxy(id, { ...(await proxyForm(id)), [`g.${hanako}.attendance`]: 'yes' });

    const changed = await sendProxy(id, { ...(await proxyForm(id)), [`g.${hanako}.kidsMeal`]: 'kids' });
    const unchanged = await sendProxy(id, await proxyForm(id));

    expect(changed.headers.get('location')).toBe(`/admin/invitations/${id}?done=answered`);
    expect(unchanged.headers.get('location')).toBe(`/admin/invitations/${id}?done=unchanged`);
    expect((await answerEvents()).slice(1)).toEqual([{ guest_id: hanako, field_key: 'kidsMeal', value: '"kids"' }]);
    expect(await changeSets()).toHaveLength(2);
  });

  it('clears an answer set back to 未回答', async () => {
    const { id, guestIds } = await invitation('試験 太郎 様', [{ name: '試験 太郎', kind: 'adult' }]);
    const [taro] = guestIds;
    await sendProxy(id, { ...(await proxyForm(id)), [`g.${taro}.attendance`]: 'no' });

    await sendProxy(id, { ...(await proxyForm(id)), [`g.${taro}.attendance`]: '' });

    expect((await answerEvents()).map((e) => e.value)).toEqual(['"no"', null]);
  });

  it('refuses a value that does not read, naming the guest and field, and writes nothing', async () => {
    const { id } = await invitation('試験 太郎 様', [{ name: '試験 太郎', kind: 'adult' }]);

    const response = await sendProxy(id, { ...(await proxyForm(id)), 'address.postalCode': '100-001' });
    const html = await response.text();

    expect(response.status).toBe(400);
    expect(html).toContain('ご住所：郵便番号を7桁の数字で入れてください');
    expect(formFields(html, `/admin/invitations/${id}/answers`)['address.postalCode']).toBe('100-001');
    expect(await changeSets()).toEqual([]);
  });

  it('applies the same form once when it is sent twice at the same time', async () => {
    const { id, guestIds } = await invitation('試験 太郎 様', [{ name: '試験 太郎', kind: 'adult' }]);
    const filled = { ...(await proxyForm(id)), [`g.${guestIds[0]}.attendance`]: 'no' };

    const responses = await Promise.all([sendProxy(id, filled), sendProxy(id, filled)]);

    expect(responses.map((r) => [r.status, r.headers.get('location')])).toEqual([
      [303, `/admin/invitations/${id}?done=answered`],
      [303, `/admin/invitations/${id}?done=answered`],
    ]);
    expect(await changeSets()).toHaveLength(1);
    expect(await answerEvents()).toHaveLength(1);
  });

  it('refuses a form drawn before the guest replied, and writes nothing from it', async () => {
    const { id, token, guestIds } = await invitation('試験 太郎 様', [{ name: '試験 太郎', kind: 'adult' }]);
    const [taro] = guestIds;
    const drawn = await proxyForm(id);
    const card = formFields(await (await app.request(`/i/${token}`, {}, { signedIn: false })).text());
    await app.post(`/i/${token}/rsvp`, { ...card, [`g.${taro}.attendance`]: 'no' });

    const response = await sendProxy(id, { ...drawn, [`g.${taro}.attendance`]: 'yes' });
    const html = await response.text();

    expect(response.status).toBe(409);
    expect(html).toContain(STALE);
    expect(formFields(html, `/admin/invitations/${id}/answers`)[`g.${taro}.attendance`]).toBe('no');
    expect(await changeSets()).toEqual([{ kind: 'answers', actor: 'guest', actor_email: null }]);
    expect(await answerEvents()).toEqual([{ guest_id: taro, field_key: 'attendance', value: '"no"' }]);
  });
});

/** The body rows of the table named by `caption`, each as its cells' text, empty cells kept. */
function tableRows(html: string, caption: string): string[][] {
  const table = new RegExp(`<caption>${caption}</caption>[\\s\\S]*?</table>`).exec(html)?.[0] ?? '';
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(table)?.[1] ?? '';
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(([, row]) =>
    [...(row ?? '').matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(([, cell]) =>
      decode((cell ?? '').replace(/<[^>]+>/g, '')),
    ),
  );
}

describe('the answer history', () => {
  it('lists every answer event newest first, with who saved it and the value as a person reads it', async () => {
    const { id, token, guestIds } = await invitation('試験 太郎 様', [{ name: '試験 太郎', kind: 'adult' }]);
    const [taro] = guestIds;
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T03:00:00Z') });
    const card = formFields(await (await app.request(`/i/${token}`, {}, { signedIn: false })).text());
    await app.post(`/i/${token}/rsvp`, {
      ...card,
      [`g.${taro}.attendance`]: 'yes',
      'address.postalCode': '100-0001',
      'address.address': '東京都千代田区千代田1-1',
      message: 'おめでとう',
    });
    vi.setSystemTime(new Date('2026-12-21T03:00:00Z'));
    await sendProxy(id, { ...(await proxyForm(id)), [`g.${taro}.allergy`]: 'えび', message: '' });
    // A value written under an older field definition, which no longer reads.
    const db = app.t.env.DB as D1Database;
    await db.batch([
      db
        .prepare(
          `INSERT INTO change_sets (id, invitation_id, kind, actor, actor_email, created_at) VALUES ('old', ?, 'answers', 'admin', ?, ?)`,
        )
        .bind(id, ADMIN_EMAIL, Date.parse('2026-12-22T03:00:00Z')),
      db
        .prepare(
          `INSERT INTO answer_events (change_set_id, invitation_id, guest_id, field_key, value) VALUES ('old', ?, ?, 'attendance', '"maybe"')`,
        )
        .bind(id, taro),
    ]);

    const { html } = await app.open(`/admin/invitations/${id}`);

    expect(tableRows(html, '回答の変更履歴')).toEqual([
      ['2026/12/22 12:00', ADMIN_EMAIL, '試験 太郎', 'ご出欠', '"maybe"'],
      ['2026/12/21 12:00', ADMIN_EMAIL, '試験 太郎', 'アレルギー・苦手な食材', 'えび'],
      ['2026/12/21 12:00', ADMIN_EMAIL, '招待', 'メッセージ', '（消去）'],
      ['2026/12/20 12:00', 'ゲスト本人', '試験 太郎', 'ご出欠', '出席'],
      ['2026/12/20 12:00', 'ゲスト本人', '招待', 'メッセージ', 'おめでとう'],
      ['2026/12/20 12:00', 'ゲスト本人', '招待', 'ご住所', '〒100-0001 東京都千代田区千代田1-1'],
    ]);
  });
});

const jst = (day: number) => Date.UTC(2026, 11, day, 3); // 12:00 in Japan on 2026-12-<day>

/** Appends one change set of answers straight into D1, each value given as its stored JSON. */
async function answerSet(
  invitationId: string,
  by: 'guest' | 'admin',
  at: number,
  rows: [guestId: string | null, fieldKey: string, json: string][],
) {
  const db = app.t.env.DB as D1Database;
  const changeSetId = newId();
  await db.batch([
    db
      .prepare(
        `INSERT INTO change_sets (id, invitation_id, kind, actor, actor_email, created_at, notified_at)
         VALUES (?, ?, 'answers', ?, ?, ?, ?)`,
      )
      .bind(changeSetId, invitationId, by, by === 'admin' ? ADMIN_EMAIL : null, at, by === 'guest' ? at : null),
    ...rows.map(([guestId, fieldKey, json]) =>
      db
        .prepare(
          'INSERT INTO answer_events (change_set_id, invitation_id, guest_id, field_key, value) VALUES (?, ?, ?, ?, ?)',
        )
        .bind(changeSetId, invitationId, guestId, fieldKey, json),
    ),
  ]);
}

const opened = (invitationId: string, at: number) =>
  (app.t.env.DB as D1Database)
    .prepare('UPDATE invitations SET opened_at = ? WHERE id = ?')
    .bind(at, invitationId)
    .run();

const yes = '"yes"';
const no = '"no"';
const tokyo = '{"postalCode":"1000001","address":"東京都千代田区千代田1-1"}';
const sampleAddress = '{"postalCode":"1000001","address":"東京都千代田区千代田"}';

/**
 * A couple who both attend, a family whose child attends and one adult declines (with an archived
 * guest), an invitation without answers, one answered in part (with an attendance that no longer
 * reads), and an archived invitation.
 */
async function seedDataset() {
  const couple = await invitation(
    '試験 一郎 様／一子 様',
    [
      { name: '試験 一郎', kind: 'adult' },
      { name: '試験 一子', kind: 'adult' },
    ],
    { createdAt: jst(1) },
  );
  const [ichiro, ichiko] = couple.guestIds;
  await opened(couple.id, jst(17));
  await answerSet(couple.id, 'guest', jst(18), [
    [ichiro ?? null, 'attendance', yes],
    [ichiro ?? null, 'allergy', '"えび"'],
    [ichiko ?? null, 'attendance', yes],
    [null, 'address', tokyo],
    [null, 'message', '"ひみつのメッセージ"'],
  ]);

  const family = await invitation(
    '試験 二郎 様 ご家族様',
    [
      { name: '試験 二郎', kind: 'adult' },
      { name: '試験 二子', kind: 'adult' },
      { name: '試験 二太', kind: 'child' },
      { name: '試験 二美', kind: 'adult', archived: true },
    ],
    { createdAt: jst(2) },
  );
  const [jiro, jiko, jita, jimi] = family.guestIds;
  await answerSet(family.id, 'admin', jst(19), [
    [jiro ?? null, 'attendance', no],
    // Kept from before he declined; no longer applies.
    [jiro ?? null, 'allergy', '"かに"'],
    [jiko ?? null, 'attendance', yes],
    [jita ?? null, 'attendance', yes],
    [jita ?? null, 'kidsMeal', '"share"'],
    [jimi ?? null, 'attendance', yes],
    [null, 'address', sampleAddress],
  ]);

  await invitation(
    '試験 三郎 様',
    [
      { name: '試験 三郎', kind: 'adult' },
      { name: '試験 三太', kind: 'child' },
    ],
    { createdAt: jst(3) },
  );

  const partial = await invitation(
    '試験 四郎 様',
    [
      { name: '試験 四郎', kind: 'adult' },
      { name: '試験 四太', kind: 'child' },
      { name: '試験 四子', kind: 'adult' },
    ],
    { createdAt: jst(4) },
  );
  const [shiro, shita, shiko] = partial.guestIds;
  await opened(partial.id, jst(19));
  await answerSet(partial.id, 'admin', jst(20), [
    [shiro ?? null, 'attendance', yes],
    [shita ?? null, 'attendance', yes],
    [shiko ?? null, 'attendance', '"maybe"'],
  ]);

  const archived = await invitation('試験 五郎 様', [{ name: '試験 五郎', kind: 'adult' }], {
    createdAt: jst(5),
    archived: true,
  });
  await answerSet(archived.id, 'admin', jst(21), [[archived.guestIds[0] ?? null, 'attendance', yes]]);
}

describe('the invitation list', () => {
  it('counts attendance over active invitations and guests, adults and children apart', async () => {
    await seedDataset();

    const { html } = await app.open('/admin');

    expect(tableRows(html, '出欠の集計')).toEqual([
      ['大人', '4', '1', '2', '7'],
      ['子ども', '2', '0', '1', '3'],
      ['合計', '6', '1', '3', '10'],
    ]);
  });

  it('shows when answers last changed, and names the missing answers of an invitation answered in part', async () => {
    await seedDataset();

    const { html } = await app.open('/admin');

    expect(tableRows(html, '招待一覧')).toEqual([
      ['試験 一郎 様／一子 様', '2', '回答済み', '2026/12/17 12:00', '2026/12/18 12:00', '', ''],
      ['試験 二郎 様 ご家族様', '3', '回答済み', '—', '2026/12/19 12:00', '', ''],
      ['試験 三郎 様', '2', '未開封', '—', '—', '', ''],
      [
        '試験 四郎 様',
        '3',
        '未記入あり',
        '2026/12/19 12:00',
        '2026/12/20 12:00',
        '',
        '試験 四太 様のお食事、試験 四子 様のご出欠、ご住所',
      ],
    ]);
    expect(tableRows(html, '取り消した招待').map((row) => row[0])).toEqual(['試験 五郎 様']);
    expect(html).toContain(`<a href="/admin" aria-current="page">全部（${tableRows(html, '招待一覧').length}）</a>`);
  });

  it.each([
    ['未記入あり', 'partial', ['試験 四郎 様']],
    ['回答済み', 'complete', ['試験 一郎 様／一子 様', '試験 二郎 様 ご家族様']],
    ['未開封', 'unopened', ['試験 三郎 様']],
    ['開封済み・未回答', 'openedNoReply', []],
  ])('narrows the list to %s by a plain link', async (label, status, addressees) => {
    await seedDataset();
    const { html: all } = await app.open('/admin');

    const { html } = await app.open(`/admin?status=${status}`);

    expect(all).toContain(`<a href="/admin?status=${status}">${label}（${addressees.length}）</a>`);
    expect(html).toContain(
      `<a href="/admin?status=${status}" aria-current="page">${label}（${addressees.length}）</a>`,
    );
    expect(tableRows(html, '招待一覧').map((row) => row[0])).toEqual(addressees);
    expect(tableRows(html, '出欠の集計')[2]).toEqual(['合計', '6', '1', '3', '10']);
  });
});

describe('the guest sheet', () => {
  const tokyoLine = '〒100-0001 東京都千代田区千代田1-1';
  const sampleAddressLine = '〒100-0001 東京都千代田区千代田';

  it('lists each active guest of an active invitation with their answers as a person reads them', async () => {
    await seedDataset();

    const { html } = await app.open('/admin/guests');

    expect([...html.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map(([, th]) => th)).toEqual([
      '招待（宛名）',
      '名前',
      '区分',
      'ご出欠',
      'アレルギー・苦手な食材',
      'お食事',
      'ご住所',
    ]);
    expect(tableRows(html, 'ゲスト一覧')).toEqual([
      ['試験 一郎 様／一子 様', '試験 一郎', '大人', '出席', 'えび', '', tokyoLine],
      ['試験 一郎 様／一子 様', '試験 一子', '大人', '出席', '', '', tokyoLine],
      ['試験 二郎 様 ご家族様', '試験 二郎', '大人', '欠席', '', '', sampleAddressLine],
      ['試験 二郎 様 ご家族様', '試験 二子', '大人', '出席', '', '', sampleAddressLine],
      ['試験 二郎 様 ご家族様', '試験 二太', '子ども', '出席', '', '取り分け', sampleAddressLine],
      ['試験 三郎 様', '試験 三郎', '大人', '', '', '', ''],
      ['試験 三郎 様', '試験 三太', '子ども', '', '', '', ''],
      ['試験 四郎 様', '試験 四郎', '大人', '出席', '', '', ''],
      ['試験 四郎 様', '試験 四太', '子ども', '出席', '', '', ''],
      ['試験 四郎 様', '試験 四子', '大人', '', '', '', ''],
    ]);
  });

  it('carries no message, and nothing that could write', async () => {
    await seedDataset();

    const { html } = await app.open('/admin/guests');

    expect(html).not.toContain('ひみつのメッセージ');
    expect(html).not.toContain('メッセージ</th>');
    expect(html).not.toMatch(/<(form|button|input|textarea|select)\b/);
  });
});
