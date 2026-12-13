import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { CALC_URL, LAB_URL, REPO_URL } from '../src/site';

describe('footer', () => {
  it('links to REPO_URL (the copy in index.html must match the constant)', () => {
    expect(/id="github-link" href="([^"]+)"/.exec(html)?.[1]).toBe(REPO_URL);
  });

  it('has the standard Tefitzco footer', () => {
    expect(html).toContain('Made by Tefitzco');
    expect(html).toContain('mailto:contact@tefitzco.com');
    expect(html).toContain('./LICENSE.txt');
    expect(html).toContain('./THIRD_PARTY_LICENSES.txt');
  });
});

describe('see also', () => {
  it('links to the sister tools (index.html must match the constants)', () => {
    expect(/id="calc-link" href="([^"]+)"/.exec(html)?.[1]).toBe(CALC_URL);
    expect(/id="lab-link" href="([^"]+)"/.exec(html)?.[1]).toBe(LAB_URL);
  });
});
