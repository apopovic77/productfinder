import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, resolveTheme } from './theme';

describe('resolveTheme', () => {
  it('uses the default without link and memory', () => {
    expect(resolveTheme('https://finder.test/', null)).toBe(DEFAULT_THEME);
  });
  it('prefers the link over the remembered choice and ignores unknown names', () => {
    expect(resolveTheme('https://finder.test/?theme=shop', 'racing')).toBe('shop');
    expect(resolveTheme('https://finder.test/?theme=rosa', 'shop')).toBe('shop');
  });
});

describe('themes.css', () => {
  const css = readFileSync(new URL('./themes.css', import.meta.url), 'utf8');
  const names = (block: string) => [...block.matchAll(/^\s*(--[\w-]+):/gm)].map(match => match[1]).sort();
  const blockOf = (id: string) => css.split(`[data-theme="${id}"] {`)[1]?.split('\n}')[0] ?? '';

  it('defines every value in every theme', () => {
    const expected = names(blockOf(DEFAULT_THEME));
    expect(expected.length).toBeGreaterThan(40);
    for (const theme of THEMES) expect(names(blockOf(theme.id)), theme.id).toEqual(expected);
  });
});
