import { describe, expect, it } from 'vitest';
import { recommendationRow } from './RecommendationService';

const group = (group_id: string, ...ids: string[]) => ({
  group_id, title: group_id, items: ids.map(id => ({ id, rule_id: '', reason: '', score: 0 })),
});
const ids = (...groups: ReturnType<typeof group>[]) => recommendationRow(groups).map(item => item.id);

describe('recommendationRow', () => {
  it('mixes the groups into one row of at most five products', () => {
    expect(ids(
      group('alternatives', 'a1', 'a2'),
      group('color_match', 'c1', 'c2', 'c3'),
      group('complementary_equipment', 'e1', 'e2', 'e3'),
      group('same_design', 'd1'),
    )).toEqual(['d1', 'e1', 'c1', 'e2', 'c2']);
  });

  it('shows a product only once', () => {
    expect(ids(group('complementary_equipment', 'x', 'y'), group('color_match', 'x', 'z'))).toEqual(['x', 'y', 'z']);
  });

  it('falls back to alternatives only when nothing else goes with the product', () => {
    expect(ids(group('alternatives', 'a1', 'a2'))).toEqual(['a1', 'a2']);
    expect(ids()).toEqual([]);
  });
});
