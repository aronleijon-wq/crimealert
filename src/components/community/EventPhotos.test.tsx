import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Incident } from '@/data/mockIncidents';
import EventPhotos from './EventPhotos';

const photo = (n: number): Incident => ({
  id: `cr-${n}`, type: 'other', title: `Rapport ${n}`, description: `Från platsen ${n}`, lat: 59.3, lng: 18, area: 'Solna',
  time: new Date(Date.now() - n * 60_000).toISOString(), status: 'active', risk: 'low', source: 'Medborgarrapport', image_url: `https://x.test/${n}.jpg`,
});
const show = (photos: Incident[], addTo: string | null = null) => render(<MemoryRouter><EventPhotos photos={photos} addTo={addTo} /></MemoryRouter>);

describe('photos from the spot', () => {
  it('shows nothing without photos', () => {
    const { container } = show([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('counts them, shows the newest large and offers to add one', () => {
    show([photo(3), photo(2), photo(1)], '/rapportera?handelse=pol-1');
    expect(screen.getByRole('heading', { name: '3 foton från platsen' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Lägg till foto/ })).toHaveAttribute('href', '/rapportera?handelse=pol-1');
    expect(screen.getAllByRole('button', { name: /^Visa foto \d/ })).toHaveLength(2);
  });

  it('opens full screen and steps through them', () => {
    show([photo(2), photo(1)]);
    fireEvent.click(screen.getByRole('button', { name: 'Visa fotot i helskärm' }));
    const viewer = screen.getByRole('dialog', { name: 'Foton från platsen' });
    expect(within(viewer).getByText('1 av 2')).toBeInTheDocument();
    expect(within(viewer).getByText(/Från platsen 1/)).toBeInTheDocument();
    fireEvent.click(within(viewer).getByRole('button', { name: 'Nästa foto' }));
    expect(within(viewer).getByText('2 av 2')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
