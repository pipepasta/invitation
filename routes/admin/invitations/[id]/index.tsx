import { type CloudContext, defineHandler } from 'void';
import { db } from 'void/db';
import { InvitationPage, invitationUrl } from '../../../../src/admin/invitation-page';
import {
  type FormValues,
  parseRosterForm,
  readFormValues,
  valuesFromRoster,
  withNewRow,
} from '../../../../src/admin/roster-form';
import { loadGuestReplies, loadHistory, loadRoster } from '../../../../src/admin/roster-store';
import {
  doneMessage,
  readStamp,
  redirectDone,
  STALE_MESSAGE,
  saveRoster,
  settleOldForm,
} from '../../../../src/admin/submit';
import { planRosterChange } from '../../../../src/domain/roster';

type Loaded = NonNullable<Awaited<ReturnType<typeof loadRoster>>>;

async function page(
  c: CloudContext,
  { roster, baseEventId }: Loaded,
  props: { values?: FormValues; notice?: string; alert?: string; errors?: string[] } = {},
  status: 200 | 400 | 409 = 200,
) {
  const [history, replies] = await Promise.all([
    loadHistory(db, roster.invitation.id),
    loadGuestReplies(db, roster.invitation.id),
  ]);
  return c.html(
    <InvitationPage
      email={c.get('adminEmail')}
      roster={roster}
      url={invitationUrl(c.req.url, roster.invitation.token)}
      values={props.values ?? valuesFromRoster(roster, baseEventId)}
      history={history}
      replies={replies}
      now={new Date()}
      notice={props.notice}
      alert={props.alert}
      errors={props.errors}
    />,
    status,
  );
}

export const GET = defineHandler(async (c) => {
  const loaded = await loadRoster(db, c.req.param('id') ?? '');
  if (!loaded) return c.notFound();
  const done = doneMessage(c.req.query('done'));
  return page(c, loaded, { notice: done && `${done}：${loaded.roster.invitation.addresseeJa}` });
});

export const POST = defineHandler(async (c) => {
  const loaded = await loadRoster(db, c.req.param('id') ?? '');
  if (!loaded) return c.notFound();
  const { invitation, guests } = loaded.roster;
  const body = await c.req.parseBody();
  const stamp = readStamp(body);
  if (!stamp) return c.text('フォームが壊れています。招待の画面を開き直してください。', 400);
  const values = readFormValues(body, stamp);
  if (body.intent === 'add_row') return page(c, loaded, { values: withNewRow(values) });
  // Settled before parsing: rows of an old form may no longer read the same against the roster now.
  const old = await settleOldForm(stamp, loaded.baseEventId);
  if (old === 'duplicate') return redirectDone(c, invitation.id, 'saved');
  if (old === 'stale') return page(c, loaded, { alert: STALE_MESSAGE }, 409);

  const activeIds = new Set(guests.filter((g) => g.archivedAt === null).map((g) => g.id));
  const parsed = parseRosterForm(values, activeIds);
  if (!parsed.ok) return page(c, loaded, { values, errors: parsed.errors }, 400);
  const now = new Date();
  const changes = planRosterChange(loaded.roster, { type: 'edit', fields: parsed.fields, guests: parsed.guests }, now);
  const saved = await saveRoster(c, { invitationId: invitation.id, stamp, changes, done: 'saved', now });
  if (saved !== 'stale') return saved;
  const current = await loadRoster(db, invitation.id);
  return current ? page(c, current, { alert: STALE_MESSAGE }, 409) : c.notFound();
});
