import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { WORDS, fill, initialLang } from '../src/i18n';

const placeholders = (t: string) => [...(t.match(/\{\w+\}/g) ?? [])].sort();

describe('texts', () => {
  it('Romanian has every English key, with the same placeholders', () => {
    expect(Object.keys(WORDS.ro).sort()).toEqual(Object.keys(WORDS.en).sort());
    for (const [k, v] of Object.entries(WORDS.en)) {
      expect(placeholders((WORDS.ro as Record<string, string>)[k]), k).toEqual(placeholders(v));
    }
  });

  it('has a text for every data-i18n key in index.html', () => {
    const keys = [...html.matchAll(/data-i18n(?:-label|-placeholder)?="(\w+)"/g)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(WORDS.en, k).toHaveProperty(k);
  });

  it('fills placeholders and leaves unknown ones alone', () => {
    expect(fill('Line {n} of {max}', { n: 3, max: 10 })).toBe('Line 3 of 10');
    expect(fill('{x} stays')).toBe('{x} stays');
  });

  it('starts in the saved language, else the browser language, else English', () => {
    expect(initialLang('ro', ['en-US'])).toBe('ro');
    expect(initialLang(null, ['ro-RO', 'en'])).toBe('ro');
    expect(initialLang(null, ['de-DE', 'ro'])).toBe('ro');
    expect(initialLang(null, ['fr-FR'])).toBe('en');
    expect(initialLang('xx', [])).toBe('en');
  });
});
