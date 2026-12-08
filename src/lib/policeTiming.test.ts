import { describe, expect, it } from 'vitest';
import { eventKinds, eventsIn, eventTiming, notableEvents } from './policeTiming';

const ev = (happened: string, category = 'Brand', area: string | null = 'Malmö', title = `${category}, Malmö`, has_time = true) => ({ happened, has_time, category, area, title });

describe('policeTiming', () => {
  it('keeps the kommun\'s own events, not the län\'s or another kommun\'s', () => {
    const rows = [ev('2026-11-02T10:00:00'), ev('2026-11-02T10:00:00', 'Stöld', 'Skåne län', 'Stöld, Skåne län'), ev('2026-11-02T10:00:00', 'Rån', 'Lund', 'Rån, Lund'),
      ev('2026-11-02T10:00:00', 'Brand', null, 'Brand, Malmö')];
    expect(eventsIn('Malmö', rows)).toHaveLength(2);
  });

  it('tells when in the day and week events happen, from the titles\' times only', () => {
    // 20 events on Saturday 7 November at 23, 10 on Monday 2 November at 12, 5 without a time
    const rows = [
      ...Array.from({ length: 20 }, () => ev('2026-11-07T23:00:00')),
      ...Array.from({ length: 10 }, () => ev('2026-11-02T12:00:00')),
      ...Array.from({ length: 5 }, () => ev('2026-11-03T08:00:00', 'Brand', 'Malmö', 'Brand, Malmö', false)),
    ];
    const t = eventTiming(rows)!;
    expect(t.events).toBe(35);
    expect(t.timed).toBe(30);
    expect(t.night).toBe(67);
    expect(t.weekend).toBe(67);
    expect(t.busiestWeekday).toBe(5);
    expect(t.busiest.share).toBe(67);
    expect(eventTiming(rows.slice(0, 10))).toBeNull();
  });

  it('names the serious events and the most common kinds', () => {
    const rows = [ev('2026-11-02T10:00:00', 'Skottlossning'), ev('2026-11-05T10:00:00', 'Rån väpnat'), ev('2026-11-03T10:00:00', 'Brand'), ev('2026-11-04T10:00:00', 'Brand')];
    expect(notableEvents(rows).map((e) => e.category)).toEqual(['Rån väpnat', 'Skottlossning']);
    expect(eventKinds(rows)[0]).toEqual({ category: 'Brand', count: 2 });
  });
});
