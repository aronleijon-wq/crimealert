import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import EventViewsPanel, { type EventViewRow } from './EventViewsPanel';

const rows: EventViewRow[] = [
  {
    incident_id: '612345', views: 2738, title: '7 december 21.10, Skottlossning, Malmö', area: 'Malmö', time: '2026-12-07T20:10:00Z', category: 'Skottlossning',
    sources: [{ source: 'meta', views: 2100 }, { source: 'google', views: 400 }, { source: 'app', views: 200 }, { source: 'direkt', views: 38 }],
  },
  { incident_id: 'tv-99', views: 12, title: null, area: null, time: null, category: null, sources: [{ source: 'sajten', views: 12 }] },
];

const renderPanel = () => render(<MemoryRouter><EventViewsPanel /></MemoryRouter>);

describe('EventViewsPanel', () => {
  beforeEach(() => rpc.mockReset());

  it('lists the most opened events with their place and the top three sources', async () => {
    rpc.mockResolvedValue({ data: rows, error: null });
    renderPanel();
    const first = await screen.findByRole('link', { name: 'Skottlossning, Malmö' });
    expect(first).toHaveAttribute('href', '/handelse/612345');
    expect(screen.getByText('2738')).toBeInTheDocument();
    expect(screen.getByText(/Meta \(Facebook, Instagram\) 2100, Google 400, Appen 200$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Trafikstörning' })).toBeInTheDocument();
    expect(screen.getByText('Från sajten 12')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('top_event_views', { _days: 1, _limit: 20 });
  });

  it('changes the period', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    renderPanel();
    expect(await screen.findByText('Inga öppnade händelser räknade under perioden än.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '7 dagar' }));
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith('top_event_views', { _days: 7, _limit: 20 }));
  });

  it('says to run the migration when the function is missing', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not found' } });
    renderPanel();
    expect(await screen.findByText(/Kör databasmigreringen för mest lästa händelser/)).toBeInTheDocument();
  });
});
