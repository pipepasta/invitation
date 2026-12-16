import { describe, expect, it } from 'vitest';
import { answersFromRows, type AnswerRow, type Guest, type GuestId } from './answers';

const adult: Guest = { id: 'guest-adult' as GuestId, kind: 'adult' };
const child: Guest = { id: 'guest-child' as GuestId, kind: 'child' };

const row = (guestId: string | null, fieldKey: string, value: unknown): AnswerRow => ({
  guestId,
  fieldKey,
  value: JSON.stringify(value),
});

describe('answersFromRows', () => {
  it('keys guest answers by guest and invitation answers by field', () => {
    const answers = answersFromRows(
      [adult, child],
      [
        row(adult.id, 'attendance', 'yes'),
        row(adult.id, 'allergy', 'えび'),
        row(child.id, 'attendance', 'yes'),
        row(child.id, 'kidsMeal', 'kids'),
        row(null, 'address', { postalCode: '1000001', address: '東京都千代田区千代田1-1' }),
        row(null, 'message', 'おめでとう'),
      ],
    );

    expect(answers.guests.get(adult.id)).toEqual(
      new Map([
        ['attendance', 'yes'],
        ['allergy', 'えび'],
      ]),
    );
    expect(answers.guests.get(child.id)).toEqual(
      new Map([
        ['attendance', 'yes'],
        ['kidsMeal', 'kids'],
      ]),
    );
    expect(answers.invitation).toEqual(
      new Map<string, unknown>([
        ['address', { postalCode: '1000001', address: '東京都千代田区千代田1-1' }],
        ['message', 'おめでとう'],
      ]),
    );
  });

  it.each([
    ['broken JSON', { guestId: adult.id, fieldKey: 'attendance', value: '{yes' }],
    ['an attendance outside yes/no', row(adult.id, 'attendance', 'maybe')],
    ['a choice value no longer in the table', row(child.id, 'kidsMeal', 'adultMenu')],
    ['text over its maximum length', row(adult.id, 'allergy', 'あ'.repeat(201))],
    ['an empty text', row(null, 'message', '')],
    ['an address without a 7-digit postal code', row(null, 'address', { postalCode: '100-0001', address: '東京都' })],
    ['a key that left the table', row(adult.id, 'shoeSize', '25')],
    ['a cleared value', { guestId: adult.id, fieldKey: 'attendance', value: null }],
  ])('counts %s as unanswered', (_, stored) => {
    const answers = answersFromRows([adult, child], [stored]);

    expect(answers.invitation.size).toBe(0);
    expect(answers.guests.size).toBe(0);
  });

  it('drops answers of guests that are not active', () => {
    const answers = answersFromRows([adult], [row('guest-archived', 'attendance', 'yes')]);

    expect(answers.guests.size).toBe(0);
  });

  it('drops rows whose scope does not match the field', () => {
    const answers = answersFromRows([adult], [row(null, 'attendance', 'yes'), row(adult.id, 'message', 'hi')]);

    expect(answers.guests.size).toBe(0);
    expect(answers.invitation.size).toBe(0);
  });
});
