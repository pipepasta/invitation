import type { Answers, Guest, GuestId } from './answers';
import {
  guestFields,
  invitationFields,
  type FieldKey,
  type GuestField,
  type GuestTarget,
  type InvitationRequired,
} from './fields';

export type MissingAnswer = { guestId: GuestId | null; fieldKey: FieldKey };

function isAttending(guest: Guest, answers: Answers): boolean {
  return answers.guests.get(guest.id)?.get('attendance') === 'yes';
}

function targets(target: GuestTarget, guest: Guest, attending: boolean): boolean {
  switch (target) {
    case 'all':
      return true;
    case 'attending':
      return attending;
    case 'attendingChild':
      return attending && guest.kind === 'child';
  }
}

function isRequired(required: InvitationRequired, anyAttending: boolean): boolean {
  switch (required) {
    case 'always':
      return true;
    case 'anyAttending':
      return anyAttending;
    case 'never':
      return false;
  }
}

/** The guest fields that apply to a guest, given the attendance in `answers`. */
export function applicableGuestFields(guest: Guest, answers: Answers): GuestField[] {
  const attending = isAttending(guest, answers);
  return guestFields.filter((f) => targets(f.target, guest, attending));
}

/** Required fields without an answer, guest by guest in roster order, then the invitation's. */
export function missingRequired(guests: readonly Guest[], answers: Answers): MissingAnswer[] {
  const missing: MissingAnswer[] = [];
  for (const guest of guests) {
    const given = answers.guests.get(guest.id);
    for (const field of applicableGuestFields(guest, answers)) {
      if (field.required && !given?.has(field.key)) missing.push({ guestId: guest.id, fieldKey: field.key });
    }
  }
  const anyAttending = guests.some((g) => isAttending(g, answers));
  for (const field of invitationFields) {
    if (isRequired(field.required, anyAttending) && !answers.invitation.has(field.key)) {
      missing.push({ guestId: null, fieldKey: field.key });
    }
  }
  return missing;
}
