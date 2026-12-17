import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Incident } from '@/data/mockIncidents';

// Safari has DOMPoint, jsdom doesn't
if (typeof DOMPoint === 'undefined') vi.stubGlobal('DOMPoint', class { constructor(public x = 0, public y = 0) {} });

vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: vi.fn() } } }));

// The Värmekarta's drawing is tested on its own (lib/heatmap); here only how the map drives it
const overlays: FakeOverlay[] = [];
class FakeOverlay {
  calls: string[] = [];
  areas: unknown[] = [];
  picked: string | null = null;
  constructor(public parent: HTMLElement, public view: () => unknown) { overlays.push(this); }
  setAreas(a: unknown[]) { this.areas = a; }
  setPicked(d: string | null) { this.picked = d; }
  moveStart() { this.calls.push('start'); }
  moveEnd() { this.calls.push('end'); }
  pick(x: number, y: number) { return { x, y, reports: 12, desos: ['0180C1010'] }; }
  destroy() { this.calls.push('destroy'); }
}
vi.mock('@/lib/heatOverlay', () => ({ HeatOverlay: FakeOverlay }));

/** Enough of MapKit JS to see what the map is given */
function fakeMapKit() {
  const state = { maps: [] as FakeMap[], errorListeners: [] as ((e: { status: string }) => void)[] };
  class FakeMap {
    annotations: unknown[] = [];
    listeners: Record<string, (e: unknown) => void> = {};
    mapType = 'standard';
    selectedAnnotation: unknown = null;
    region: unknown = null;
    constructor(public el: HTMLElement, public options: Record<string, unknown>) { state.maps.push(this); }
    addAnnotations(a: unknown[]) { this.annotations.push(...a); }
    removeAnnotations(a: unknown[]) { this.annotations = this.annotations.filter((x) => !a.includes(x)); }
    addEventListener(name: string, fn: (e: unknown) => void) { this.listeners[name] = fn; }
    visibleMapRect = { origin: { x: 0.5, y: 0.3 }, size: { width: 0.01, height: 0.02 } };
    // The box's corners: top left at Stockholm, bottom right a little south-east
    corner = 0;
    convertPointOnPageToCoordinate() { return this.corner++ % 2 === 0 ? { latitude: 59.4, longitude: 18 } : { latitude: 59.2, longitude: 18.3 }; }
    setRegionAnimated(region: unknown) { this.region = region; }
    destroy() {}
  }
  class Annotation {
    static DisplayPriority = { Required: 'required' };
    constructor(public coordinate: { latitude: number; longitude: number }, public factory: () => HTMLElement, public options: Record<string, unknown>) {}
    get data() { return this.options.data as { id: string; pulse: boolean }; }
  }
  const mapkit = {
    Map: Object.assign(FakeMap, { ColorSchemes: { Dark: 'dark' }, MapTypes: { Standard: 'standard', Satellite: 'satellite', Hybrid: 'hybrid' } }),
    FeatureVisibility: { Adaptive: 'adaptive', Hidden: 'hidden' },
    Annotation,
    Coordinate: class { constructor(public latitude: number, public longitude: number) {} },
    CoordinateSpan: class { constructor(public latitudeDelta: number, public longitudeDelta: number) {} },
    CoordinateRegion: class { constructor(public center: unknown, public span: unknown) {} },
    Padding: class { constructor(...v: number[]) { Object.assign(this, { v }); } },
    addEventListener: (_: string, fn: (e: { status: string }) => void) => state.errorListeners.push(fn),
    removeEventListener: () => {},
  };
  return { mapkit, state };
}

const event = (id: string, extra: Partial<Incident> = {}): Incident => ({
  id, type: 'fire', title: '07 november 12.00, Brand, Malmö', description: '', lat: 55.6, lng: 13, area: 'Malmö', time: new Date().toISOString(),
  status: 'active', risk: 'high', source: 'Polisen.se', ...extra,
});

const { default: AppleMap } = await import('./AppleMap');
const { mercator } = await import('@/lib/heatmap');

afterEach(() => { delete (window as { mapkit?: unknown }).mapkit; });


describe('Apple Maps in the app', () => {
  it('shows the events as Apple markers, and only changes those that came or went', async () => {
    const { mapkit, state } = fakeMapKit();
    window.mapkit = mapkit;
    const onSelect = vi.fn();
    // Older than a week: not on the map, as on the website
    const old = event('old', { time: new Date(Date.now() - 9 * 86400000).toISOString() });
    const props = { selectedId: null, onSelectIncident: onSelect, flyToLocation: null, mapType: 'standard' as const, onUnavailable: vi.fn() };
    const { rerender } = render(<MemoryRouter><AppleMap incidents={[event('a'), event('b', { type: 'police' }), old]} {...props} /></MemoryRouter>);
    await waitFor(() => expect(state.maps[0]?.annotations).toHaveLength(2));
    const map = state.maps[0];
    const first = map.annotations[0] as { options: Record<string, unknown>; factory: () => HTMLElement };
    // The website's own dots, the newest pulsing, every one shown however crowded
    expect(first.options).toMatchObject({ title: 'Brand, Malmö', displayPriority: 'required', data: { id: 'a', pulse: true } });
    expect(first.factory().innerHTML).toContain('marker-pulse');
    // MapKit puts the element's bottom middle on the spot: that is the dot's middle, with no
    // offset that could point the wrong way and let the dots drift when zoomed out
    const box = first.factory();
    const dot = box.firstElementChild as HTMLElement;
    const size = (first.options.data as { size: number }).size;
    expect(first.options.anchorOffset).toBeUndefined();
    expect(first.options).toMatchObject({ animates: false, size: { width: size, height: size / 2 } });
    expect([box.style.width, box.style.height]).toEqual([`${size}px`, `${size / 2}px`]);
    expect([dot.style.top, dot.style.height]).toEqual(['0px', `${size}px`]);
    expect(document.getElementById('ca-marker-pulse')?.textContent).toContain('@keyframes marker-pulse-anim');
    expect(map.options).toMatchObject({ colorScheme: 'dark', showsZoomControl: false });

    rerender(<MemoryRouter><AppleMap incidents={[event('b', { type: 'police' }), event('c')]} {...props} mapType="hybrid" /></MemoryRouter>);
    await waitFor(() => expect((map.annotations as { data: { id: string } }[]).map((a) => a.data.id).sort()).toEqual(['b', 'c']));
    expect(map.mapType).toBe('hybrid');

    // While the map moves, the pulses rest so the dots keep up with it
    map.listeners['region-change-start']({});
    expect(map.el.classList.contains('ca-map-moving')).toBe(true);
    map.listeners['region-change-end']({});
    expect(map.el.classList.contains('ca-map-moving')).toBe(false);

    map.listeners.select({ annotation: map.annotations[0] });
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('gives way to the site’s own map when Apple refuses the token', async () => {
    const { mapkit, state } = fakeMapKit();
    window.mapkit = mapkit;
    const onUnavailable = vi.fn();
    render(<MemoryRouter><AppleMap incidents={[]} selectedId={null} onSelectIncident={vi.fn()} mapType="standard" onUnavailable={onUnavailable} /></MemoryRouter>);
    await waitFor(() => expect(state.errorListeners.length).toBeGreaterThan(0));
    state.errorListeners[0]({ status: 'Unauthorized' });
    expect(onUnavailable).toHaveBeenCalled();
  });

  it('shows Apple zoom buttons on the website map, but not in the app', async () => {
    const { mapkit, state } = fakeMapKit();
    window.mapkit = mapkit;
    const props = { incidents: [], selectedId: null, onSelectIncident: vi.fn(), mapType: 'standard' as const, onUnavailable: vi.fn() };
    render(<MemoryRouter><AppleMap {...props} variant="web" /></MemoryRouter>);
    render(<MemoryRouter><AppleMap {...props} /></MemoryRouter>);
    await waitFor(() => expect(state.maps).toHaveLength(2));
    expect(state.maps[0].options.showsZoomControl).toBe(true);
    expect(state.maps[1].options.showsZoomControl).toBe(false);
  });

  it('draws the Värmekarta over the map, moves it with the map and picks a glow by a tap', async () => {
    const { mapkit, state } = fakeMapKit();
    window.mapkit = mapkit;
    const onHeatPick = vi.fn();
    const areas = [{ deso: '0180C1010', lat: 59.3, lng: 18, x: 0.55, y: 0.29, reports: 12 }];
    const props = { incidents: [], selectedId: null, onSelectIncident: vi.fn(), mapType: 'standard' as const, onUnavailable: vi.fn(), onHeatPick };
    const { rerender } = render(<MemoryRouter><AppleMap {...props} heat={areas} /></MemoryRouter>);
    await waitFor(() => expect(overlays).toHaveLength(1));
    const layer = overlays[0];
    const map = state.maps[0];
    expect(layer.parent).toBe(map.el);
    expect(layer.areas).toBe(areas);
    // Where MapKit says the box's corners are, not its visibleMapRect, which leaves out the padding
    const view = layer.view() as { x: number; y: number; width: number; height: number };
    expect(view.x).toBeCloseTo(mercator(59.4, 18).x, 9);
    expect(view.y).toBeCloseTo(mercator(59.4, 18).y, 9);
    expect(view.x + view.width).toBeCloseTo(mercator(59.2, 18.3).x, 9);
    expect(view.y + view.height).toBeCloseTo(mercator(59.2, 18.3).y, 9);

    map.listeners['region-change-start']({});
    map.listeners['region-change-end']({});
    expect(layer.calls).toEqual(['start', 'end']);

    map.listeners['single-tap']({ pointOnPage: { x: 40, y: 60 } });
    expect(onHeatPick).toHaveBeenCalledWith(expect.objectContaining({ reports: 12, desos: ['0180C1010'] }));
    rerender(<MemoryRouter><AppleMap {...props} heat={areas} heatPicked="0180C1010" /></MemoryRouter>);
    await waitFor(() => expect(layer.picked).toBe('0180C1010'));

    // Back to the events: the heat is gone
    rerender(<MemoryRouter><AppleMap {...props} heat={null} /></MemoryRouter>);
    await waitFor(() => expect(layer.calls).toContain('destroy'));
  });
});
