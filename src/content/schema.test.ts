import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { type Content, invitationConfigSchema } from './schema';

const example: Content = parse(readFileSync(new URL('../../content.example.yaml', import.meta.url), 'utf8'));

function check(content: unknown, deadline = '2098-12-01') {
  return invitationConfigSchema.safeParse({ content, deadline });
}

describe('invitationConfigSchema', () => {
  it('accepts the dummy example with a deadline before the event', () => {
    const result = check(example);

    expect(result.success).toBe(true);
    expect(result.data?.deadline.toISOString()).toBe('2098-12-01T14:59:59.999Z');
  });

  it.each([
    ['a deadline on the event date', '2099-01-01'],
    ['a deadline after the event date', '2099-01-02'],
    ['a deadline that is not a real date', '2098-02-30'],
    ['a deadline in another format', '2098/12/01'],
  ])('rejects %s', (_, deadline) => {
    expect(check(example, deadline).success).toBe(false);
  });

  it.each([
    ['a missing field', { ...example, og: { title: example.og.title } }],
    ['no seal image', { ...example, assets: {} }],
    ['an unknown field, such as a typo', { ...example, venue: { ...example.venue, nmaeJa: 'x' } }],
    ['a schedule time without a leading zero', { ...example, schedule: [{ ...example.schedule[0], time: '9:30' }] }],
    ['a start time without a UTC offset', { ...example, event: { ...example.event, startsAt: '2099-01-01T11:00:00' } }],
    ['an end before the start', { ...example, event: { ...example.event, endsAt: '2099-01-01T10:00:00+09:00' } }],
  ])('rejects content with %s', (_, content) => {
    expect(check(content).success).toBe(false);
  });
});
