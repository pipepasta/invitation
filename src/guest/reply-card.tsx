import { raw } from 'void/html';
import type { Stamp } from '../admin/submit';
import type { Answers, Guest, GuestId } from '../domain/answers';
import {
  type Field,
  type GuestField,
  guestFields,
  type InvitationRequired,
  invitationFields,
  type Value,
} from '../domain/fields';
import {
  addressInputNames,
  type FieldError,
  formatPostalCode,
  inputName,
  type ReplyFields,
} from '../domain/reply-form';
import { applicableGuestFields, guestFieldsFor, type MissingAnswer } from '../domain/required';
import { Slip } from './slip';

export type CardGuest = Guest & { nameJa: string };

/**
 * What the reply card shows: the form to fill in, thanks for a reply with the form kept for a
 * change, the answers once changes have closed, or the answers alone in an admin's preview, which
 * must not send a reply as the guest's own.
 */
export type CardState =
  | {
      kind: 'form';
      values: ReplyFields;
      errors: readonly FieldError[];
      /** Required answers the card asks for again, after an earlier reply left them out. */
      missing: readonly MissingAnswer[];
      alert?: string;
    }
  | { kind: 'thanks'; values: ReplyFields }
  | { kind: 'closed' }
  | { kind: 'preview' };

type CardProps = {
  token: string;
  guests: readonly CardGuest[];
  answers: Answers;
  stamp: Stamp;
  replyBy: string;
  sealUrl: string;
  state: CardState;
};

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M4 13l5 6L21 2"/></svg>';
const ATTENDANCE = [
  { value: 'yes', en: 'Joyfully accepts', ja: '喜んで出席します', said: 'ご出席' },
  { value: 'no', en: 'Regretfully declines', ja: '欠席します', said: 'ご欠席' },
] as const;
const REQUIRED_NOTES: Record<InvitationRequired, string> = {
  always: '（必須）',
  anyAttending: '（ご出席の方がいらっしゃる場合は必須）',
  never: '（任意）',
};
const ASK = '追加でお伺いしたい項目があります';

/** The reply card inside #rsvp. Its #reply element is what the client swaps after sending. */
export function ReplyCard(props: CardProps) {
  const { state } = props;
  return (
    <div id="reply">
      {state.kind === 'form' && <ReplyForm {...props} {...state} hidden={false} />}
      {state.kind === 'thanks' && (
        <>
          <Thanks {...props} />
          <ReplyForm {...props} values={state.values} errors={[]} missing={[]} hidden={true} />
        </>
      )}
      {state.kind === 'closed' && (
        <>
          <Heading replyBy="お返事ありがとうございました" />
          <Summary guests={props.guests} answers={props.answers} />
          <p class="fine">変更はお二人へ直接ご連絡ください</p>
        </>
      )}
      {state.kind === 'preview' && (
        <>
          <Heading replyBy={props.replyBy} />
          <Summary guests={props.guests} answers={props.answers} />
          <p class="fine">
            管理画面からのプレビューのため、ここからは返信できません。代理の回答は管理画面の招待のページから入れてください
          </p>
        </>
      )}
    </div>
  );
}

function Heading({ replyBy }: { replyBy: string }) {
  return (
    <>
      <h2>
        <span class="foil">Kindly Reply</span>
      </h2>
      <span class="kick">ご出欠のお返事</span>
      <p>{replyBy}</p>
    </>
  );
}

function Thanks({ guests, answers, sealUrl }: CardProps) {
  const anyAttending = guests.some((g) => answers.guests.get(g.id)?.get('attendance') === 'yes');
  return (
    <div class="thanks" tabindex={-1} data-thanks data-attending={anyAttending ? '' : undefined}>
      <div class="tseal">
        <img src={sealUrl} alt="" draggable="false" />
      </div>
      <h3>
        <span class="foil">Thank you</span>
      </h3>
      <p>{anyAttending ? '当日お会いできるのを楽しみにしています' : 'ご連絡ありがとうございます'}</p>
      <Summary guests={guests} answers={answers} />
      <a class="btn" href="?edit=1#rsvp" data-edit>
        回答を修正する
      </a>
    </div>
  );
}

function shown(field: Field, value: Value): string {
  if (typeof value !== 'string') return `〒${formatPostalCode(value.postalCode)}\n${value.address}`;
  if (field.input.kind === 'attendance') return ATTENDANCE.find((a) => a.value === value)?.said ?? value;
  if (field.input.kind === 'choice') return field.input.options.find((o) => o.value === value)?.label ?? value;
  return value;
}

/** The current answers, guest by guest and then the invitation's, leaving out what does not apply. */
function Summary({ guests, answers }: { guests: readonly CardGuest[]; answers: Answers }) {
  const row = (field: Field, value: Value | undefined) =>
    value !== undefined && (
      <div>
        <dt>{field.label}</dt>
        <dd>{shown(field, value)}</dd>
      </div>
    );
  return (
    <div class="summary">
      {guests.map((guest) => {
        const values = answers.guests.get(guest.id);
        return (
          <>
            <h4>{`${guest.nameJa} 様`}</h4>
            <dl>{applicableGuestFields(guest, answers).map((f) => row(f, values?.get(f.key)))}</dl>
          </>
        );
      })}
      <dl>{invitationFields.map((f) => row(f, answers.invitation.get(f.key)))}</dl>
    </div>
  );
}

type FormProps = CardProps & {
  values: ReplyFields;
  errors: readonly FieldError[];
  missing: readonly MissingAnswer[];
  alert?: string;
  hidden: boolean;
};

function ReplyForm(props: FormProps) {
  const { token, guests, stamp, replyBy, alert, hidden } = props;
  return (
    <form method="post" action={`/i/${token}/rsvp#rsvp`} novalidate hidden={hidden} data-reply-form>
      <input type="hidden" name="change_set_id" value={stamp.changeSetId} />
      <input type="hidden" name="base_event_id" value={String(stamp.baseEventId)} />
      <Heading replyBy={replyBy} />
      {alert && (
        <p class="err" role="alert">
          {alert}
        </p>
      )}
      {props.errors.length > 0 && (
        <p class="err" role="alert">
          お返事を送れませんでした。赤字のところをご確認ください
        </p>
      )}
      {guests.map((guest) => (
        <GuestFields {...props} guest={guest} solo={guests.length === 1} />
      ))}
      {invitationFields.map((field) => (
        <Input {...props} field={field} guestId={null} label={`${field.label}${REQUIRED_NOTES[field.required]}`} />
      ))}
      <div class="reply-paper" aria-hidden="true" hidden data-reply-paper>
        <Slip />
      </div>
      <button class="send" type="submit">
        返信を送る
      </button>
      <p class="fine" role="status" data-reply-status></p>
    </form>
  );
}

/**
 * One guest's part of the card: their name, then their fields. A field that applies to the guest
 * for only one attendance carries data-when, so the client shows it only for that answer; without
 * JS every field shows and the server drops what does not apply.
 */
function GuestFields(props: FormProps & { guest: CardGuest; solo: boolean }) {
  const { guest, solo } = props;
  const ifYes = guestFieldsFor(guest, true);
  const ifNo = guestFieldsFor(guest, false);
  const when = (field: GuestField) => {
    if (!ifNo.includes(field)) return 'yes';
    if (!ifYes.includes(field)) return 'no';
    return undefined;
  };
  const fields = guestFields.filter((f) => ifYes.includes(f) || ifNo.includes(f));
  return (
    <fieldset class="guest" data-guest={`${guest.nameJa} 様`}>
      {!solo && (
        <legend>
          {`${guest.nameJa} 様`}
          {guest.kind === 'child' && <small>（お子さま）</small>}
        </legend>
      )}
      {fields.map((field) => (
        <Input
          {...props}
          field={field}
          guestId={guest.id}
          when={when(field)}
          label={field.required ? field.label : `${field.label}（任意）`}
          whose={solo ? '' : `${guest.nameJa} 様の`}
        />
      ))}
    </fieldset>
  );
}

function Input(
  props: FormProps & { field: Field; guestId: GuestId | null; label: string; when?: string; whose?: string },
) {
  const { field, guestId, values, label, when, whose = '' } = props;
  const name = inputName(guestId, field.key);
  const id = `f-${name}`;
  const error = props.errors.find((e) => e.guestId === guestId && e.fieldKey === field.key)?.message;
  const asked = props.missing.some((m) => m.guestId === guestId && m.fieldKey === field.key);
  const noteId = `${id}-note`;
  const notes = (asked || error) && (
    <p class="notes" id={noteId}>
      {asked && <span class="ask">{ASK}</span>}
      {error && <span class="ferr">{error}</span>}
    </p>
  );
  const describedBy = asked || error ? noteId : undefined;
  const input = field.input;
  switch (input.kind) {
    case 'attendance':
      return (
        <div class="field" data-when={when}>
          {notes}
          <div class="choice" role="radiogroup" aria-label={`${whose}ご出欠`} aria-describedby={describedBy}>
            {ATTENDANCE.map((a) => (
              <label>
                <input type="radio" name={name} value={a.value} checked={values[name] === a.value} data-attendance />
                <span class="box">{raw(CHECK)}</span>
                <span class="tx">
                  <i>{a.en}</i>
                  <span>{a.ja}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      );
    case 'choice':
      return (
        <fieldset class="field opts" data-when={when} aria-describedby={describedBy}>
          <legend>{label}</legend>
          {notes}
          {input.options.map((o) => (
            <label>
              <input type="radio" name={name} value={o.value} checked={values[name] === o.value} />
              {o.label}
            </label>
          ))}
        </fieldset>
      );
    case 'text':
      return (
        <div class={guestId === null ? 'field ln letter' : 'field ln'} data-when={when}>
          <label for={id}>{label}</label>
          {notes}
          {input.multiline ? (
            <textarea
              id={id}
              name={name}
              rows={guestId === null ? 5 : 2}
              maxlength={input.maxLength}
              aria-describedby={describedBy}
              data-letter={guestId === null ? '' : undefined}
            >
              {values[name] ?? ''}
            </textarea>
          ) : (
            <input id={id} name={name} value={values[name] ?? ''} maxlength={input.maxLength} />
          )}
        </div>
      );
    case 'address': {
      const names = addressInputNames(name);
      return (
        <div class="field ln" data-when={when} data-postal-field>
          <label for={id}>{label}</label>
          {notes}
          <div class="zip">
            <span aria-hidden="true">〒</span>
            <input
              id={id}
              name={names.postalCode}
              value={values[names.postalCode] ?? ''}
              inputmode="numeric"
              autocomplete="postal-code"
              maxlength={10}
              aria-label="郵便番号"
              aria-describedby={describedBy}
              data-postal
            />
          </div>
          <div class="zip-picks" hidden data-postal-picks></div>
          <textarea
            name={names.address}
            rows={2}
            autocomplete="street-address"
            aria-label="ご住所"
            placeholder="番地・建物名まで"
            data-postal-address
          >
            {values[names.address] ?? ''}
          </textarea>
        </div>
      );
    }
  }
}
