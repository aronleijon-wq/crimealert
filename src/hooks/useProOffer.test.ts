import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const state = { webTrial: true, native: false, appleTrial: null as string | null };
vi.mock('@/hooks/useTrialOffer', () => ({ useTrialOffer: () => state.webTrial }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => state.native, canSellPro: () => true }));
vi.mock('@/lib/appStore', async (original) => ({
  ...(await original<typeof import('@/lib/appStore')>()),
  appleTrial: () => Promise.resolve(state.appleTrial),
}));
const { useProOffer } = await import('./useProOffer');

describe('what a paywall offers', () => {
  it('on the web, the free week first, and that it can be cancelled at no cost', () => {
    Object.assign(state, { webTrial: true, native: false });
    const offer = renderHook(() => useProOffer()).result.current;
    expect(offer.cta).toBe('Prova Pro gratis i 7 dagar');
    expect(offer.note).toBe('Gratis i 7 dagar, sedan 19 kr i månaden. Avsluta när du vill. Avslutar du innan dag 7 kostar det ingenting.');
  });

  it('on the web without a trial, the price and that it can be cancelled', () => {
    Object.assign(state, { webTrial: false, native: false });
    const offer = renderHook(() => useProOffer()).result.current;
    expect(offer).toMatchObject({ trial: false, cta: 'Uppgradera till Pro', note: 'Från 19 kr i månaden. Avsluta när du vill.' });
  });

  it("in the app, Apple's own trial for this Apple ID", async () => {
    Object.assign(state, { native: true, appleTrial: '1 week' });
    const { result } = renderHook(() => useProOffer());
    await waitFor(() => expect(result.current.cta).toBe('Prova Pro gratis i 1 vecka'));
    expect(result.current.note).toContain('Avsluta när du vill i App Store');
  });
});
