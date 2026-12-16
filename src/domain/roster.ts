import type { guests, invitations } from '@schema';
import type { GuestKind } from './answers';

export type InvitationRow = typeof invitations.$inferSelect;
export type GuestRow = typeof guests.$inferSelect;
export type Roster = { invitation: InvitationRow; guests: GuestRow[] };

/** One row written by a roster save, with the full row before (null when new) and after. */
export type RosterChange =
  | { entity: 'invitation'; entityId: string; before: InvitationRow | null; after: InvitationRow }
  | { entity: 'guest'; entityId: string; before: GuestRow | null; after: GuestRow };

export type InvitationFields = { addresseeJa: string; addresseeEn: string; memo: string | null };
/** A guest row of the form. Its id was issued when the form was drawn, so a new row already has one. */
export type GuestDraft = { id: string; nameJa: string; kind: GuestKind; position: number };
export type RosterTarget = { entity: 'invitation' } | { entity: 'guest'; guestId: string };

/** What one admin form submission asks for. Ids and tokens are issued before the form reaches here. */
export type RosterForm =
  | { type: 'create'; invitationId: string; token: string; fields: InvitationFields; guests: GuestDraft[] }
  | { type: 'edit'; fields: InvitationFields; guests: GuestDraft[] }
  | { type: 'archive' | 'restore'; target: RosterTarget }
  | { type: 'regenerateToken'; token: string };

/**
 * The rows a submission changes, invitation first, then guests in form order. Rows whose values
 * would stay the same are left out, so an empty list means there is nothing to save.
 * `current` is null only for `create`.
 */
export function planRosterChange(current: Roster | null, form: RosterForm, now: Date): RosterChange[] {
  if (form.type === 'create') {
    const invitation: InvitationRow = {
      id: form.invitationId,
      token: form.token,
      ...form.fields,
      openedAt: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    return [
      { entity: 'invitation', entityId: invitation.id, before: null, after: invitation },
      ...form.guests.map((draft) => newGuest(invitation.id, draft, now)),
    ];
  }
  if (!current) throw new Error(`A ${form.type} needs the current roster`);
  const { invitation } = current;
  switch (form.type) {
    case 'edit':
      return [
        ...invitationChange(invitation, form.fields, now),
        ...form.guests.flatMap((draft) => {
          const before = current.guests.find((g) => g.id === draft.id);
          if (!before) return [newGuest(invitation.id, draft, now)];
          const { nameJa, kind, position } = draft;
          return guestChange(before, { nameJa, kind, position }, now);
        }),
      ];
    case 'regenerateToken':
      return invitationChange(invitation, { token: form.token }, now);
    case 'archive':
    case 'restore': {
      const archivedAt = (row: { archivedAt: Date | null }) =>
        form.type === 'archive' ? (row.archivedAt ?? now) : null;
      if (form.target.entity === 'invitation') {
        return invitationChange(invitation, { archivedAt: archivedAt(invitation) }, now);
      }
      const { guestId } = form.target;
      const guest = current.guests.find((g) => g.id === guestId);
      if (!guest) throw new Error(`Guest ${guestId} is not on invitation ${invitation.id}`);
      return guestChange(guest, { archivedAt: archivedAt(guest) }, now);
    }
  }
}

function newGuest(invitationId: string, draft: GuestDraft, now: Date): RosterChange {
  const after: GuestRow = { ...draft, invitationId, archivedAt: null, createdAt: now, updatedAt: now };
  return { entity: 'guest', entityId: draft.id, before: null, after };
}

function invitationChange(before: InvitationRow, patch: Partial<InvitationRow>, now: Date): RosterChange[] {
  const after = patched(before, patch, now);
  return after ? [{ entity: 'invitation', entityId: before.id, before, after }] : [];
}

function guestChange(before: GuestRow, patch: Partial<GuestRow>, now: Date): RosterChange[] {
  const after = patched(before, patch, now);
  return after ? [{ entity: 'guest', entityId: before.id, before, after }] : [];
}

function patched<R extends { updatedAt: Date }>(before: R, patch: Partial<R>, now: Date): R | null {
  const changed = (Object.keys(patch) as (keyof R)[]).some((key) => !sameValue(before[key], patch[key]));
  return changed ? { ...before, ...patch, updatedAt: now } : null;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/** The columns whose values differ between two versions of a row. */
export function changedColumns<R extends object>(before: R, after: R): Partial<R> {
  const keys = Object.keys(after) as (keyof R)[];
  return Object.fromEntries(
    keys.filter((k) => !sameValue(before[k], after[k])).map((k) => [k, after[k]]),
  ) as Partial<R>;
}
