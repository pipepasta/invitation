import { describe, expect, it } from 'vitest';
import { acceptsGuestSubmission, parseDeadline } from './deadline';

describe('parseDeadline', () => {
  it('ends the day at 23:59:59 JST', () => {
    expect(parseDeadline('2099-03-31')?.toISOString()).toBe('2099-03-31T14:59:59.999Z');
  });

  it.each(['2099/03/31', '2099-3-31', '2099-02-30', '2099-13-01', '', '2099-03-31T23:59'])('rejects %j', (text) => {
    expect(parseDeadline(text)).toBeNull();
  });
});

describe('acceptsGuestSubmission', () => {
  const deadline = parseDeadline('2099-03-31') ?? expect.unreachable();
  const lastSecond = new Date('2099-03-31T23:59:59+09:00');
  const nextSecond = new Date('2099-04-01T00:00:00+09:00');

  it('accepts a change at 23:59:59 JST on the deadline day', () => {
    expect(acceptsGuestSubmission(lastSecond, deadline, true)).toBe(true);
  });

  it('refuses a change from the next second', () => {
    expect(acceptsGuestSubmission(nextSecond, deadline, true)).toBe(false);
  });

  it("accepts the guest's own first answer after the deadline", () => {
    expect(acceptsGuestSubmission(nextSecond, deadline, false)).toBe(true);
  });
});
