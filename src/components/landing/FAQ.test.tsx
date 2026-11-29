import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FAQ from './FAQ';
import { FAQ_ITEMS } from './faqItems';

const QUESTIONS_BEFORE_SHOW_MORE = 5;

describe('the FAQ list', () => {
  it('shows only the first questions and hides the rest behind "Visa fler"', () => {
    render(<MemoryRouter><FAQ /></MemoryRouter>);

    for (const { q } of FAQ_ITEMS.slice(0, QUESTIONS_BEFORE_SHOW_MORE)) {
      expect(screen.getByText(q)).toBeInTheDocument();
    }
    for (const { q } of FAQ_ITEMS.slice(QUESTIONS_BEFORE_SHOW_MORE)) {
      expect(screen.queryByText(q)).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Visa fler' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the remaining questions on "Visa fler" and closes them again on "Visa färre"', () => {
    render(<MemoryRouter><FAQ /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Visa fler' }));

    const open = screen.getByRole('button', { name: 'Visa färre' });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    for (const { q } of FAQ_ITEMS) {
      expect(screen.getByText(q)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Visa färre' }));

    expect(screen.getByRole('button', { name: 'Visa fler' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(FAQ_ITEMS[QUESTIONS_BEFORE_SHOW_MORE].q)).toBeNull();
  });

  it('keeps every question in the structured data, also the hidden ones', () => {
    const { container } = render(<MemoryRouter><FAQ /></MemoryRouter>);
    const data = JSON.parse(container.querySelector('#vanliga-fragor script[type="application/ld+json"]')!.textContent!);
    expect(data.mainEntity.map((q: { name: string }) => q.name)).toEqual(FAQ_ITEMS.map(({ q }) => q));
  });
});
