import { describe, it, expect } from 'vitest';
import { extractUsername } from './extractUsername.js';

describe('extractUsername', () => {
  it('passes through bare usernames', () => {
    expect(extractUsername('cristiano')).toBe('cristiano');
  });
  it('strips leading @', () => {
    expect(extractUsername('@cristiano')).toBe('cristiano');
  });
  it('extracts from instagram.com URL', () => {
    expect(extractUsername('https://instagram.com/cristiano')).toBe('cristiano');
    expect(extractUsername('https://www.instagram.com/cristiano/')).toBe('cristiano');
  });
  it('strips query string', () => {
    expect(extractUsername('https://instagram.com/cristiano/?utm=foo')).toBe('cristiano');
  });
  it('trims whitespace', () => {
    expect(extractUsername('  cristiano  ')).toBe('cristiano');
  });
  it('returns empty string for empty/null input', () => {
    expect(extractUsername('')).toBe('');
    expect(extractUsername(null)).toBe('');
    expect(extractUsername(undefined)).toBe('');
  });
});
