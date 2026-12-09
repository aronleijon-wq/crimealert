import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = vi.hoisted(() => ({ pro: false, app: false }));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: state.pro, isLoggedIn: true }) }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => state.app }));

import AllCrimesNote from './AllCrimesNote';

const show = () => render(<MemoryRouter><AllCrimesNote /></MemoryRouter>);

describe('the note that the statistics are only the published events', () => {
  beforeEach(() => { Object.assign(state, { pro: false, app: false }); localStorage.clear(); });

  it('points a visitor without Pro to all reported crimes', () => {
    show();
    expect(screen.getByText('Det här är bara en del av brotten')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Se alla anmälda brott/ })).toHaveAttribute('href', '/djupanalys');
  });

  it('opens Djupanalys for Pro', () => {
    state.pro = true;
    show();
    expect(screen.getByRole('link', { name: /Öppna Djupanalys/ })).toHaveAttribute('href', '/djupanalys');
  });

  it('stays away once closed, and is never in the app', () => {
    const first = show();
    fireEvent.click(screen.getByRole('button', { name: 'Stäng' }));
    expect(screen.queryByText('Det här är bara en del av brotten')).toBeNull();
    first.unmount();
    show();
    expect(screen.queryByText('Det här är bara en del av brotten')).toBeNull();
    localStorage.clear();
    state.app = true;
    const { container } = render(<MemoryRouter><AllCrimesNote /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });
});
