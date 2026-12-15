import { describe, expect, it } from 'vitest';
import { CATALOG_ENTRY_CONFIG, resolveBrandOpenMintFlag, resolveGridView } from './CatalogEntryConfig';

describe('resolveBrandOpenMintFlag', () => {
  it.each(['open', 'direct'])('marks a brandless %s flow as explicitly open', flow => {
    expect(resolveBrandOpenMintFlag(null, `https://finder.test/?flow=${flow}`)).toBe(true);
  });

  it('omits the marker for the guided brand-gated flow', () => {
    expect(resolveBrandOpenMintFlag("O'Neal", 'https://finder.test/?flow=guided')).toBeUndefined();
  });

  it('does not grant brand-open authority when a concrete brand is present', () => {
    expect(resolveBrandOpenMintFlag("O'Neal", 'https://finder.test/?flow=open')).toBeUndefined();
  });

  it('does not grant brand-open authority to a brandless gated request', () => {
    expect(resolveBrandOpenMintFlag(null, 'https://finder.test/?flow=guided')).toBeUndefined();
  });
});

describe('resolveGridView', () => {
  const at = (id: string) => CATALOG_ENTRY_CONFIG.categoriesBySport.moto.find(item => item.id === id);

  it.each(['boots', 'street-adventure-boots', 'youth-boots'])('opens %s in pivot columns', id => {
    expect(resolveGridView(at(id), 'https://finder.test/')).toBe('pivot');
  });

  it('keeps the automatic view for categories without a setting', () => {
    expect(resolveGridView(at('mx-helmets'), 'https://finder.test/')).toBe('auto');
  });

  it('lets the URL override the category and ignores unknown values', () => {
    expect(resolveGridView(at('boots'), 'https://finder.test/?view=grouped')).toBe('grouped');
    expect(resolveGridView(at('boots'), 'https://finder.test/?view=foo')).toBe('pivot');
  });
});
