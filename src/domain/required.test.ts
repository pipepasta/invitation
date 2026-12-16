import { describe, expect, it } from 'vitest';
import type { Answers, Guest, GuestId } from './answers';
import type { FieldKey, Value } from './fields';
import { applicableGuestFields, missingRequired } from './required';

const adult: Guest = { id: 'guest-adult' as GuestId, kind: 'adult' };
const child: Guest = { id: 'guest-child' as GuestId, kind: 'child' };
const address = { postalCode: '1000001', address: '東京都千代田区千代田1-1' };

function answersOf(
  guests: Record<string, Partial<Record<FieldKey, Value>>>,
  invitation: Partial<Record<FieldKey, Value>> = {},
): Answers {
  const toMap = (values: Partial<Record<FieldKey, Value>>) => new Map(Object.entries(values) as [FieldKey, Value][]);
  return {
    invitation: toMap(invitation),
    guests: new Map(Object.entries(guests).map(([id, values]) => [id as GuestId, toMap(values)])),
  };
}

describe('applicableGuestFields', () => {
  const keys = (guest: Guest, answers: Answers) => applicableGuestFields(guest, answers).map((f) => f.key);

  it('asks only for attendance until the guest attends', () => {
    expect(keys(adult, answersOf({}))).toEqual(['attendance']);
    expect(keys(child, answersOf({ [child.id]: { attendance: 'no' } }))).toEqual(['attendance']);
  });

  it('adds allergy for an attending adult', () => {
    expect(keys(adult, answersOf({ [adult.id]: { attendance: 'yes' } }))).toEqual(['attendance', 'allergy']);
  });

  it('adds the child meal for an attending child only', () => {
    expect(keys(child, answersOf({ [child.id]: { attendance: 'yes' } }))).toEqual([
      'attendance',
      'allergy',
      'kidsMeal',
    ]);
  });
});

describe('missingRequired', () => {
  it('needs attendance from everyone but no address while nobody attends', () => {
    expect(missingRequired([adult, child], answersOf({}))).toEqual([
      { guestId: adult.id, fieldKey: 'attendance' },
      { guestId: child.id, fieldKey: 'attendance' },
    ]);
    expect(
      missingRequired(
        [adult, child],
        answersOf({ [adult.id]: { attendance: 'no' }, [child.id]: { attendance: 'no' } }),
      ),
    ).toEqual([]);
  });

  it('requires the address once someone attends', () => {
    const answers = answersOf({ [adult.id]: { attendance: 'yes' } });

    expect(missingRequired([adult], answers)).toEqual([{ guestId: null, fieldKey: 'address' }]);
    expect(missingRequired([adult], { ...answers, invitation: new Map([['address', address]]) })).toEqual([]);
  });

  it('requires the child meal for an attending child, not for a declining child or an adult', () => {
    expect(
      missingRequired(
        [adult, child],
        answersOf({ [adult.id]: { attendance: 'yes' }, [child.id]: { attendance: 'yes' } }, { address }),
      ),
    ).toEqual([{ guestId: child.id, fieldKey: 'kidsMeal' }]);
    expect(
      missingRequired(
        [adult, child],
        answersOf({ [adult.id]: { attendance: 'yes' }, [child.id]: { attendance: 'no' } }, { address }),
      ),
    ).toEqual([]);
  });

  it('ignores answers to fields that no longer apply', () => {
    const answers = answersOf({ [adult.id]: { attendance: 'no', allergy: 'えび', kidsMeal: 'kids' } });

    expect(missingRequired([adult], answers)).toEqual([]);
    expect(applicableGuestFields(adult, answers).map((f) => f.key)).toEqual(['attendance']);
  });

  it('never requires the message', () => {
    expect(missingRequired([adult], answersOf({ [adult.id]: { attendance: 'yes' } }, { address }))).toEqual([]);
  });
});
