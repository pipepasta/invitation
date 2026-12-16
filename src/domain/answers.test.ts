import { describe, expect, it } from 'vitest';
import {
  type AnswerRow,
  type Answers,
  answersFromRows,
  changedAnswers,
  type Guest,
  type GuestId,
  type Submission,
} from './answers';
import type { FieldKey, Value } from './fields';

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

describe('changedAnswers', () => {
  const home = { postalCode: '1000001', address: '東京都千代田区千代田1-1' };
  const current: Answers = {
    invitation: new Map<FieldKey, Value>([['address', home]]),
    guests: new Map([
      [
        adult.id,
        new Map<FieldKey, Value>([
          ['attendance', 'yes'],
          ['allergy', 'えび'],
        ]),
      ],
    ]),
  };
  const submission = (
    guestValues: [FieldKey, Value | null][],
    invitationValues: [FieldKey, Value | null][] = [],
  ): Submission => ({
    invitation: new Map(invitationValues),
    guests: new Map([[adult.id, new Map(guestValues)]]),
  });

  it('returns nothing when every submitted value is unchanged', () => {
    expect(
      changedAnswers(
        current,
        submission(
          [
            ['attendance', 'yes'],
            ['allergy', 'えび'],
          ],
          [['address', { ...home }]],
        ),
      ),
    ).toEqual([]);
  });

  it('returns only the keys whose value changed', () => {
    expect(
      changedAnswers(
        current,
        submission([
          ['attendance', 'yes'],
          ['allergy', 'かに'],
        ]),
      ),
    ).toEqual([{ guestId: adult.id, fieldKey: 'allergy', value: 'かに' }]);
  });

  it('returns a clear as a null value', () => {
    expect(changedAnswers(current, submission([['allergy', null]]))).toEqual([
      { guestId: adult.id, fieldKey: 'allergy', value: null },
    ]);
  });

  it('returns new answers and ignores clears of values that were never there', () => {
    expect(
      changedAnswers(
        current,
        submission(
          [],
          [
            ['message', 'おめでとう'],
            ['address', home],
          ],
        ),
      ),
    ).toEqual([{ guestId: null, fieldKey: 'message', value: 'おめでとう' }]);
    expect(changedAnswers(current, submission([], [['message', null]]))).toEqual([]);
  });

  it('compares addresses by content', () => {
    const moved = { ...home, postalCode: '1000002' };
    expect(changedAnswers(current, submission([], [['address', moved]]))).toEqual([
      { guestId: null, fieldKey: 'address', value: moved },
    ]);
  });

  it('keeps answers the submission leaves out, such as the allergy of a guest who now declines', () => {
    expect(changedAnswers(current, submission([['attendance', 'no']]))).toEqual([
      { guestId: adult.id, fieldKey: 'attendance', value: 'no' },
    ]);
  });
});
