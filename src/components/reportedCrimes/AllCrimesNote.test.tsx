import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({ pro: false, app: false }));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: state.pro, isLoggedIn: true }) }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => state.app }));

import AllCrimesNote from './AllCrimesNote';

const show = () => render(<MemoryRouter><AllCrimesNote /></MemoryRouter>);

describe('the line that the numbers are only the published events', () => {
  beforeEach(() => { Object.assign(state, { pro: false, app: false }); });

  it('points a visitor without Pro to all reported crimes', () => {
    show();
    expect(screen.getByText(/Bara en del av brotten/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Se alla anmälda brott/ })).toHaveAttribute('href', '/anmalda-brott');
  });

  it('opens all reported crimes for Pro', () => {
    state.pro = true;
    show();
    expect(screen.getByRole('link', { name: /Alla anmälda brott/ })).toHaveAttribute('href', '/anmalda-brott');
  });

  it('is never in the app', () => {
    state.app = true;
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });
});
