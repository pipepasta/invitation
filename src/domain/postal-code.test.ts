import { describe, expect, it } from 'vitest';
import { normalizePostalCode } from './postal-code';

describe('normalizePostalCode', () => {
  it.each([
    ['100-0001', '1000001'],
    ['１００－０００１', '1000001'],
    ['〒100 0001', '1000001'],
    ['abc', 'abc'],
  ])('reads %s as %s', (typed, read) => {
    expect(normalizePostalCode(typed)).toBe(read);
  });
});
