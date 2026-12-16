import { type CloudContext, defineHandler } from 'void';
import { newId, newToken } from '../../../src/admin/ids';
import { Layout } from '../../../src/admin/layout';
import {
  emptyRow,
  type FormValues,
  parseRosterForm,
  RosterFormView,
  readFormValues,
  withNewRow,
} from '../../../src/admin/roster-form';
import { readStamp, STALE_MESSAGE, saveRoster, ULID } from '../../../src/admin/submit';
import { planRosterChange } from '../../../src/domain/roster';

function page(
  c: CloudContext,
  props: { invitationId: string; values: FormValues; errors?: string[]; alert?: string },
  status: 200 | 400 | 409 = 200,
) {
  return c.html(
    <Layout title="新しい招待" email={c.get('adminEmail')}>
      <h1>新しい招待</h1>
      {props.alert && <p role="alert">{props.alert}</p>}
      <RosterFormView
        values={props.values}
        existingGuestIds={new Set()}
        invitationId={props.invitationId}
        isNew
        submitLabel="作成する"
        errors={props.errors}
      />
    </Layout>,
    status,
  );
}

export const GET = defineHandler((c) =>
  page(c, {
    invitationId: newId(),
    values: {
      stamp: { changeSetId: newId(), baseEventId: 0 },
      addresseeJa: '',
      addresseeEn: '',
      memo: '',
      guests: [emptyRow(1)],
    },
  }),
);

export const POST = defineHandler(async (c) => {
  const body = await c.req.parseBody();
  const stamp = readStamp(body);
  const invitationId =
    typeof body.invitation_id === 'string' && ULID.test(body.invitation_id) ? body.invitation_id : null;
  if (!stamp || !invitationId) return c.text('フォームが壊れています。新しい招待の画面を開き直してください。', 400);
  const values = readFormValues(body, stamp);
  if (body.intent === 'add_row') return page(c, { invitationId, values: withNewRow(values) });

  const parsed = parseRosterForm(values, new Set());
  if (!parsed.ok) return page(c, { invitationId, values, errors: parsed.errors }, 400);
  if (parsed.guests.length === 0)
    return page(c, { invitationId, values, errors: ['ゲストを1人以上入れてください'] }, 400);
  const now = new Date();
  const changes = planRosterChange(
    null,
    { type: 'create', invitationId, token: newToken(), fields: parsed.fields, guests: parsed.guests },
    now,
  );
  const saved = await saveRoster(c, { invitationId, stamp, changes, done: 'created', now });
  if (saved !== 'stale') return saved;
  const fresh = { ...values, stamp: { changeSetId: newId(), baseEventId: 0 } };
  return page(c, { invitationId: newId(), values: fresh, alert: STALE_MESSAGE }, 409);
});
