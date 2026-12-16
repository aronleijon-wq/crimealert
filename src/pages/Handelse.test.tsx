import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Incident } from '@/data/mockIncidents';

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
const event = (id: string, area: string, h: number, extra: Partial<Incident> = {}): Incident => ({
  id, type: 'fire', title: `03 oktober 10.00, Brand, ${area}`, description: 'Brand i flerfamiljshus, räddningstjänsten på plats.',
  lat: 55.6, lng: 13, area, time: hoursAgo(h), status: 'active', risk: 'high', source: 'Polisen.se', originalType: 'Brand',
  url: '/aktuellt/handelser/2026/oktober/3/brand-malmo/', ...extra,
});

const state = { incidents: [] as Incident[], traffic: [] as Incident[], loading: false, isPremium: false, single: null as Incident | null, report: null as Incident | null };
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/components/Header', () => ({ default: () => null }));
vi.mock('@/hooks/useSEO', () => ({ useSEO: () => {} }));
vi.mock('@/hooks/usePoliceEvents', () => ({
  usePoliceEvents: () => ({ incidents: state.incidents, loading: state.loading }),
  fetchPoliceEvent: vi.fn(async () => state.single),
}));
vi.mock('@/hooks/useTrafikverketEvents', () => ({ useTrafikverketEvents: () => ({ incidents: state.traffic ?? [], loading: false }) }));
vi.mock('@/lib/reportEvents', async (original) => ({
  ...(await original<typeof import('@/lib/reportEvents')>()),
  fetchCommunityReport: vi.fn(async () => state.report),
}));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: state.isPremium, isLoggedIn: false }) }));

const { default: Handelse } = await import('./Handelse');
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/handelse/:id" element={<Handelse />} /></Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  Object.assign(state, { incidents: [event('e1', 'Malmö', 1), event('e2', 'Malmö', 3, { type: 'police', title: '03 oktober 08.00, Rån, Malmö' }), event('e3', 'Lund', 2)], loading: false, isPremium: false, single: null, report: null });
});

describe('event page', () => {
  it('opens a citizen report like an event: its photo, that a user reported it, and its comments', async () => {
    state.report = event('cr-2b1f6a52-1c3e-4c2a-9d1e-0a8b2c4d6e8f', 'Nacka', 1, {
      title: 'Bråk vid busshållplatsen', description: 'Två personer bråkar högljutt.', source: 'Medborgarrapport',
      originalType: 'Bråk', type: 'other', url: undefined, image_url: 'https://example.test/foto.jpg', eventId: 'e9',
    });
    renderAt('/handelse/cr-2b1f6a52-1c3e-4c2a-9d1e-0a8b2c4d6e8f');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bråk vid busshållplatsen' })).toBeInTheDocument();
    expect(screen.getByText('Medborgarrapport · Bråk')).toBeInTheDocument();
    expect(screen.getByText(/inte bekräftad av Polisen/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Polisens händelse' })).toHaveAttribute('href', '/handelse/e9');
    expect(screen.getByRole('img', { name: 'Bild från rapporten' })).toHaveAttribute('src', 'https://example.test/foto.jpg');
    expect(screen.getByText('Två personer bråkar högljutt.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Polisen\.se/ })).toBeNull();
  });

  it('asks to sign in for a citizen report it cannot show to a visitor without an account', async () => {
    renderAt('/handelse/cr-2b1f6a52-1c3e-4c2a-9d1e-0a8b2c4d6e8f');
    expect(await screen.findByText(/Logga in för att se den/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Logga in' })).toHaveAttribute('href', '/auth?next=%2Fhandelse%2Fcr-2b1f6a52-1c3e-4c2a-9d1e-0a8b2c4d6e8f');
  });

  it('shows an event from a notification at once, before the whole list has loaded', async () => {
    Object.assign(state, { incidents: [], loading: true, single: event('new1', 'Stockholm', 0, { title: '08 december 20.16, Misshandel, grov, Stockholm' }) });
    renderAt('/handelse/new1');
    expect(await screen.findByRole('heading', { level: 1, name: /Misshandel, grov, Stockholm/ })).toBeInTheDocument();
  });

  it('opens a Trafikverket disruption too, with its link and without the police parts', () => {
    state.traffic = [event('tv-SE_STA_TRISSID_1_123', 'Väg 686 vid Norrfjärden', 1, {
      type: 'trafikverket', title: 'Väg 686 — Vägen avstängd', description: 'Väg 686 vid Norrfjärden, i båda riktningar.',
      source: 'Trafikverket', originalType: 'Vägen avstängd', url: 'https://www.trafikverket.se/trafikinformation/',
    })];
    renderAt('/handelse/tv-SE_STA_TRISSID_1_123');
    expect(screen.getByRole('heading', { level: 1, name: /Väg 686/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Trafikverket\.se/ })).toHaveAttribute('href', 'https://www.trafikverket.se/trafikinformation/');
    expect(screen.queryByText('Händelsen visas inte')).toBeNull();
    state.traffic = [];
  });

  it('says a disruption that has ended is gone', () => {
    renderAt('/handelse/tv-gone');
    expect(screen.getByText(/Trafikstörningen är över/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Om Pro' })).toBeNull();
  });

  it('shows the event with its kommun, the map and sharing', async () => {
    renderAt('/handelse/e1');
    expect(screen.getByRole('heading', { level: 1, name: 'Brand, Malmö' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Malmö' })).toHaveAttribute('href', '/kommun/malmo');
    expect(screen.getByRole('link', { name: /Visa på kartan/ })).toHaveAttribute('href', '/karta?incident=e1');
    // The kommun at a glance, not a list of its other events: on to its page and to Brottsatlas
    expect(screen.getByRole('heading', { level: 2, name: 'Malmö' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Läget i Malmö/ })).toHaveAttribute('href', '/kommun/malmo');
    expect(screen.getByRole('link', { name: /Brottsatlas/ })).toHaveAttribute('href', '/brottsatlas?kommun=Malm%C3%B6');
    expect(screen.queryByRole('link', { name: /Rån, Malmö/ })).toBeNull();
    expect(screen.queryByText('Brand, Lund')).toBeNull();

    // Without a share sheet (as in this browser), our own menu opens
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    expect(screen.getByRole('button', { name: 'Dela som bild' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Dela$/ }));
    expect(await screen.findByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', expect.stringContaining('https://wa.me/?text='));
    expect(screen.getByRole('link', { name: /Mail/ })).toHaveAttribute('href', expect.stringContaining('mailto:'));
    fireEvent.click(screen.getByRole('button', { name: 'Kopiera länk' }));
    expect(await screen.findByText('Länken är kopierad')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/handelse/e1`);
  });

  it('shows free users the start of the description the server sends, and the rest with Pro', () => {
    state.incidents = [event('e1', 'Malmö', 1, { description: 'Brand i flerfamiljshus. Räddningstjänsten är på…', descriptionTruncated: true, descriptionHidden: ['om någon har gripits'] })];
    renderAt('/handelse/e1');
    expect(screen.getByText('Brand i flerfamiljshus. Räddningstjänsten är på…')).toBeInTheDocument();
    // What the rest tells, and a clear button to read on, with the free week while one is offered
    expect(screen.getByText('Hela texten berättar om någon har gripits.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Fortsätt läsa/ })).toHaveAttribute('href', '/prisplan');
    expect(screen.getByText(/Prova Pro gratis i 7 dagar/)).toBeInTheDocument();
    // Polisen's page holds the whole text, so it is not linked
    expect(screen.queryByRole('link', { name: /Polisen.se/ })).toBeNull();
  });

  it('says the description is with Pro when the server sends none', () => {
    state.incidents = [event('e1', 'Malmö', 1, { description: '' })];
    renderAt('/handelse/e1');
    expect(screen.getByText(/Polisens beskrivning av händelsen finns med Pro/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Läs mer med Pro/ })).toBeNull();
  });

  it('shows Pro the description', () => {
    state.isPremium = true;
    renderAt('/handelse/e1');
    expect(screen.getByText(/Brand i flerfamiljshus/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Polisen.se/ })).toHaveAttribute('href', 'https://polisen.se/aktuellt/handelser/2026/oktober/3/brand-malmo/');
  });

  it('explains when the event is not in the data, once the single fetch found nothing either', async () => {
    renderAt('/handelse/gammal');
    expect(await screen.findByText('Händelsen visas inte')).toBeInTheDocument();
    expect(screen.getByText(/utan Pro syns Polisens händelser efter 15 minuter/)).toBeInTheDocument();
  });
});
