import { describe, expect, it } from 'vitest';
import { normalizeHex } from './ColorPicker.js';

describe('normalizeHex', () => {
  it('accepts the six-digit form people paste from a palette', () => {
    expect(normalizeHex('#3B82F6')).toBe('#3b82f6');
    expect(normalizeHex('3b82f6')).toBe('#3b82f6');
    expect(normalizeHex('  #3b82f6  ')).toBe('#3b82f6');
  });

  it('expands the three-digit shorthand, which the native input cannot take', () => {
    expect(normalizeHex('#abc')).toBe('#aabbcc');
    expect(normalizeHex('f00')).toBe('#ff0000');
  });

  it('rejects anything that is not a colour, so half-typed input is not committed', () => {
    for (const raw of ['', '#', '#12', '#12345', '#1234567', 'rebeccapurple', '#gggggg']) {
      expect(normalizeHex(raw)).toBeNull();
    }
  });
});
