import { describe, expect, it } from 'vitest';
import { loadPrefs, savePrefs, PREFS_KEY } from '../src/prefs';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe('preferences', () => {
  it('round-trips language and theme', () => {
    const s = memory();
    expect(savePrefs({ lang: 'ro', theme: 'dark' }, s)).toBe(true);
    expect(loadPrefs(s)).toEqual({ lang: 'ro', theme: 'dark' });
  });

  it('falls back to the system theme for missing or damaged data', () => {
    const s = memory();
    expect(loadPrefs(s).theme).toBe('auto');
    s.m.set(PREFS_KEY, '{not json');
    expect(loadPrefs(s)).toEqual({ theme: 'auto' });
  });

  it('reports blocked storage instead of throwing', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadPrefs(blocked)).toEqual({ theme: 'auto' });
    expect(savePrefs({ theme: 'light' }, blocked)).toBe(false);
  });
});
