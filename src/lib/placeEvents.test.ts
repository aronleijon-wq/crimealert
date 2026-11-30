import { describe, expect, it, vi } from 'vitest';

vi.mock('./textPlace', async (orig) => ({
  ...(await orig<typeof import('./textPlace')>()),
  loadDistricts: async () => ({ Stockholm: [['Gamla stan', 59.325, 18.0706, 's'], ['Östermalm', 59.3402, 18.0837, 's']] }),
}));

const { placeEvents } = await import('./placeEvents');

const event = (description: string) => ({ id: 'pol-1', title: '23 november 15.02, Bedrägeri, Stockholm', area: 'Stockholm', description, lat: 59.32512, lng: 18.07109 });

describe('placing events by their text', () => {
  it('works on the page where there is no worker, one answer per event in order', async () => {
    expect(typeof Worker).toBe('undefined');
    expect(await placeEvents([event('Lurad på pengar på Östermalm.'), event('Lurad på pengar.')])).toEqual([{ lat: 59.3402, lng: 18.0837 }, null]);
    expect(await placeEvents([])).toEqual([]);
  });
});
