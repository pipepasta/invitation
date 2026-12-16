import { changeSets } from '@schema';
import type { CloudContext } from 'void';
import { db, eq } from 'void/db';
import { z } from 'zod';
import type { RosterChange } from '../domain/roster';
import { applyRosterChange } from './roster-store';

export const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** The hidden fields every form that saves carries: its own change set id and the latest event it was drawn at. */
export type Stamp = { changeSetId: string; baseEventId: number };

const stampSchema = z.object({
  change_set_id: z.string().regex(ULID),
  base_event_id: z.coerce.number().int().min(0),
});

export function readStamp(body: Record<string, unknown>): Stamp | null {
  const parsed = stampSchema.safeParse(body);
  return parsed.success ? { changeSetId: parsed.data.change_set_id, baseEventId: parsed.data.base_event_id } : null;
}

/** What a save did, keyed for the URL. The invitation page turns the key into a sentence. */
export const doneMessages = {
  created: '作成しました',
  saved: '保存しました',
  unchanged: '変更はありませんでした',
  regenerated: 'URLを作り直しました',
  archived: '招待を取り消しました',
  restored: '招待を元に戻しました',
  guestArchived: 'ゲストを取り消しました',
  guestRestored: 'ゲストを元に戻しました',
  answered: '代理の回答を保存しました',
} as const;
export type Done = keyof typeof doneMessages;

export function doneMessage(key: string | undefined): string | undefined {
  return key !== undefined && Object.hasOwn(doneMessages, key) ? doneMessages[key as Done] : undefined;
}

export const STALE_MESSAGE = 'ほかの場所で更新されました。内容を確かめてからもう一度送ってください';

async function changeSetSaved(id: string): Promise<boolean> {
  const [saved] = await db.select({ id: changeSets.id }).from(changeSets).where(eq(changeSets.id, id));
  return saved !== undefined;
}

/**
 * Settles a form drawn before the invitation's latest event (roster or answer, as the form saves)
 * without reading the rest of it: a repeat of a save that went in, or stale. Null when the form is current.
 */
export async function settleOldForm(stamp: Stamp, currentBaseEventId: number): Promise<'duplicate' | 'stale' | null> {
  if (stamp.baseEventId === currentBaseEventId) return null;
  return (await changeSetSaved(stamp.changeSetId)) ? 'duplicate' : 'stale';
}

export function redirectDone(c: CloudContext, invitationId: string, done: Done): Response {
  return c.redirect(`/admin/invitations/${invitationId}?done=${done}`, 303);
}

/**
 * Saves the planned changes and answers with a 303 to the invitation page, for a new save and for
 * a repeat of one alike. Returns 'stale' when the form was drawn before someone else's save, for
 * the caller to draw the form again.
 */
export async function saveRoster(
  c: CloudContext,
  input: { invitationId: string; stamp: Stamp; changes: RosterChange[]; done: Done; now: Date },
): Promise<Response | 'stale'> {
  const { invitationId, stamp, changes, now } = input;
  let outcome: 'applied' | 'duplicate' | 'stale' | 'unchanged';
  if (changes.length === 0) {
    outcome = (await changeSetSaved(stamp.changeSetId)) ? 'duplicate' : 'unchanged';
  } else {
    outcome = await applyRosterChange(db, {
      ...stamp,
      invitationId,
      actorEmail: c.get('adminEmail'),
      changes: changes as [RosterChange, ...RosterChange[]],
      now,
    });
  }
  if (outcome === 'stale') return 'stale';
  return redirectDone(c, invitationId, outcome === 'unchanged' ? 'unchanged' : input.done);
}
