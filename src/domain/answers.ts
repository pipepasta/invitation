import { findField, parseValue, type FieldKey, type Value } from './fields';

export type GuestId = string & { readonly __brand: 'GuestId' };
export type GuestKind = 'adult' | 'child';
/** An active (not archived) guest of one invitation. */
export type Guest = { id: GuestId; kind: GuestKind };

export type Answers = {
  invitation: Map<FieldKey, Value>;
  guests: Map<GuestId, Map<FieldKey, Value>>;
};

/** The latest answer_events row per (guest, field) of one invitation. A null value means it was cleared. */
export type AnswerRow = { guestId: string | null; fieldKey: string; value: string | null };

/**
 * Builds the current answers of one invitation. Rows count as unanswered when their value was
 * cleared or no longer parses, their key left the field table, or their guest is not in `guests`.
 */
export function answersFromRows(guests: readonly Guest[], rows: readonly AnswerRow[]): Answers {
  const answers: Answers = { invitation: new Map(), guests: new Map() };
  for (const row of rows) {
    const field = findField(row.fieldKey);
    if (!field || row.value === null) continue;
    const value = parseValue(field, row.value);
    if (value === undefined) continue;
    if (field.scope === 'invitation') {
      if (row.guestId === null) answers.invitation.set(field.key, value);
      continue;
    }
    const guest = guests.find((g) => g.id === row.guestId);
    if (!guest) continue;
    const values = answers.guests.get(guest.id) ?? new Map<FieldKey, Value>();
    values.set(field.key, value);
    answers.guests.set(guest.id, values);
  }
  return answers;
}
