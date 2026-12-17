import { type CloudContext, defineHandler } from 'void';
import { db } from 'void/db';
import { planRosterChange, type RosterForm, type RosterTarget } from '../domain/roster';
import { newId, newToken } from './ids';
import { Layout } from './layout';
import { loadRoster } from './roster-store';
import { type Done, readStamp, STALE_MESSAGE, type Stamp, saveRoster } from './submit';

type ConfirmAction = {
  heading: string;
  effect: string;
  done: Done;
  form: (target: RosterTarget) => RosterForm;
  /** An operation that takes something away (a URL, an invitation, a guest) gets the caution style. */
  caution?: true;
};

/** The operations that ask first, by the last segment of their URL. Each is one form with one button. */
const actions = {
  invitation: {
    regenerate: {
      heading: 'URLを作り直す',
      caution: true,
      effect:
        '今のURLは使えなくなり、新しいURLができます。ゲストには新しいURLを送り直してください。回答と履歴はそのまま残ります。',
      done: 'regenerated',
      form: () => ({ type: 'regenerateToken', token: newToken() }),
    },
    archive: {
      heading: 'この招待を取り消す',
      caution: true,
      effect:
        'この招待のURLは使えなくなり、一覧では取り消し済みに移ります。回答と履歴は消えません。あとで元に戻せます。',
      done: 'archived',
      form: (target) => ({ type: 'archive', target }),
    },
    restore: {
      heading: 'この招待を元に戻す',
      effect: 'この招待を一覧に戻し、今のURLをまた使えるようにします。',
      done: 'restored',
      form: (target) => ({ type: 'restore', target }),
    },
  },
  guest: {
    archive: {
      heading: 'このゲストを取り消す',
      caution: true,
      effect: 'このゲストを返信カードと集計から外します。回答と履歴は消えません。あとで元に戻せます。',
      done: 'guestArchived',
      form: (target) => ({ type: 'archive', target }),
    },
    restore: {
      heading: 'このゲストを元に戻す',
      effect: 'このゲストを返信カードと集計に戻します。',
      done: 'guestRestored',
      form: (target) => ({ type: 'restore', target }),
    },
  },
} satisfies Record<RosterTarget['entity'], Record<string, ConfirmAction>>;

async function resolve(c: CloudContext, entity: RosterTarget['entity']) {
  const table: Record<string, ConfirmAction> = actions[entity];
  const name = c.req.param('action') ?? '';
  const action = Object.hasOwn(table, name) ? table[name] : undefined;
  const loaded = await loadRoster(db, c.req.param('id') ?? '');
  if (!action || !loaded) return null;
  if (entity === 'invitation') return { action, loaded, target: { entity } satisfies RosterTarget };
  const guest = loaded.roster.guests.find((g) => g.id === c.req.param('guestId'));
  return guest ? { action, loaded, guest, target: { entity, guestId: guest.id } satisfies RosterTarget } : null;
}

type Resolved = NonNullable<Awaited<ReturnType<typeof resolve>>>;

function page(c: CloudContext, resolved: Resolved, stamp: Stamp, alert?: string) {
  const { action, loaded } = resolved;
  const { invitation } = loaded.roster;
  return c.html(
    <Layout title={action.heading} email={c.get('adminEmail')}>
      <h1>{action.heading}</h1>
      {alert && <p role="alert">{alert}</p>}
      <p>招待：{invitation.addresseeJa}</p>
      {resolved.guest && <p>ゲスト：{resolved.guest.nameJa}</p>}
      <p>{action.effect}</p>
      <form method="post">
        <input type="hidden" name="change_set_id" value={stamp.changeSetId} />
        <input type="hidden" name="base_event_id" value={String(stamp.baseEventId)} />
        <button type="submit" data-tone={action.caution ? 'caution' : undefined}>
          {action.heading}
        </button>
      </form>
      <p>
        <a href={`/admin/invitations/${invitation.id}`}>やめて招待のページに戻る</a>
      </p>
    </Layout>,
    alert ? 409 : 200,
  );
}

/** GET explains the operation; POST does it and goes back to the invitation page. */
export function confirmRoute(entity: RosterTarget['entity']) {
  return {
    GET: defineHandler(async (c) => {
      const resolved = await resolve(c, entity);
      if (!resolved) return c.notFound();
      return page(c, resolved, { changeSetId: newId(), baseEventId: resolved.loaded.baseEventId });
    }),
    POST: defineHandler(async (c) => {
      const resolved = await resolve(c, entity);
      if (!resolved) return c.notFound();
      const stamp = readStamp(await c.req.parseBody());
      if (!stamp) return c.text('フォームが壊れています。確認の画面を開き直してください。', 400);
      const { action, loaded, target } = resolved;
      const now = new Date();
      const changes = planRosterChange(loaded.roster, action.form(target), now);
      const invitationId = loaded.roster.invitation.id;
      const saved = await saveRoster(c, { invitationId, stamp, changes, done: action.done, now });
      if (saved !== 'stale') return saved;
      const current = await resolve(c, entity);
      if (!current) return c.notFound();
      return page(c, current, { changeSetId: newId(), baseEventId: current.loaded.baseEventId }, STALE_MESSAGE);
    }),
  };
}
