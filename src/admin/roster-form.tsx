import { z } from 'zod';
import type { GuestDraft, InvitationFields, Roster } from '../domain/roster';
import { newId } from './ids';
import { type Stamp, ULID } from './submit';

/** The roster form as typed, kept as text so it can be drawn again exactly as it was sent. */
export type FormValues = {
  stamp: Stamp;
  addresseeJa: string;
  addresseeEn: string;
  memo: string;
  guests: { id: string; name: string; kind: string; position: string }[];
};

export function emptyRow(position: number): FormValues['guests'][number] {
  return { id: newId(), name: '', kind: 'adult', position: String(position) };
}

/** The same values with one more empty guest row, placed after the others. */
export function withNewRow(values: FormValues): FormValues {
  const last = Math.max(0, ...values.guests.map((g) => Number(g.position) || 0));
  return { ...values, guests: [...values.guests, emptyRow(last + 1)] };
}

/** The form for the roster as it is now: its active guests, then one empty row for a new guest. */
export function valuesFromRoster({ invitation, guests }: Roster, baseEventId: number): FormValues {
  const active = guests.filter((g) => g.archivedAt === null);
  return withNewRow({
    stamp: { changeSetId: newId(), baseEventId },
    addresseeJa: invitation.addresseeJa,
    addresseeEn: invitation.addresseeEn,
    memo: invitation.memo ?? '',
    guests: active.map((g) => ({ id: g.id, name: g.nameJa, kind: g.kind, position: String(g.position) })),
  });
}

/** Reads the posted fields as text; the stamp must be intact for the form to be drawn again. */
export function readFormValues(body: Record<string, unknown>, stamp: Stamp): FormValues {
  const text = (key: string) => (typeof body[key] === 'string' ? body[key] : '');
  const rows = new Map<number, Record<string, string>>();
  for (const key of Object.keys(body)) {
    const match = /^guests\.(\d+)\.(id|name|kind|position)$/.exec(key);
    if (!match) continue;
    const row = rows.get(Number(match[1])) ?? {};
    row[match[2] as string] = text(key);
    rows.set(Number(match[1]), row);
  }
  return {
    stamp,
    addresseeJa: text('addressee_ja'),
    addresseeEn: text('addressee_en'),
    memo: text('memo'),
    guests: [...rows.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, r]) => ({ id: r.id ?? '', name: r.name ?? '', kind: r.kind ?? '', position: r.position ?? '' })),
  };
}

const text = (max: number) => z.string().trim().max(max, `${max}字までにしてください`);
const fieldsSchema = z.object({
  addresseeJa: text(200).min(1, '宛名（漢字）を入れてください'),
  addresseeEn: text(200).min(1, '宛名（英字）を入れてください'),
  memo: text(1000).transform((memo) => memo || null),
});
const guestSchema = z.object({
  id: z.string().regex(ULID, 'フォームを読み込み直してください'),
  name: text(100),
  kind: z.enum(['adult', 'child'], '区分は大人か子どもを選んでください'),
  position: z.coerce.number<string>().int().min(1, '並び順は1以上の整数にしてください').max(999),
});

/**
 * Parses the form into invitation fields and guest drafts. An empty new row is left out; an existing
 * guest's name cannot be emptied, because taking a guest off is done by archiving.
 */
export function parseRosterForm(
  values: FormValues,
  existingGuestIds: ReadonlySet<string>,
): { ok: true; fields: InvitationFields; guests: GuestDraft[] } | { ok: false; errors: string[] } {
  const parsed = z
    .object({ fields: fieldsSchema, guests: z.array(guestSchema) })
    .safeParse({ fields: values, guests: values.guests });
  if (!parsed.success) return { ok: false, errors: [...new Set(parsed.error.issues.map((i) => i.message))] };
  const errors: string[] = [];
  const guests: GuestDraft[] = [];
  for (const [index, row] of parsed.data.guests.entries()) {
    if (row.name === '') {
      if (existingGuestIds.has(row.id)) {
        errors.push(
          `ゲスト${index + 1}の名前を入れてください。外すときは「ゲスト${index + 1}を取り消す」を使ってください`,
        );
      }
      continue;
    }
    guests.push({ id: row.id, nameJa: row.name, kind: row.kind, position: row.position });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, fields: parsed.data.fields, guests };
}

/**
 * The create and edit form. Each guest row is numbered so every label on the page is unique; an
 * existing guest shows its order and an archive link, a new row keeps its order hidden.
 */
export function RosterFormView({
  values,
  existingGuestIds,
  invitationId,
  isNew,
  submitLabel,
  errors = [],
}: {
  values: FormValues;
  existingGuestIds: ReadonlySet<string>;
  invitationId: string;
  /** A new invitation's id was issued with the form, so it travels with it. */
  isNew: boolean;
  submitLabel: string;
  errors?: string[];
}) {
  return (
    <form method="post">
      {errors.length > 0 && (
        <div role="alert">
          <p>保存できませんでした。次の点を直してください。</p>
          <ul>
            {errors.map((e) => (
              <li>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <input type="hidden" name="change_set_id" value={values.stamp.changeSetId} />
      <input type="hidden" name="base_event_id" value={String(values.stamp.baseEventId)} />
      {isNew && <input type="hidden" name="invitation_id" value={invitationId} />}
      <label>
        宛名（漢字）
        <input name="addressee_ja" value={values.addresseeJa} required aria-describedby="addressee-ja-hint" />
        <small id="addressee-ja-hint">
          封筒に書く宛名です。「様」まで入れてください（例：山田 太郎 様／花子 様、山田様 ご家族様）。
        </small>
      </label>
      <label>
        宛名（英字）
        <input name="addressee_en" value={values.addresseeEn} required aria-describedby="addressee-en-hint" />
        <small id="addressee-en-hint">
          封筒の英字の宛名です。名・姓の順に入れてください（例：Taro &amp; Hanako Yamada）。
        </small>
      </label>
      <label>
        メモ（ゲストには見えません）
        <textarea name="memo">{values.memo}</textarea>
      </label>
      {values.guests.map((guest, index) => {
        const n = index + 1;
        const existing = existingGuestIds.has(guest.id);
        const field = (name: string) => `guests.${index}.${name}`;
        return (
          <fieldset>
            <legend>{existing ? `ゲスト${n}` : `ゲスト${n}（新しく足す人。名前が空なら足しません）`}</legend>
            <input type="hidden" name={field('id')} value={guest.id} />
            <label>
              {`ゲスト${n}の名前`}
              <input
                name={field('name')}
                value={guest.name}
                required={existing}
                aria-describedby={`guests-${index}-name-hint`}
              />
              <small id={`guests-${index}-name-hint`}>敬称なしで入れてください。「様」は画面で付けます。</small>
            </label>
            <label>
              {`ゲスト${n}の区分`}
              <select name={field('kind')}>
                <option value="adult" selected={guest.kind !== 'child'}>
                  大人
                </option>
                <option value="child" selected={guest.kind === 'child'}>
                  子ども
                </option>
              </select>
            </label>
            {existing ? (
              <label>
                {`ゲスト${n}の並び順`}
                <input type="number" name={field('position')} value={guest.position} min="1" required />
              </label>
            ) : (
              <input type="hidden" name={field('position')} value={guest.position} />
            )}
            {existing && (
              <p>
                <a href={`/admin/invitations/${invitationId}/guests/${guest.id}/archive`}>{`ゲスト${n}を取り消す`}</a>
              </p>
            )}
          </fieldset>
        );
      })}
      {!isNew && <p class="form-scope">このボタンで保存するのは「宛名とゲスト」の内容だけです。</p>}
      <button type="submit" name="intent" value="add_row" formnovalidate>
        行を足す
      </button>
      <button type="submit" name="intent" value="save">
        {submitLabel}
      </button>
    </form>
  );
}
