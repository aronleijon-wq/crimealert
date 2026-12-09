import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/components/Header', () => ({ default: () => null }));
const { default: Avregistrerad } = await import('./Avregistrerad');

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><Avregistrerad /></MemoryRouter>);

describe('the page after "Avregistrera dig"', () => {
  it('says the e-mails have stopped, with the way back', () => {
    renderAt('/avregistrerad');
    expect(screen.getByRole('heading', { name: 'Du är avregistrerad' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Till CrimeAlert' })).toHaveAttribute('href', '/karta');
  });

  it('says when the link was not valid', () => {
    renderAt('/avregistrerad?fel=1');
    expect(screen.getByRole('heading', { name: 'Länken fungerar inte' })).toBeInTheDocument();
    expect(screen.getByText(/kontakt@crimealert.se/)).toBeInTheDocument();
  });
});
