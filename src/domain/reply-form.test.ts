import { describe, expect, it } from 'vitest';
import { type Answers, changedAnswers, type Guest, type GuestId } from './answers';
import { findField, parseValue } from './fields';
import { parseReply, replyFieldsFrom } from './reply-form';

const adult: Guest = { id: 'adult' as GuestId, kind: 'adult' };
const partner: Guest = { id: 'partner' as GuestId, kind: 'adult' };
const child: Guest = { id: 'child' as GuestId, kind: 'child' };
const address = { 'address.postalCode': '100-0001', 'address.address': '東京都千代田区千代田1-1' };

function ok(fields: Record<string, string>, guests: Guest[]) {
  const parsed = parseReply(fields, guests);
  if (!parsed.ok) throw new Error(`Unexpected errors: ${JSON.stringify(parsed.errors)}`);
  return parsed.submission;
}

function errorsOf(fields: Record<string, string>, guests: Guest[]) {
  const parsed = parseReply(fields, guests);
  return parsed.ok ? [] : parsed.errors.map(({ guestId, fieldKey }) => [guestId, fieldKey]);
}

describe('parseReply', () => {
  it('reads an attending guest with every field filled', () => {
    const submission = ok(
      { 'g.adult.attendance': 'yes', 'g.adult.allergy': 'えび', ...address, message: 'おめでとう' },
      [adult],
    );

    expect(submission.guests.get(adult.id)).toEqual(
      new Map([
        ['attendance', 'yes'],
        ['allergy', 'えび'],
      ]),
    );
    expect(submission.invitation).toEqual(
      new Map<string, unknown>([
        ['address', { postalCode: '1000001', address: '東京都千代田区千代田1-1' }],
        ['message', 'おめでとう'],
      ]),
    );
  });

  it("leaves out a declining guest's allergy and an adult's child meal, so their stored answers stay", () => {
    const submission = ok(
      {
        'g.adult.attendance': 'no',
        'g.adult.allergy': 'えび',
        'g.partner.attendance': 'yes',
        'g.partner.kidsMeal': 'kids',
        ...address,
      },
      [adult, partner],
    );

    expect(submission.guests.get(adult.id)).toEqual(new Map([['attendance', 'no']]));
    expect(submission.guests.get(partner.id)).toEqual(
      new Map([
        ['attendance', 'yes'],
        ['allergy', null],
      ]),
    );
  });

  it('asks every guest for attendance', () => {
    expect(errorsOf({ 'g.adult.attendance': 'yes', ...address }, [adult, child])).toEqual([[child.id, 'attendance']]);
  });

  it('treats an attendance other than yes or no as missing', () => {
    expect(errorsOf({ 'g.adult.attendance': 'maybe' }, [adult])).toEqual([[adult.id, 'attendance']]);
  });

  it('asks an attending child for a meal, and a declining child for nothing more', () => {
    expect(errorsOf({ 'g.child.attendance': 'yes', ...address }, [child])).toEqual([[child.id, 'kidsMeal']]);
    expect(errorsOf({ 'g.child.attendance': 'no' }, [child])).toEqual([]);
  });

  it('refuses a meal that is not one of the choices', () => {
    expect(errorsOf({ 'g.child.attendance': 'yes', 'g.child.kidsMeal': 'steak', ...address }, [child])).toEqual([
      [child.id, 'kidsMeal'],
    ]);
  });

  it('needs the address when anyone attends', () => {
    expect(errorsOf({ 'g.adult.attendance': 'no', 'g.partner.attendance': 'yes' }, [adult, partner])).toEqual([
      [null, 'address'],
    ]);
  });

  it('needs no address when everyone declines, and clears an empty one', () => {
    const submission = ok({ 'g.adult.attendance': 'no', 'g.partner.attendance': 'no' }, [adult, partner]);

    expect(submission.invitation.get('address')).toBeNull();
  });

  it.each([
    ['a postal code without the address', { 'address.postalCode': '1000001', 'address.address': '' }],
    ['an address without the postal code', { 'address.postalCode': '', 'address.address': '東京都' }],
    ['a postal code with six digits', { 'address.postalCode': '100-001', 'address.address': '東京都' }],
  ])('refuses %s even when the address is optional', (_, given) => {
    expect(errorsOf({ 'g.adult.attendance': 'no', ...given }, [adult])).toEqual([[null, 'address']]);
  });

  it('clears optional text left empty or blank', () => {
    const submission = ok({ 'g.adult.attendance': 'yes', 'g.adult.allergy': ' 　', ...address, message: '' }, [adult]);

    expect(submission.guests.get(adult.id)?.get('allergy')).toBeNull();
    expect(submission.invitation.get('message')).toBeNull();
  });

  it('refuses text over its maximum length', () => {
    expect(errorsOf({ 'g.adult.attendance': 'no', message: 'あ'.repeat(501) }, [adult])).toEqual([[null, 'message']]);
  });

  it('keeps line breaks in text as \\n', () => {
    const submission = ok({ 'g.adult.attendance': 'no', message: '一行目\r\n二行目' }, [adult]);

    expect(submission.invitation.get('message')).toBe('一行目\n二行目');
  });

  it('lets required fields stay empty for proxy answers, still refusing values that do not read', () => {
    const fields = { 'g.adult.attendance': 'yes', 'g.child.attendance': 'yes', 'g.child.kidsMeal': '' };
    const parsed = parseReply(fields, [adult, partner, child], { allowMissing: true });

    expect(parsed.ok && [...parsed.submission.guests.values()].map((v) => Object.fromEntries(v))).toEqual([
      { attendance: 'yes', allergy: null },
      { attendance: null },
      { attendance: 'yes', allergy: null, kidsMeal: null },
    ]);
    expect(parseReply({ 'g.adult.attendance': 'maybe' }, [adult], { allowMissing: true }).ok).toBe(false);
    expect(parseReply({ 'address.postalCode': '1000001' }, [adult], { allowMissing: true }).ok).toBe(false);
  });

  it('ignores fields of guests who are not on the invitation', () => {
    const submission = ok({ 'g.adult.attendance': 'no', 'g.gone.attendance': 'yes' }, [adult]);

    expect([...submission.guests.keys()]).toEqual([adult.id]);
  });

  it('gives values that read back from storage unchanged', () => {
    const submission = ok(
      {
        'g.child.attendance': 'yes',
        'g.child.kidsMeal': 'share',
        'g.child.allergy': 'そば',
        ...address,
        message: 'おめでとう',
      },
      [child],
    );

    const values = [...(submission.guests.get(child.id) ?? []), ...submission.invitation];
    for (const [key, value] of values) {
      const field = findField(key);
      expect(field && parseValue(field, JSON.stringify(value)), key).toEqual(value);
    }
  });
});

describe('replyFieldsFrom', () => {
  it('fills the card so that sending it unchanged changes nothing', () => {
    const answers: Answers = {
      guests: new Map([
        [
          adult.id,
          new Map<string, string>([
            ['attendance', 'yes'],
            ['allergy', 'えび'],
          ]),
        ],
        [
          child.id,
          new Map<string, string>([
            ['attendance', 'yes'],
            ['kidsMeal', 'kids'],
          ]),
        ],
      ]),
      invitation: new Map<string, unknown>([
        ['address', { postalCode: '1000001', address: '東京都千代田区千代田1-1' }],
        ['message', 'おめでとう'],
      ]),
    } as Answers;

    const fields = replyFieldsFrom([adult, child], answers);

    expect(fields['address.postalCode']).toBe('100-0001');
    expect(changedAnswers(answers, ok(fields, [adult, child]))).toEqual([]);
  });
});
