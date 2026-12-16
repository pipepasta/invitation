import { describe, expect, it } from 'vitest';
import { answersFromRows, type Guest, type GuestId } from './answers';
import { countAttendance } from './attendance';

const guest = (id: string, kind: Guest['kind']): Guest => ({ id: id as GuestId, kind });

describe('countAttendance', () => {
  it('counts adults and children apart, with missing and unreadable attendance as unanswered', () => {
    const guests = [guest('a', 'adult'), guest('b', 'adult'), guest('c', 'child'), guest('d', 'child')];
    const rows = [
      { guestId: 'a', fieldKey: 'attendance', value: '"yes"' },
      { guestId: 'b', fieldKey: 'attendance', value: '"maybe"' },
      { guestId: 'c', fieldKey: 'attendance', value: '"no"' },
      { guestId: 'd', fieldKey: 'attendance', value: null },
    ];
    const other = [guest('e', 'adult')];

    expect(
      countAttendance([
        { guests, answers: answersFromRows(guests, rows) },
        { guests: other, answers: answersFromRows(other, [{ guestId: 'e', fieldKey: 'attendance', value: '"no"' }]) },
      ]),
    ).toEqual({
      adult: { attending: 1, declining: 1, unanswered: 1 },
      child: { attending: 0, declining: 1, unanswered: 1 },
    });
  });
});
