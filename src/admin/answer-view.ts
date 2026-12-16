import { findField } from '../domain/fields';
import type { MissingAnswer } from '../domain/required';
import type { InvitationStatus } from '../domain/status';

export const statusLabels: Record<InvitationStatus, string> = {
  unopened: '未開封',
  openedNoReply: '開封済み・未回答',
  partial: '未記入あり',
  complete: '回答済み',
};

export function fieldLabel(fieldKey: string): string {
  return findField(fieldKey)?.label ?? fieldKey;
}

/** 「試験 花子 様のお食事」 for a guest's field, 「ご住所」 for the invitation's. */
export function describeMissing(
  missing: readonly MissingAnswer[],
  guests: readonly { id: string; nameJa: string }[],
): string[] {
  return missing.map(({ guestId, fieldKey }) => {
    if (guestId === null) return fieldLabel(fieldKey);
    const name = guests.find((g) => g.id === guestId)?.nameJa ?? guestId;
    return `${name} 様の${fieldLabel(fieldKey)}`;
  });
}
