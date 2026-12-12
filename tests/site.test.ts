import { describe, expect, it } from 'vitest';
import html from '../index.html?raw';
import { REPO_URL } from '../src/site';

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
