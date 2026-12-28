import { describe, expect, it } from 'vitest';
import { parseDeadline } from '../domain/deadline';
import {
  clockTime,
  countdown,
  dottedDate,
  englishDate,
  givenName,
  isOnDay,
  jstMinute,
  nextInDay,
  replyByLine,
  spelledTime,
} from './format';

describe('dates', () => {
  // 2026-12-16 was a Wednesday.
  it('says the reply deadline as that day in Japan', () => {
    const deadline = parseDeadline('2026-12-16');
    if (!deadline) throw new Error('bad deadline');

    expect(replyByLine(deadline)).toBe('12月16日（水）までにお知らせください');
  });

  it('writes the event date in English and with dots', () => {
    expect(englishDate('2026-12-16')).toBe('Wednesday, December 16, 2026');
    expect(dottedDate('2026-01-05')).toBe('2026.1.5');
  });
});

describe('times', () => {
  it.each([
    ['2026-12-16T11:00:00+09:00', "at eleven o'clock in the morning"],
    ['2026-12-16T02:00:00Z', "at eleven o'clock in the morning"],
    ['2026-12-16T10:30:00+09:00', 'at half past ten in the morning'],
    ['2026-12-16T12:00:00+09:00', 'at noon'],
    ['2026-12-16T13:15:00+09:00', 'at 1:15 in the afternoon'],
    ['2026-12-16T18:00:00+09:00', "at six o'clock in the evening"],
  ])('spells %s as %s', (at, words) => {
    expect(spelledTime(at)).toBe(words);
  });

  it('gives the start as the schedule writes times, in Japan', () => {
    expect(clockTime('2026-12-16T01:30:00Z')).toBe('10:30');
  });

  it('counts down to the start and stops at zero', () => {
    const at = '2026-12-17T11:00:00+09:00';

    expect(countdown(new Date('2026-12-16T00:59:58+09:00'), at)).toEqual({
      days: 1,
      hours: 10,
      minutes: 0,
      seconds: 2,
    });
    expect(countdown(new Date('2026-12-18T00:00:00+09:00'), at)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  });
});

describe('names', () => {
  it('takes the given name from an English name', () => {
    expect(givenName('Taro Kakuu')).toBe('Taro');
  });

  it.each([
    ['2098-12-31T14:59:59Z', false],
    ['2098-12-31T15:00:00Z', true],
    ['2099-01-01T14:59:59Z', true],
    ['2099-01-01T15:00:00Z', false],
  ])('reads %s against 1 January in Japan as %s', (now, onDay) => {
    expect(isOnDay(new Date(now), '2099-01-01')).toBe(onDay);
  });

  it.each([
    ['09:00', 0],
    ['10:29', 0],
    ['10:30', 1],
    ['11:30', 2],
    ['14:00', 3],
  ])('at %s on the day, points at step %i of the schedule', (time, step) => {
    const now = new Date(`2099-01-01T${time}:00+09:00`);

    expect(nextInDay(now, '2099-01-01', ['10:30', '11:00', '12:00'])).toBe(step);
  });

  it('reads a minute in Japan and nothing else', () => {
    expect(jstMinute('2099-01-01T10:40')).toEqual(new Date('2099-01-01T01:40:00Z'));
    expect(['', '2099-01-01', '2027-13-01T10:40', 'tomorrow'].map(jstMinute)).toEqual([null, null, null, null]);
  });
});
