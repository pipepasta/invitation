import type { Guest, GuestId } from '../domain/answers';
import { type Field, guestFields, invitationFields } from '../domain/fields';
import { addressInputNames, type FieldError, inputName, type ReplyFields } from '../domain/reply-form';
import { guestFieldsFor } from '../domain/required';
import { fieldLabel } from './answer-view';
import type { Stamp } from './submit';

export type ProxyGuest = Guest & { nameJa: string };

/** The proxy form as drawn: its stamp at the invitation's latest answer event, and the fields as text. */
export type ProxyValues = { stamp: Stamp; values: ReplyFields; errors: readonly FieldError[] };

const ATTENDANCE = [
  { value: 'yes', label: '出席' },
  { value: 'no', label: '欠席' },
] as const;
const UNANSWERED = { value: '', label: '未回答' };

/**
 * The admin's answers on a guest's behalf. It draws the reply card's fields from the same field
 * table under the same input names, so parseReply reads it; every input has its own visible label
 * naming the guest, and a choice can go back to 未回答. There is no deadline and no required field.
 */
export function ProxyForm({
  invitationId,
  guests,
  proxy,
}: {
  invitationId: string;
  guests: readonly ProxyGuest[];
  proxy: ProxyValues;
}) {
  const { stamp, errors } = proxy;
  const whose = (guestId: GuestId | null) => {
    const guest = guests.find((g) => g.id === guestId);
    return guest ? `${guest.nameJa} 様の` : '';
  };
  return (
    <form method="post" action={`/admin/invitations/${invitationId}/answers`} novalidate>
      {errors.length > 0 && (
        <div role="alert">
          <p>代理の回答を保存できませんでした。次の点を直してください。</p>
          <ul>
            {errors.map((e) => (
              <li>{`${whose(e.guestId)}${fieldLabel(e.fieldKey)}：${e.message}`}</li>
            ))}
          </ul>
        </div>
      )}
      <input type="hidden" name="change_set_id" value={stamp.changeSetId} />
      <input type="hidden" name="base_event_id" value={String(stamp.baseEventId)} />
      {guests.map((guest) => {
        const ifYes = guestFieldsFor(guest, true);
        const ifNo = guestFieldsFor(guest, false);
        return (
          <fieldset>
            <legend>{`${guest.nameJa} 様${guest.kind === 'child' ? '（子ども）' : ''}`}</legend>
            {guestFields
              .filter((f) => ifYes.includes(f) || ifNo.includes(f))
              .map((field) => (
                <ProxyInput
                  {...proxy}
                  field={field}
                  guestId={guest.id}
                  label={`${whose(guest.id)}${field.label}`}
                  hint={ifNo.includes(field) ? undefined : '出席を選んだときだけ保存します'}
                />
              ))}
          </fieldset>
        );
      })}
      {invitationFields.map((field) => (
        <ProxyInput {...proxy} field={field} guestId={null} label={field.label} />
      ))}
      <button type="submit">代理の回答を保存する</button>
    </form>
  );
}

function ProxyInput({
  field,
  guestId,
  label,
  hint,
  values,
  errors,
}: ProxyValues & { field: Field; guestId: GuestId | null; label: string; hint?: string }) {
  const name = inputName(guestId, field.key);
  const invalid = errors.some((e) => e.guestId === guestId && e.fieldKey === field.key) ? 'true' : undefined;
  const note = hint && <small>{hint}</small>;
  const input = field.input;
  switch (input.kind) {
    case 'attendance':
    case 'choice': {
      const options = input.kind === 'attendance' ? ATTENDANCE : input.options;
      const chosen = values[name] ?? '';
      return (
        <fieldset aria-invalid={invalid}>
          <legend>{label}</legend>
          {note}
          {[...options, UNANSWERED].map((o) => (
            <label>
              <input type="radio" name={name} value={o.value} checked={chosen === o.value} />
              {o.label}
            </label>
          ))}
        </fieldset>
      );
    }
    case 'text':
      return input.multiline ? (
        <label>
          {label}
          {note}
          <textarea name={name} maxlength={input.maxLength} aria-invalid={invalid}>
            {values[name] ?? ''}
          </textarea>
        </label>
      ) : (
        <label>
          {label}
          {note}
          <input name={name} value={values[name] ?? ''} maxlength={input.maxLength} aria-invalid={invalid} />
        </label>
      );
    case 'address': {
      const names = addressInputNames(name);
      return (
        <fieldset aria-invalid={invalid}>
          <legend>{label}</legend>
          <label>
            {`${label}の郵便番号`}
            <input name={names.postalCode} value={values[names.postalCode] ?? ''} inputmode="numeric" />
          </label>
          <label>
            {`${label}（番地・建物名まで）`}
            <textarea name={names.address}>{values[names.address] ?? ''}</textarea>
          </label>
        </fieldset>
      );
    }
  }
}
