import { describe, expect, it } from 'vitest';
import { outfitOwner, ownerHeaders } from './OutfitImageService';

const UUID_OWNER = /^browser-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('outfitOwner (#3518)', () => {
  it('Haendlerkonto reist mit seiner B2B-Sitzung', () => {
    const owner = outfitOwner({ customerNumber: '126 41', token: 'tok' });
    expect(owner).toEqual({ id: 'kunde-12641', sessionToken: 'tok' });
    expect(ownerHeaders(owner).Authorization).toBe('Bearer tok');
  });

  it('Browser bekommt eine zufaellige UUID, nie eine geteilte ID', () => {
    const owner = outfitOwner(null);
    expect(owner.id).toMatch(UUID_OWNER);
    expect(owner.id).not.toBe('browser-anonym');
    expect(ownerHeaders(owner).Authorization).toBeUndefined();
  });
});
