import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PlanComparison from './PlanComparison';
import { BLACK_WEEK, FREE_PLAN_HAS_ADS, PRICES, PRO_FEATURES, TRIAL_DAYS, YEARLY_DISCOUNT_PERCENT } from './plans';
import { FREE_TIER_DELAY_MS } from '@/lib/mapFilters';
import { offerName } from '../../../supabase/functions/_shared/planFacts';

const renderPlans = (props: Partial<React.ComponentProps<typeof PlanComparison>> = {}) => {
  const handlers = { onBillingCycle: vi.fn(), onCheckout: vi.fn(), onManage: vi.fn() };
  render(
    <MemoryRouter>
      <PlanComparison signedIn={false} isPremium={false} trialEligible billingCycle="monthly" checkoutLoading={false} {...handlers} {...props} />
    </MemoryRouter>,
  );
  return handlers;
};

describe('PlanComparison', () => {
  it('invites visitors to a free account and to Pro', () => {
    const { onCheckout } = renderPlans();
    expect(screen.getByRole('link', { name: 'Skapa gratis konto' })).toHaveAttribute('href', '/auth?mode=signup');
    fireEvent.click(screen.getByRole('button', { name: `Prova Pro gratis i ${TRIAL_DAYS} dagar` }));
    expect(onCheckout).toHaveBeenCalled();
    expect(screen.getByText(`${BLACK_WEEK ? `${offerName().toUpperCase()} · ` : ''}${TRIAL_DAYS} DAGAR GRATIS`)).toBeInTheDocument();
    expect(screen.getByText(`${BLACK_WEEK ? `${offerName()}, bara t.o.m. 30 november: ` : ''}Gratis i ${TRIAL_DAYS} dagar, sedan 19 kr/mån. Avsluta när du vill. Avslutar du innan dag ${TRIAL_DAYS} kostar det ingenting.`)).toBeInTheDocument();
  });

  it('shows Black Week to everyone without Pro through 30 November', () => {
    // A free account that may start the trial, and one that may not (the invite offer instead)
    renderPlans({ signedIn: true, trialEligible: true });
    const region = screen.queryByRole('region', { name: `${offerName()}-erbjudande` });
    expect(Boolean(region)).toBe(BLACK_WEEK);
    if (region) expect(region.textContent).toContain(`${TRIAL_DAYS} dagar Pro gratis`);
    cleanup();
    renderPlans({ signedIn: true, trialEligible: false });
    const invite = screen.queryByRole('region', { name: `${offerName()}-erbjudande` });
    if (invite) expect(invite.textContent).toContain('7 dagar Pro per vän');
  });

  it('offers no new trial to someone who already had Pro', () => {
    renderPlans({ signedIn: true, trialEligible: false });
    expect(screen.getByRole('button', { name: 'Uppgradera till Pro' })).toBeInTheDocument();
    expect(screen.queryByText(/DAGAR GRATIS/)).toBeNull();
    expect(screen.getByText('Avsluta när du vill. Pro gäller perioden ut.')).toBeInTheDocument();
  });

  it('marks the current plan and lets Pro manage the subscription', () => {
    const { onManage } = renderPlans({ signedIn: true, isPremium: true });
    expect(screen.getByText('Ingår i Pro')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hantera prenumeration' }));
    expect(onManage).toHaveBeenCalled();
  });

  it('switches between monthly and yearly prices', () => {
    const { onBillingCycle } = renderPlans({ billingCycle: 'yearly' });
    expect(screen.getByText('199 kr')).toBeInTheDocument();
    expect(screen.getByText('Spara 29 kr jämfört med månadsvis')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Årsvis −13%/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Månadsvis' }));
    expect(onBillingCycle).toHaveBeenCalledWith('monthly');
  });

  it('asks kommuner, myndigheter and companies to contact us', () => {
    renderPlans();
    // One line until it is opened, so the plans for private people come first
    expect(screen.queryByRole('region', { name: 'Lägesbild för er verksamhet' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /För kommuner och verksamheter/ }));
    const offer = screen.getByRole('region', { name: 'Lägesbild för er verksamhet' });
    expect(within(offer).getByText('Pris enligt offert')).toBeInTheDocument();
    expect(within(offer).getAllByRole('term').map((t) => t.textContent)).toEqual(['Lägesrapporter', 'Statistik och jämförelser', 'Data och export']);
    expect(within(offer).getAllByRole('listitem')).toHaveLength(3);
    expect(within(offer).getByRole('link', { name: 'Kontakta oss' })).toHaveAttribute('href', 'mailto:kontakt@crimealert.se?subject=CrimeAlert%20f%C3%B6r%20kommuner%20och%20organisationer');
  });

  it('compares the plans row by row', () => {
    renderPlans();
    const table = screen.getByRole('table', { name: 'Jämför Gratis och Pro' });
    const row = (name: string) => within(table).getByRole('rowheader', { name }).closest('tr')!;
    expect(within(row('Polisens händelser på kartan och i flödet')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['15 min fördröjning', 'Direkt']);
    expect(within(row('VMA och krisinformation')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Direkt', 'Direkt']);
    expect(within(row('Medborgarrapporter: se och skicka')).getAllByRole('cell')[0].textContent).toBe('Med konto');
    // Ads only in the comparison when the free plan has them (plans.ts)
    if (FREE_PLAN_HAS_ADS) expect(within(row('Reklam')).getAllByRole('cell').map((c) => c.textContent)).toEqual(['Visas', 'Ingen']);
    else expect(within(table).queryByRole('rowheader', { name: 'Reklam' })).toBeNull();
  });
});

describe('plan texts match the code', () => {
  it('states the free delay the map and police-events use', () => {
    expect(FREE_TIER_DELAY_MS).toBe(15 * 60 * 1000);
    expect(PRO_FEATURES[0].text).toContain('15 minuters');
  });

  it('gives the same trial as create-checkout: a month during Black Week, then a week', async () => {
    const server = await import('../../../supabase/functions/_shared/premium');
    const client = await import('./plans');
    for (const at of ['2026-11-23T12:00:00+01:00', '2026-11-30T23:59:00+01:00', '2026-12-01T00:00:00+01:00', '2027-02-01T12:00:00+01:00']) {
      expect(client.trialDays(Date.parse(at))).toBe(server.trialDays(Date.parse(at)));
    }
    expect(server.trialDays(Date.parse('2026-11-30T23:59:00+01:00'))).toBe(30);
    expect(server.trialDays(Date.parse('2026-12-01T00:00:00+01:00'))).toBe(7);
    expect(TRIAL_DAYS).toBe(client.trialDays());
  });

  it('gives 13 % off for a year', () => {
    expect(PRICES.monthly.price).toBe('19 kr');
    expect(PRICES.yearly.price).toBe('199 kr');
    expect(YEARLY_DISCOUNT_PERCENT).toBe(13);
    expect(PRICES.yearly.note).toBe('Spara 29 kr jämfört med månadsvis');
  });
});
