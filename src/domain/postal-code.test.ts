import { describe, expect, it } from 'vitest';
import { normalizePostalCode } from './postal-code';

describe('normalizePostalCode', () => {
  it.each([
    ['650-0042', '6500042'],
    ['６５０－００４２', '6500042'],
    ['〒650 0042', '6500042'],
    ['abc', 'abc'],
  ])('reads %s as %s', (typed, read) => {
    expect(normalizePostalCode(typed)).toBe(read);
  });
});
