import { describe, expect, it } from 'vitest';
import { findAreas, loadAreaIndex } from './areaSearch';
import { KOMMUN_CODES } from '../../supabase/functions/_shared/data/kommunCodes';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';

describe('searching areas', () => {
  it('has every kommun once in the code table', () => {
    expect(Object.keys(KOMMUN_CODES)).toHaveLength(290);
    expect([...Object.values(KOMMUN_CODES)].sort()).toEqual([...SWEDISH_KOMMUNER].sort());
  });

  it('finds an area by part of its name, with its kommun, starting matches first', async () => {
    const all = await loadAreaIndex();
    expect(findAreas(all, 'fisksätra')).toEqual([{ id: '0182R004', name: 'Fisksätra', kommun: 'Nacka' }]);
    expect(findAreas(all, 'Saltsjö').map((a) => a.kommun)).toContain('Nacka');
    expect(findAreas(all, 'Surte')[0]).toMatchObject({ kommun: 'Ale' });
    expect(findAreas(all, 'f')).toEqual([]);
    expect(findAreas(all, 'a', 3)).toEqual([]);
    expect(findAreas(all, 'centrum', 5)).toHaveLength(5);
  });
});
