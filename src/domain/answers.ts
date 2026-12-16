import { type FieldKey, findField, parseValue, type Value } from './fields';

export type GuestId = string & { readonly __brand: 'GuestId' };
export type GuestKind = 'adult' | 'child';
/** An active (not archived) guest of one invitation. */
export type Guest = { id: GuestId; kind: GuestKind };
/** A guest with the name the screens show, without the honorific. */
export type NamedGuest = Guest & { nameJa: string };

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

/** Submitted values per key: null clears the answer, an absent key leaves it as it is. */
export type Submission = {
  invitation: Map<FieldKey, Value | null>;
  guests: Map<GuestId, Map<FieldKey, Value | null>>;
};

export type AnswerChange = { guestId: GuestId | null; fieldKey: FieldKey; value: Value | null };

export function changedAnswers(current: Answers, submitted: Submission): AnswerChange[] {
  const changes: AnswerChange[] = [];
  const compare = (
    guestId: GuestId | null,
    before: ReadonlyMap<FieldKey, Value> | undefined,
    after: ReadonlyMap<FieldKey, Value | null>,
  ) => {
    for (const [fieldKey, value] of after) {
      if (!sameValue(before?.get(fieldKey) ?? null, value)) changes.push({ guestId, fieldKey, value });
    }
  };
  compare(null, current.invitation, submitted.invitation);
  for (const [guestId, values] of submitted.guests) compare(guestId, current.guests.get(guestId), values);
  return changes;
}

function sameValue(a: Value | null, b: Value | null): boolean {
  if (a === null || b === null || typeof a === 'string' || typeof b === 'string') return a === b;
  return a.postalCode === b.postalCode && a.address === b.address;
}
