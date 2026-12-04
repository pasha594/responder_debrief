import { describe, expect, it } from 'vitest';
import { readFlag, type FlagStorage } from './flags';

function mem(): FlagStorage & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('URL feature flags', () => {
  it('is off by default', () => {
    expect(readFlag('', mem(), 'accounts', 'k')).toBe(false);
  });

  it('?accounts=1 turns it on and remembers it', () => {
    const s = mem();
    expect(readFlag('?accounts=1', s, 'accounts', 'k')).toBe(true);
    expect(readFlag('', s, 'accounts', 'k')).toBe(true);
    expect(readFlag('?hs=0&pm=0', s, 'accounts', 'k')).toBe(true);
  });

  it('?accounts=0 turns it off again', () => {
    const s = mem();
    readFlag('?accounts=1', s, 'accounts', 'k');
    expect(readFlag('?accounts=0', s, 'accounts', 'k')).toBe(false);
    expect(s.data).toEqual({});
  });

  it('ignores other values', () => {
    const s = mem();
    expect(readFlag('?accounts=yes', s, 'accounts', 'k')).toBe(false);
    expect(s.data).toEqual({});
  });
});
