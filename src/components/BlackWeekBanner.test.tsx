import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { offerName } from '../../supabase/functions/_shared/planFacts';

const auth: { user: { id: string } | null; subscription: { trialEligible?: boolean; firstTrial?: boolean }; loading?: boolean; subscriptionChecked?: boolean } = { user: null, subscription: {} };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

const { useBlackWeekBanner } = await import('@/hooks/useBlackWeekBanner');
const { default: BlackWeekBanner } = await import('./BlackWeekBanner');

const MON = Date.parse('2026-11-23T20:00:00+01:00');
const DEC = Date.parse('2026-12-01T00:00:00+01:00');

const Strip = ({ now }: { now: number }) => {
  const banner = useBlackWeekBanner(now);
  return banner.visible ? <BlackWeekBanner banner={banner} /> : null;
};
const show = (now = MON) => render(<MemoryRouter><Strip now={now} /></MemoryRouter>);

beforeEach(() => { localStorage.clear(); auth.user = null; auth.subscription = {}; auth.loading = false; auth.subscriptionChecked = true; });
afterEach(() => vi.restoreAllMocks());

describe('the Black Week strip', () => {
  it('offers 30 days of Pro free to visitors, with the days left, and links to the plans', () => {
    show();
    expect(screen.getByText(offerName())).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.textContent === '30 dagar Pro gratis' && el.tagName === 'SPAN')).toBeInTheDocument();
    expect(screen.getByText(/8 dagar kvar/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Prova gratis/ })).toHaveAttribute('href', '/prisplan');
  });

  it('offers 30 days to free accounts that had Pro before too, as the web gives them during Black Week', () => {
    auth.user = { id: 'u2' };
    auth.subscription = { trialEligible: true, firstTrial: false };
    show();
    expect(screen.getByRole('link', { name: /Prova gratis/ })).toHaveAttribute('href', '/prisplan');
  });

  it('shows nothing until the account is checked, so it never shows one thing and then another', () => {
    auth.user = { id: 'u2' };
    auth.subscriptionChecked = false;
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
    auth.loading = true;
    auth.user = null;
    expect(show().container).toBeEmptyDOMElement();
  });

  it('shows nothing to those who have Pro now', () => {
    auth.user = { id: 'u1' };
    auth.subscription = { trialEligible: false };
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it('counts down in hours in the last 48 hours, and is gone from 1 December', () => {
    show(Date.parse('2026-11-30T18:00:00+01:00'));
    expect(screen.getByRole('timer')).toHaveTextContent('06:00:00');
    cleanup();
    show(Date.parse('2026-11-28T23:59:59+01:00'));
    expect(screen.getByText(/3 dagar kvar/)).toBeInTheDocument();
    expect(screen.queryByRole('timer')).toBeNull();
    cleanup();
    const { container } = show(DEC);
    expect(container).toBeEmptyDOMElement();
  });

  it('closes for a day with one tap, then comes back', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MON);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Stäng erbjudandet' }));
    expect(screen.queryByText(offerName())).toBeNull();
    expect(Number(localStorage.getItem('ca-black-week-2026-hidden-until'))).toBe(MON + 86_400_000);
    const hour = 3_600_000;
    expect(renderHook(() => useBlackWeekBanner(MON + 23 * hour), { wrapper: MemoryRouter }).result.current.visible).toBe(false);
    expect(renderHook(() => useBlackWeekBanner(MON + 25 * hour), { wrapper: MemoryRouter }).result.current.visible).toBe(true);
    vi.useRealTimers();
  });
});
