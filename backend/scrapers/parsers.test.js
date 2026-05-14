import { describe, it, expect } from 'vitest';
import { parseShorthand } from './parsers.js';

describe('parseShorthand', () => {
  it('returns null for null/undefined/empty', () => {
    expect(parseShorthand(null)).toBeNull();
    expect(parseShorthand(undefined)).toBeNull();
    expect(parseShorthand('')).toBeNull();
  });
  it('parses bare integers and commas', () => {
    expect(parseShorthand('0')).toBe(0);
    expect(parseShorthand('42')).toBe(42);
    expect(parseShorthand('1,234')).toBe(1234);
    expect(parseShorthand('1,234,567')).toBe(1234567);
  });
  it('parses K shorthand', () => {
    expect(parseShorthand('1K')).toBe(1000);
    expect(parseShorthand('10.5K')).toBe(10500);
    expect(parseShorthand('45.3K')).toBe(45300);
  });
  it('parses M shorthand', () => {
    expect(parseShorthand('1M')).toBe(1000000);
    expect(parseShorthand('1.2M')).toBe(1200000);
  });
  it('parses B shorthand', () => {
    expect(parseShorthand('3.4B')).toBe(3400000000);
  });
  it('is case-insensitive and trims whitespace', () => {
    expect(parseShorthand(' 1.2k ')).toBe(1200);
    expect(parseShorthand('2m')).toBe(2000000);
  });
  it('returns null for garbage', () => {
    expect(parseShorthand('hello')).toBeNull();
    expect(parseShorthand('--')).toBeNull();
  });
});
