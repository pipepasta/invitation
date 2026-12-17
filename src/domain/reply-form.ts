import type { Answers, Guest, GuestId, Submission } from './answers';
import { ADDRESS_MAX_LENGTH, type Field, type FieldKey, invitationFields, type Value } from './fields';
import { normalizePostalCode } from './postal-code';
import { guestFieldsFor, isRequired } from './required';

/** The reply form as posted: text by input name. */
export type ReplyFields = Readonly<Record<string, string>>;

export type FieldError = { guestId: GuestId | null; fieldKey: FieldKey; message: string };

export type ParsedReply = { ok: true; submission: Submission } | { ok: false; errors: FieldError[] };

/** The posted fields that are text; a reply form has no others. */
export function replyFieldsOf(body: Record<string, unknown>): ReplyFields {
  return Object.fromEntries(
    Object.entries(body).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

/** The input name of a field in the reply form: `g.<guest id>.<key>` for a guest's, the key for the invitation's. */
export function inputName(guestId: GuestId | null, key: FieldKey): string {
  return guestId === null ? key : `g.${guestId}.${key}`;
}

/** The two inputs of an address field. */
export function addressInputNames(name: string): { postalCode: string; address: string } {
  return { postalCode: `${name}.postalCode`, address: `${name}.address` };
}

/** 1000001 as 100-0001. */
export function formatPostalCode(digits: string): string {
  return /^\d{7}$/.test(digits) ? `${digits.slice(0, 3)}-${digits.slice(3)}` : digits;
}

/**
 * The reply card filled in with the answers, as a browser would post it back. Answers to fields
 * that do not apply now stay in, so they come back if the guest's attendance changes again.
 */
export function replyFieldsFrom(guests: readonly Guest[], answers: Answers): Record<string, string> {
  const fields: Record<string, string> = {};
  const put = (name: string, value: Value) => {
    if (typeof value === 'string') {
      fields[name] = value;
      return;
    }
    const names = addressInputNames(name);
    fields[names.postalCode] = formatPostalCode(value.postalCode);
    fields[names.address] = value.address;
  };
  for (const guest of guests) {
    for (const [key, value] of answers.guests.get(guest.id) ?? []) put(inputName(guest.id, key), value);
  }
  for (const [key, value] of answers.invitation) put(inputName(null, key), value);
  return fields;
}

type Read = (name: string) => string;
type Outcome = { value: Value | null } | { error: string };

/** One field's value from the form. An empty optional field clears its answer. */
function readField(field: Field, name: string, required: boolean, read: Read): Outcome {
  const { input, label } = field;
  switch (input.kind) {
    case 'attendance': {
      const value = read(name);
      if (value === 'yes' || value === 'no') return { value };
      return required || value !== '' ? { error: 'ご出席・ご欠席のどちらかを選んでください' } : { value: null };
    }
    case 'choice': {
      const value = read(name);
      if (input.options.some((o) => o.value === value)) return { value };
      if (value !== '') return { error: `${label}を選び直してください` };
      return required ? { error: `${label}を選んでください` } : { value: null };
    }
    case 'text': {
      const value = read(name);
      if (value.length > input.maxLength) return { error: `${label}は${input.maxLength}字以内で入れてください` };
      if (value !== '') return { value };
      return required ? { error: `${label}を入れてください` } : { value: null };
    }
    case 'address': {
      const names = addressInputNames(name);
      const postalCode = normalizePostalCode(read(names.postalCode));
      const address = read(names.address);
      if (postalCode === '' && address === '') {
        return required ? { error: '郵便番号とご住所を入れてください' } : { value: null };
      }
      if (!/^\d{7}$/.test(postalCode)) return { error: '郵便番号を7桁の数字で入れてください' };
      if (address === '') return { error: 'ご住所を入れてください' };
      if (address.length > ADDRESS_MAX_LENGTH) return { error: `ご住所は${ADDRESS_MAX_LENGTH}字以内で入れてください` };
      return { value: { postalCode, address } };
    }
  }
}

/**
 * Parses a posted reply card for the invitation's active guests. Each guest's attendance in this
 * same form decides which of their fields apply; fields that do not apply are left out, so their
 * stored answers stay as they are. Required fields without a value come back as errors, unless
 * `allowMissing` is set, as for the admin's proxy answers, which save what is known.
 */
export function parseReply(
  fields: ReplyFields,
  guests: readonly Guest[],
  { allowMissing = false }: { allowMissing?: boolean } = {},
): ParsedReply {
  const read: Read = (name) => (fields[name] ?? '').replace(/\r\n?/g, '\n').trim();
  const submission: Submission = { invitation: new Map(), guests: new Map() };
  const errors: FieldError[] = [];
  const take = (guestId: GuestId | null, field: Field, required: boolean, into: Map<FieldKey, Value | null>) => {
    const outcome = readField(field, inputName(guestId, field.key), required && !allowMissing, read);
    if ('error' in outcome) errors.push({ guestId, fieldKey: field.key, message: outcome.error });
    else into.set(field.key, outcome.value);
  };

  const attending = new Set(guests.filter((g) => read(inputName(g.id, 'attendance')) === 'yes').map((g) => g.id));
  for (const guest of guests) {
    const values = new Map<FieldKey, Value | null>();
    for (const field of guestFieldsFor(guest, attending.has(guest.id))) take(guest.id, field, field.required, values);
    submission.guests.set(guest.id, values);
  }
  for (const field of invitationFields) {
    take(null, field, isRequired(field.required, attending.size > 0), submission.invitation);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, submission };
}
