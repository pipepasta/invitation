import { describe, expect, it } from 'vitest';
import type { Content } from '../content/schema';
import { parseDeadline } from '../domain/deadline';
import {
  calendarUrl,
  clockTime,
  countdown,
  dottedDate,
  englishDate,
  givenName,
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

describe('names and links', () => {
  it('takes the given name from an English name', () => {
    expect(givenName('Taro Kakuu')).toBe('Taro');
  });

  it('links Google Calendar to the event times in UTC and the venue', () => {
    const content = {
      couple: { groom: { en: 'Taro Kakuu' }, bride: { en: 'Hanako Kakuu' } },
      event: { startsAt: '2026-12-16T11:00:00+09:00', endsAt: '2026-12-16T15:00:00+09:00' },
      venue: { nameJa: '見本チャペル', address: '架空県架空市1-2-3' },
    } as Content;

    const url = new URL(calendarUrl(content));

    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: 'TEMPLATE',
      text: 'Taro & Hanako Wedding',
      dates: '20261216T020000Z/20261216T060000Z',
      location: '見本チャペル 架空県架空市1-2-3',
    });
  });
});
