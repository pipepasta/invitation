import { type Field, findField, parseValue, type Value } from '../domain/fields';
import { formatPostalCode } from '../domain/reply-form';
import type { MissingAnswer } from '../domain/required';
import type { InvitationStatus } from '../domain/status';

export const statusLabels: Record<InvitationStatus, string> = {
  unopened: '未開封',
  openedNoReply: '開封済み・未回答',
  partial: '未記入あり',
  complete: '回答済み',
};

/** An answer as a person reads it: the label of a choice, the postal code and address on one line. */
export function formatAnswer(field: Field, value: Value): string {
  if (typeof value !== 'string') return `〒${formatPostalCode(value.postalCode)} ${value.address}`;
  switch (field.input.kind) {
    case 'attendance':
      return value === 'yes' ? '出席' : '欠席';
    case 'choice':
      return field.input.options.find((o) => o.value === value)?.label ?? value;
    default:
      return value;
  }
}

/** A stored answer as history shows it: （消去） when cleared, the raw JSON when it no longer reads. */
export function formatStoredAnswer(fieldKey: string, json: string | null): string {
  if (json === null) return '（消去）';
  const field = findField(fieldKey);
  const value = field && parseValue(field, json);
  return field && value !== undefined ? formatAnswer(field, value) : json;
}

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
