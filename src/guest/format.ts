import type { Content } from '../content/schema';

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const HOURS_EN = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];

export type JstParts = { year: number; month: number; day: number; weekday: number; hour: number; minute: number };

/** The calendar fields of an instant as read in Japan. */
export function jst(at: Date | string): JstParts {
  const shifted = new Date(new Date(at).getTime() + JST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/** A YYYY-MM-DD date of the content file, as that day in Japan. */
export function jstDay(date: string): JstParts {
  return jst(`${date}T00:00:00+09:00`);
}

export const weekdayJa = (parts: JstParts) => WEEKDAYS_JA[parts.weekday] ?? '';

/** 「1月2日（金）までにお知らせください」 for a deadline at the end of 2 January 2099. */
export function replyByLine(deadline: Date): string {
  const d = jst(deadline);
  return `${d.month}月${d.day}日（${weekdayJa(d)}）までにお知らせください`;
}

/** Thursday, January 1, 2099 */
export function englishDate(date: string): string {
  const d = jstDay(date);
  return `${WEEKDAYS_EN[d.weekday]}, ${MONTHS_EN[d.month - 1]} ${d.day}, ${d.year}`;
}

/** 2099.1.1 */
export function dottedDate(date: string): string {
  const d = jstDay(date);
  return `${d.year}.${d.month}.${d.day}`;
}

/** 11:00, the start time in Japan as the schedule writes times. */
export function clockTime(at: string): string {
  const { hour, minute } = jst(at);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "at eleven o'clock in the morning": the start time in words, the way an invitation card says it. */
export function spelledTime(at: string): string {
  const { hour, minute } = jst(at);
  if (hour === 12 && minute === 0) return 'at noon';
  const name = HOURS_EN[hour % 12];
  const clock =
    minute === 0
      ? `${name} o'clock`
      : minute === 30
        ? `half past ${name}`
        : `${hour % 12 || 12}:${String(minute).padStart(2, '0')}`;
  const part = hour < 12 ? 'in the morning' : hour < 17 ? 'in the afternoon' : 'in the evening';
  return `at ${clock} ${part}`;
}

/** The first word of a name written given name first: Taro of Taro Kakuu. */
export function givenName(english: string): string {
  return english.trim().split(/\s+/)[0] ?? english;
}

/** A Google Calendar link that adds the event with its times and place. */
export function calendarUrl({ couple, event, venue }: Content): string {
  const utc = (at: string) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${givenName(couple.groom.en)} & ${givenName(couple.bride.en)} Wedding`,
    dates: `${utc(event.startsAt)}/${utc(event.endsAt)}`,
    location: `${venue.nameJa} ${venue.address}`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Whole days, hours, minutes and seconds from now until the start; all zero once it has passed. */
export function countdown(now: Date, at: string) {
  let rest = Math.max(0, Math.floor((Date.parse(at) - now.getTime()) / 1000));
  const days = Math.floor(rest / 86400);
  rest -= days * 86400;
  const hours = Math.floor(rest / 3600);
  rest -= hours * 3600;
  const minutes = Math.floor(rest / 60);
  return { days, hours, minutes, seconds: rest - minutes * 60 };
}
