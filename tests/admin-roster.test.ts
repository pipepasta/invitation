import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_EMAIL, formFields, startAdminApp } from './admin-app';

let app: Awaited<ReturnType<typeof startAdminApp>>;
beforeAll(async () => {
  app = await startAdminApp();
});
beforeEach(() => app.t.reset());
afterAll(() => app.t.dispose());

type Event = { entity: string; entity_id: string; before: string | null; after: string };

const events = () => app.query<Event>('SELECT entity, entity_id, before, after FROM roster_events ORDER BY id');
const changeSetCount = async () => (await app.query<{ n: number }>('SELECT COUNT(*) AS n FROM change_sets'))[0]?.n;
const invitationIdOf = (location: string | null) => /^\/admin\/invitations\/([0-9A-Z]{26})\?/.exec(location ?? '')?.[1];

/** Fills the new-invitation form with two guests, as drawn by GET. */
async function newInvitationForm(): Promise<Record<string, string>> {
  const { form } = await app.open('/admin/invitations/new');
  return {
    ...form,
    addressee_ja: '試験 太郎 様／花子 様',
    addressee_en: 'Taro & Hanako Shiken',
    'guests.0.name': '試験 太郎',
    'guests.0.kind': 'adult',
    intent: 'add_row',
  };
}

/** Creates an invitation with two guests, an adult and a child, through the forms and returns its id. */
async function createInvitation(addresseeJa = '試験 太郎 様／花子 様') {
  const added = await app.post('/admin/invitations/new', { ...(await newInvitationForm()), addressee_ja: addresseeJa });
  const form = formFields(await added.text());
  const response = await app.post('/admin/invitations/new', {
    ...form,
    'guests.1.name': '試験 花子',
    'guests.1.kind': 'child',
    intent: 'save',
  });
  const id = invitationIdOf(response.headers.get('location'));
  if (!id) throw new Error(`Create failed: ${response.status} ${await response.text()}`);
  return id;
}

describe('access', () => {
  it.each(['/admin', '/admin/invitations/new', '/admin/guests'])('refuses %s without an Access token', async (path) => {
    expect((await app.request(path, {}, { signedIn: false })).status).toBe(403);
  });

  it('refuses a form posted from another origin', async () => {
    const response = await app.post('/admin/invitations/new', await newInvitationForm(), {
      origin: 'https://attacker.example.net',
    });

    expect(response.status).toBe(403);
    expect(await changeSetCount()).toBe(0);
  });
});

describe('creating an invitation', () => {
  it('adds an empty row without saving, keeping what was typed and the hidden ids', async () => {
    const sent = await newInvitationForm();
    const response = await app.post('/admin/invitations/new', sent);
    const form = formFields(await response.text());

    expect(response.status).toBe(200);
    expect(form).toMatchObject({
      change_set_id: sent.change_set_id,
      base_event_id: '0',
      invitation_id: sent.invitation_id,
      addressee_ja: '試験 太郎 様／花子 様',
      'guests.0.name': '試験 太郎',
      'guests.1.name': '',
    });
    expect(await changeSetCount()).toBe(0);
  });

  it('writes one change set by the signed-in admin and an event without a before per row', async () => {
    const id = await createInvitation();

    const sets = await app.query('SELECT invitation_id, kind, actor, actor_email FROM change_sets');
    expect(sets).toEqual([{ invitation_id: id, kind: 'roster', actor: 'admin', actor_email: ADMIN_EMAIL }]);
    const written = await events();
    expect(written.map((e) => [e.entity, e.before])).toEqual([
      ['invitation', null],
      ['guest', null],
      ['guest', null],
    ]);
    expect(written.map((e) => JSON.parse(e.after).nameJa ?? JSON.parse(e.after).addresseeJa)).toEqual([
      '試験 太郎 様／花子 様',
      '試験 太郎',
      '試験 花子',
    ]);
    const guests = await app.query('SELECT name_ja, kind, position FROM guests ORDER BY position');
    expect(guests).toEqual([
      { name_ja: '試験 太郎', kind: 'adult', position: 1 },
      { name_ja: '試験 花子', kind: 'child', position: 2 },
    ]);
  });

  it('says what it saved on the invitation page it redirects to', async () => {
    const id = await createInvitation();
    const { html } = await app.open(`/admin/invitations/${id}?done=created`);

    expect(html).toContain('作成しました：試験 太郎 様／花子 様');
  });

  it('applies the same create form once when it is sent twice at the same time', async () => {
    const added = await app.post('/admin/invitations/new', await newInvitationForm());
    const form = { ...formFields(await added.text()), intent: 'save' };

    const responses = await Promise.all([
      app.post('/admin/invitations/new', form),
      app.post('/admin/invitations/new', form),
    ]);

    expect(responses.map((r) => r.status)).toEqual([303, 303]);
    expect(responses[0]?.headers.get('location')).toBe(responses[1]?.headers.get('location'));
    expect(await changeSetCount()).toBe(1);
    expect(await app.query('SELECT id FROM invitations')).toHaveLength(1);
  });

  it('asks for the addressees and a guest', async () => {
    const { form } = await app.open('/admin/invitations/new');
    const response = await app.post('/admin/invitations/new', { ...form, intent: 'save' });
    const html = await response.text();

    expect(response.status).toBe(400);
    expect(html).toContain('宛名（漢字）を入れてください');
    expect(await changeSetCount()).toBe(0);
  });
});

describe('editing an invitation', () => {
  it('writes one event with the row before and after when one field changes', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);

    const response = await app.post(`/admin/invitations/${id}`, {
      ...form,
      addressee_en: 'Mr. & Mrs. Shiken',
      intent: 'save',
    });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(`/admin/invitations/${id}?done=saved`);
    const [event, ...rest] = (await events()).slice(3);
    expect(rest).toEqual([]);
    expect(event?.entity).toBe('invitation');
    expect(JSON.parse(event?.before ?? 'null').addresseeEn).toBe('Taro & Hanako Shiken');
    expect(JSON.parse(event?.after ?? 'null').addresseeEn).toBe('Mr. & Mrs. Shiken');
    const { html } = await app.open(`/admin/invitations/${id}`);
    expect(html).toContain('宛名（英字）：Taro &amp; Hanako Shiken → Mr. &amp; Mrs. Shiken');
    expect(html).toContain(ADMIN_EMAIL);
  });

  it('writes nothing when nothing changed', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);

    const response = await app.post(`/admin/invitations/${id}`, { ...form, intent: 'save' });

    expect(response.headers.get('location')).toBe(`/admin/invitations/${id}?done=unchanged`);
    expect(await changeSetCount()).toBe(1);
  });

  it('adds a guest from the empty row and changes another in one save', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);

    await app.post(`/admin/invitations/${id}`, {
      ...form,
      'guests.1.kind': 'adult',
      'guests.2.name': '試験 次郎',
      'guests.2.kind': 'child',
      intent: 'save',
    });

    expect(await changeSetCount()).toBe(2);
    expect((await events()).slice(3).map((e) => [e.entity, e.before === null])).toEqual([
      ['guest', false],
      ['guest', true],
    ]);
    const guests = await app.query('SELECT name_ja, kind, position FROM guests ORDER BY position');
    expect(guests).toEqual([
      { name_ja: '試験 太郎', kind: 'adult', position: 1 },
      { name_ja: '試験 花子', kind: 'adult', position: 2 },
      { name_ja: '試験 次郎', kind: 'child', position: 3 },
    ]);
  });

  it('applies the same edit form once when it is sent twice at the same time', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);
    const edited = { ...form, memo: '電話で確認', intent: 'save' };

    const responses = await Promise.all([
      app.post(`/admin/invitations/${id}`, edited),
      app.post(`/admin/invitations/${id}`, edited),
    ]);

    expect(responses.map((r) => [r.status, r.headers.get('location')])).toEqual([
      [303, `/admin/invitations/${id}?done=saved`],
      [303, `/admin/invitations/${id}?done=saved`],
    ]);
    expect(await changeSetCount()).toBe(2);
    expect(await events()).toHaveLength(4);
  });

  it('treats the same form sent again after its save as a repeat, even with other values', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);
    await app.post(`/admin/invitations/${id}`, { ...form, 'guests.2.name': '試験 次郎', intent: 'save' });

    const response = await app.post(`/admin/invitations/${id}`, { ...form, memo: '二度目', intent: 'save' });

    expect(response.headers.get('location')).toBe(`/admin/invitations/${id}?done=saved`);
    expect(await changeSetCount()).toBe(2);
    expect(await app.query('SELECT memo FROM invitations')).toEqual([{ memo: null }]);
  });

  it('refuses a form drawn before someone else saved, and writes nothing from it', async () => {
    const id = await createInvitation();
    const { form: older } = await app.open(`/admin/invitations/${id}`);
    const { form: newer } = await app.open(`/admin/invitations/${id}`);
    await app.post(`/admin/invitations/${id}`, { ...newer, memo: '先に保存', intent: 'save' });

    const response = await app.post(`/admin/invitations/${id}`, { ...older, memo: 'あとから保存', intent: 'save' });
    const html = await response.text();

    expect(response.status).toBe(409);
    expect(html).toContain('ほかの場所で更新されました。内容を確かめてからもう一度送ってください');
    expect(html).toContain('先に保存');
    expect(await changeSetCount()).toBe(2);
    expect(await app.query('SELECT memo FROM invitations')).toEqual([{ memo: '先に保存' }]);
  });

  it('will not empty an existing guest name', async () => {
    const id = await createInvitation();
    const { form } = await app.open(`/admin/invitations/${id}`);

    const response = await app.post(`/admin/invitations/${id}`, { ...form, 'guests.0.name': '', intent: 'save' });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('ゲスト1の名前を入れてください');
    expect(await changeSetCount()).toBe(1);
  });
});

describe('confirm pages', () => {
  /** Opens a confirm page and presses its one button. */
  async function confirm(path: string) {
    const { form } = await app.open(path);
    return app.post(path, form);
  }
  const invitationRow = async () =>
    (await app.query<{ token: string; archived_at: number | null }>('SELECT token, archived_at FROM invitations'))[0];

  it('archives and then restores an invitation, with an event for each', async () => {
    const id = await createInvitation();

    const archived = await confirm(`/admin/invitations/${id}/archive`);
    expect(archived.headers.get('location')).toBe(`/admin/invitations/${id}?done=archived`);
    expect((await invitationRow())?.archived_at).not.toBeNull();
    const { html } = await app.open(`/admin/invitations/${id}?done=archived`);
    expect(html).toContain('招待を取り消しました：試験 太郎 様／花子 様');

    const restored = await confirm(`/admin/invitations/${id}/restore`);
    expect(restored.headers.get('location')).toBe(`/admin/invitations/${id}?done=restored`);
    expect((await invitationRow())?.archived_at).toBeNull();
    const [archive, restore, ...rest] = (await events()).slice(3);
    expect(rest).toEqual([]);
    expect(JSON.parse(archive?.after ?? '{}').archivedAt).not.toBeNull();
    expect(JSON.parse(restore?.after ?? '{}').archivedAt).toBeNull();
  });

  it('archives and restores a guest', async () => {
    const id = await createInvitation();
    const [, hanako] = await app.query<{ id: string }>('SELECT id FROM guests ORDER BY position');

    await confirm(`/admin/invitations/${id}/guests/${hanako?.id}/archive`);
    const { html } = await app.open(`/admin/invitations/${id}`);
    expect(html).toContain('試験 花子を元に戻す');
    await confirm(`/admin/invitations/${id}/guests/${hanako?.id}/restore`);

    expect(await app.query('SELECT name_ja, archived_at FROM guests ORDER BY position')).toEqual([
      { name_ja: '試験 太郎', archived_at: null },
      { name_ja: '試験 花子', archived_at: null },
    ]);
    expect((await events()).slice(3).map((e) => e.entity)).toEqual(['guest', 'guest']);
  });

  it('gives the invitation a new URL and records it', async () => {
    const id = await createInvitation();
    const before = (await invitationRow())?.token;

    await confirm(`/admin/invitations/${id}/regenerate`);

    const after = (await invitationRow())?.token;
    expect(after).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(after).not.toBe(before);
    const { html } = await app.open(`/admin/invitations/${id}`);
    expect(html).toContain(`value="https://invite.example.com/i/${after}"`);
    expect(html).toContain('URLを作り直し');
  });

  it('links to the guest screen as a preview while the invitation is live', async () => {
    const id = await createInvitation();
    const token = (await invitationRow())?.token;

    expect((await app.open(`/admin/invitations/${id}`)).html).toContain(
      `<a href="/i/${token}?preview=1" target="_blank" rel="noopener">ゲストの画面を開く</a>`,
    );
    await confirm(`/admin/invitations/${id}/archive`);
    expect((await app.open(`/admin/invitations/${id}`)).html).not.toContain('ゲストの画面を開く');
  });

  it('makes one new URL when the same confirm form is sent twice at the same time', async () => {
    const id = await createInvitation();
    const path = `/admin/invitations/${id}/regenerate`;
    const { form } = await app.open(path);

    const responses = await Promise.all([app.post(path, form), app.post(path, form)]);

    expect(responses.map((r) => r.headers.get('location'))).toEqual([
      `/admin/invitations/${id}?done=regenerated`,
      `/admin/invitations/${id}?done=regenerated`,
    ]);
    expect(await changeSetCount()).toBe(2);
  });

  it('refuses a confirm form drawn before someone else saved', async () => {
    const id = await createInvitation();
    const path = `/admin/invitations/${id}/archive`;
    const { form } = await app.open(path);
    const { form: edit } = await app.open(`/admin/invitations/${id}`);
    await app.post(`/admin/invitations/${id}`, { ...edit, memo: '先に保存', intent: 'save' });

    const response = await app.post(path, form);

    expect(response.status).toBe(409);
    expect(await response.text()).toContain('ほかの場所で更新されました');
    expect((await invitationRow())?.archived_at).toBeNull();
  });

  it('has no page for an unknown operation', async () => {
    const id = await createInvitation();

    expect((await app.request(`/admin/invitations/${id}/delete`)).status).toBe(404);
  });
});

describe('the invitation list', () => {
  it('shows each active invitation with its guests and status, and the archived ones apart', async () => {
    const unopened = await createInvitation('未開封 様');
    const opened = await createInvitation('開封済み 様');
    const partial = await createInvitation('一部回答 様');
    const archived = await createInvitation('取り消し 様');
    const db = app.t.env.DB as D1Database;
    await db
      .prepare('UPDATE invitations SET opened_at = ? WHERE id = ?')
      .bind(Date.UTC(2026, 11, 16, 3), opened)
      .run();
    const [guest] = await app.query<{ id: string }>(`SELECT id FROM guests WHERE invitation_id = '${partial}'`);
    await db.batch([
      db
        .prepare(
          "INSERT INTO change_sets (id, invitation_id, kind, actor, created_at, notified_at) VALUES ('cs', ?, 'answers', 'guest', 0, 0)",
        )
        .bind(partial),
      db
        .prepare(
          "INSERT INTO answer_events (change_set_id, invitation_id, guest_id, field_key, value) VALUES ('cs', ?, ?, 'attendance', '\"no\"')",
        )
        .bind(partial, guest?.id),
    ]);
    const path = `/admin/invitations/${archived}/archive`;
    await app.post(path, (await app.open(path)).form);

    const { html } = await app.open('/admin');
    const cells = (caption: string) =>
      [
        ...(new RegExp(`<caption>${caption}</caption>[\\s\\S]*?</table>`).exec(html)?.[0] ?? '').matchAll(
          /<tr><td>(.*?)<\/tr>/g,
        ),
      ].map(([, row]) =>
        (row ?? '')
          .replace(/<[^>]+>/g, '|')
          .split('|')
          .filter(Boolean),
      );

    expect(cells('招待一覧')).toEqual([
      ['未開封 様', '2', '未開封', '—', '—'],
      ['開封済み 様', '2', '開封済み・未回答', '2026/12/16 12:00:00', '—'],
      ['一部回答 様', '2', '未記入あり', '—', '1970/1/1 9:00:00', '試験 花子 様のご出欠'],
    ]);
    expect(cells('取り消した招待').map((row) => row[0])).toEqual(['取り消し 様']);
    expect(html).toContain(`href="/admin/invitations/${unopened}"`);
  });
});
