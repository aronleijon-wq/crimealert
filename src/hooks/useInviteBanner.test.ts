import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const state = { subscriptionChecked: true as boolean | undefined, premium: false };
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ subscriptionChecked: state.subscriptionChecked }) }));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: state.premium, isLoggedIn: true }) }));
vi.mock('@/hooks/useMyInvite', () => ({ useMyInvite: () => ({ invite: { rewarded: 1 }, loading: false, share: vi.fn() }) }));
const { useInviteBanner } = await import('./useInviteBanner');

const visible = () => renderHook(() => useInviteBanner(true)).result.current.visible;

describe('the invite strip', () => {
  it('shows to signed-in accounts without Pro', () => {
    state.subscriptionChecked = true; state.premium = false;
    expect(visible()).toBe(true);
  });

  it('never shows to Pro members, nor before the plan is known', () => {
    state.subscriptionChecked = true; state.premium = true;
    expect(visible()).toBe(false);
    state.subscriptionChecked = false; state.premium = false;
    expect(visible()).toBe(false);
  });
});
