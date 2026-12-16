import { describe, expect, it } from 'vitest';
import { type AnswerRow, answersFromRows, type Guest, type GuestId } from './answers';
import { missingRequired } from './required';
import { invitationStatus } from './status';

const adult: Guest = { id: 'guest-adult' as GuestId, kind: 'adult' };
const child: Guest = { id: 'guest-child' as GuestId, kind: 'child' };
const opened = new Date('2099-01-10T12:00:00+09:00');

function statusOf(openedAt: Date | null, rows: AnswerRow[]) {
  const guests = [adult, child];
  const answers = answersFromRows(guests, rows);
  return invitationStatus({ openedAt, answers, missing: missingRequired(guests, answers) });
}

const row = (guestId: string | null, fieldKey: string, value: unknown): AnswerRow => ({
  guestId,
  fieldKey,
  value: JSON.stringify(value),
});

const allAnswered = [
  row(adult.id, 'attendance', 'yes'),
  row(child.id, 'attendance', 'yes'),
  row(child.id, 'kidsMeal', 'share'),
  row(null, 'address', { postalCode: '1000001', address: '東京都千代田区千代田1-1' }),
];

describe('invitationStatus', () => {
  it('is unopened with no opening and no answers', () => {
    expect(statusOf(null, [])).toBe('unopened');
  });

  it('is openedNoReply once opened without answers', () => {
    expect(statusOf(opened, [])).toBe('openedNoReply');
  });

  it('is partial when answers exist but a required field is empty', () => {
    expect(
      statusOf(
        opened,
        allAnswered.filter((r) => r.fieldKey !== 'kidsMeal'),
      ),
    ).toBe('partial');
  });

  it('is complete when every required field is answered', () => {
    expect(statusOf(opened, allAnswered)).toBe('complete');
  });

  it('is complete without opening when an admin filled in every answer', () => {
    expect(statusOf(null, allAnswered)).toBe('complete');
  });

  it('treats an invitation whose only answers no longer parse as not replied', () => {
    expect(statusOf(opened, [row(adult.id, 'attendance', 'maybe')])).toBe('openedNoReply');
  });
});
