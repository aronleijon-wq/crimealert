// Apple Maps on the map page, on the website and in the iPhone app from 1.3 (MapKit JS): the same
// map as the Maps app, with the events as CrimeAlert's own pulsing dots (lib/mapMarkers), and
// Apple's callout with the event when one is tapped. The token comes
// from mapkit-token and is kept for its day. If anything fails, onUnavailable tells the map page
// to fall back to its own map (MapView), so the map is never empty.
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Incident } from '@/data/mockIncidents';
import { supabase } from '@/integrations/supabase/client';
import { cleanPoliceTitle } from '@/lib/feed';
import { eventPath } from '@/lib/share';
import { getJitteredPositions, hitRadii, isWithinDays, MARKER_PULSE_CSS, markerHtml, MAX_HIT_RADIUS, setHitArea, shouldIncidentPulse, touchPulseIds } from '@/lib/mapMarkers';
import { formatTimeAgo } from '@/lib/timeAgo';
import type { MyPosition } from '@/hooks/useMyLocation';
import { addMyDotStyles, MY_BLUE, MY_DOT_HTML, MY_DOT_SIZE } from '@/lib/myLocationDot';
import { mercator, type HeatArea, type HeatCell, type HeatTier } from '@/lib/heatmap';
import { HeatOverlay } from '@/lib/heatOverlay';

export type AppleMapType = 'standard' | 'satellite' | 'hybrid';

const SCRIPT = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.core.js';
const TOKEN_KEY = 'ca-mapkit-token';
const SWEDEN = { lat: 62.4, lng: 16.4, latSpan: 15, lngSpan: 22 };

// MapKit JS has no types of its own on npm; this is the part of it used here
/* eslint-disable @typescript-eslint/no-explicit-any */
type MapKit = any;
declare global {
  interface Window { mapkit?: MapKit; __caMapkitLoaded?: () => void }
}

interface CachedToken { token: string; expiresAt: number }

function cachedToken(now = Date.now()): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null') as CachedToken | null;
    // Kept until an hour before it ends
    return saved && saved.expiresAt - 60 * 60 * 1000 > now ? saved.token : null;
  } catch {
    return null;
  }
}

async function freshToken(): Promise<string> {
  const { data, error } = await supabase.functions.invoke<CachedToken>('mapkit-token', { method: 'GET' });
  if (error || !data?.token) throw new Error('Ingen kartnyckel');
  try { localStorage.setItem(TOKEN_KEY, JSON.stringify(data)); } catch { /* asked again next time */ }
  return data.token;
}

const forgetToken = () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* nothing kept */ } };

let loading: Promise<MapKit> | null = null;

/** Loads MapKit JS once, with the map and its markers */
function loadMapKit(): Promise<MapKit> {
  if (window.mapkit?.Map) return Promise.resolve(window.mapkit);
  if (loading) return loading;
  loading = new Promise<MapKit>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MapKit laddades inte')), 12000);
    window.__caMapkitLoaded = () => {
      clearTimeout(timer);
      const mapkit = window.mapkit;
      mapkit.init({
        authorizationCallback: (done: (token: string) => void) => {
          const token = cachedToken();
          if (token) done(token);
          else freshToken().then(done).catch(() => done(''));
        },
        language: 'sv',
      });
      resolve(mapkit);
    };
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.crossOrigin = 'anonymous';
    script.async = true;
    script.dataset.callback = '__caMapkitLoaded';
    script.dataset.libraries = 'map,annotations,overlays';
    script.onerror = () => { clearTimeout(timer); reject(new Error('MapKit laddades inte')); };
    document.head.appendChild(script);
  }).catch((error) => { loading = null; throw error; });
  return loading;
}

/** The pulse's animation, once for the page */
function addPulseStyles() {
  if (document.getElementById('ca-marker-pulse')) return;
  const style = document.createElement('style');
  style.id = 'ca-marker-pulse';
  style.textContent = MARKER_PULSE_CSS;
  document.head.appendChild(style);
}

/**
 * A marker MapKit can place without an offset: MapKit puts an element's bottom middle on its
 * spot, so the element is the top half of the dot, and the dot hangs out below it. The dot's
 * middle is then exactly on the spot at every zoom, and the callout opens above the dot.
 */
function centredOnSpot(html: string, size: number): HTMLElement {
  const box = document.createElement('div');
  box.style.cssText = `position:relative;width:${size}px;height:${size / 2}px;overflow:visible;`;
  const dot = document.createElement('div');
  dot.style.cssText = `position:absolute;left:0;top:0;width:${size}px;height:${size}px;`;
  dot.innerHTML = html;
  box.appendChild(dot);
  return box;
}

/** A region around a point, about as wide as the website map's zoom level shows */
const regionAt = (mapkit: MapKit, lat: number, lng: number, zoom: number) => {
  const span = (180 / 2 ** zoom) * 1.4;
  return new mapkit.CoordinateRegion(new mapkit.Coordinate(lat, lng), new mapkit.CoordinateSpan(span, span * 1.6));
};

/**
 * The part of the flat map the map's box shows, for the Värmekarta (lib/heatOverlay). Asked of
 * MapKit as where the box's corners are: its visibleMapRect leaves out the padding kept for the
 * buttons, and the heat drawn from it came out too far north, the more the further north.
 */
export function heatView(map: MapKit, box: HTMLElement | null) {
  if (!map || !box) return null;
  const at = box.getBoundingClientRect();
  const x0 = at.left + window.scrollX;
  const y0 = at.top + window.scrollY;
  try {
    const a = map.convertPointOnPageToCoordinate(new DOMPoint(x0, y0));
    const b = map.convertPointOnPageToCoordinate(new DOMPoint(x0 + at.width, y0 + at.height));
    const topLeft = mercator(a.latitude, a.longitude);
    const bottomRight = mercator(b.latitude, b.longitude);
    const width = bottomRight.x - topLeft.x;
    const height = bottomRight.y - topLeft.y;
    if (width > 0 && height > 0) return { x: topLeft.x, y: topLeft.y, width, height };
  } catch { /* the rect below */ }
  const rect = map.visibleMapRect;
  return rect ? { x: rect.origin.x, y: rect.origin.y, width: rect.size.width, height: rect.size.height } : null;
}

interface AppleMapProps {
  incidents: Incident[];
  selectedId: string | null;
  onSelectIncident: (id: string) => void;
  flyToLocation?: { lat: number; lng: number; zoom: number } | null;
  mapType: AppleMapType;
  onUnavailable: () => void;
  /** 'app': the iPhone app's full-screen map with its sheet; 'web': the website's map page, with Apple's zoom buttons */
  variant?: 'app' | 'web';
  /** Where the visitor is (the locate button), as a blue dot */
  myLocation?: MyPosition | null;
  /** The Värmekarta: the month's areas drawn as heat over the map (lib/heatOverlay), or null for none */
  heat?: HeatArea[] | null;
  /** The glow picked by a tap, by its first area, ringed */
  heatPicked?: string | null;
  /** The scale changes with the zoom; the legend shows it */
  onHeatTier?: (tier: HeatTier) => void;
  /** A tap on the heat: the glow there, or null beside them */
  onHeatPick?: (cell: HeatCell | null) => void;
}

const AppleMap = ({ incidents, selectedId, onSelectIncident, flyToLocation, mapType, onUnavailable, variant = 'app', myLocation = null, heat = null, heatPicked = null, onHeatTier, onHeatPick }: AppleMapProps) => {
  const navigate = useNavigate();
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapKit>(null);
  const kitRef = useRef<MapKit>(null);
  const markers = useRef(new Map<string, MapKit>());
  const me = useRef<{ dot: MapKit; ring: MapKit } | null>(null);
  /** Each marker can be tapped as far out as there is room for (lib/mapMarkers hitRadii), up to 44 px across */
  const updateHitAreas = useRef(() => {
    const map = mapRef.current;
    if (!map) return;
    const all = [...markers.current.values()].filter((m) => m.element);
    if (!all.length) return;
    const points = all.map((m) => map.convertCoordinateToPointOnPage(m.coordinate) as { x: number; y: number });
    const radii = hitRadii(points, all.map((m) => (m.data.size ?? 16) / 2), MAX_HIT_RADIUS.touch);
    all.forEach((m, i) => setHitArea(m.element as HTMLElement, radii[i]));
  });
  const heatLayer = useRef<HeatOverlay | null>(null);
  const handlers = useRef({ onSelectIncident, onUnavailable, navigate, onHeatTier, onHeatPick });
  handlers.current = { onSelectIncident, onUnavailable, navigate, onHeatTier, onHeatPick };
  const typeRef = useRef(mapType);
  typeRef.current = mapType;
  const applyType = (map: MapKit, mapkit: MapKit) => {
    const t = typeRef.current;
    map.mapType = t === 'satellite' ? mapkit.Map.MapTypes.Satellite : t === 'hybrid' ? mapkit.Map.MapTypes.Hybrid : mapkit.Map.MapTypes.Standard;
  };

  // The map itself, once
  useEffect(() => {
    let cancelled = false;
    const shown = markers.current;
    let map: MapKit = null;
    let kit: MapKit = null;
    const onError = (event: { status?: string }) => {
      // A token Apple refuses: forget it, and use the site's own map this time
      if (event?.status === 'Unauthorized' || event?.status === 'Too Many Requests') forgetToken();
      handlers.current.onUnavailable();
    };
    loadMapKit().then((mapkit) => {
      if (cancelled || !el.current) return;
      kit = mapkit;
      kitRef.current = mapkit;
      mapkit.addEventListener('error', onError);
      addPulseStyles();
      map = new mapkit.Map(el.current, {
        colorScheme: mapkit.Map.ColorSchemes.Dark,
        showsCompass: mapkit.FeatureVisibility.Hidden,
        showsScale: mapkit.FeatureVisibility.Hidden,
        showsMapTypeControl: false,
        showsZoomControl: variant === 'web',
        showsUserLocationControl: false,
        isRotationEnabled: false,
        // App: room for the search field above and the sheet below (MapChrome). Web: room for the status chips
        padding: variant === 'web' ? new mapkit.Padding(80, 8, 8, 8) : new mapkit.Padding(70, 8, 130, 8),
        region: new mapkit.CoordinateRegion(new mapkit.Coordinate(SWEDEN.lat, SWEDEN.lng), new mapkit.CoordinateSpan(SWEDEN.latSpan, SWEDEN.lngSpan)),
      });
      mapRef.current = map;
      applyType(map, mapkit);
      // While the map moves, the pulses and shadows stand still, so the dots can keep up with
      // the map instead of trailing behind it (MapKit moves every marker each frame)
      map.addEventListener('region-change-start', () => {
        el.current?.classList.add('ca-map-moving');
        heatLayer.current?.moveStart();
      });
      map.addEventListener('region-change-end', () => {
        el.current?.classList.remove('ca-map-moving');
        heatLayer.current?.moveEnd();
        updateHitAreas.current();
      });
      // A tap on the Värmekarta picks the glow there
      map.addEventListener('single-tap', (event: { pointOnPage?: { x: number; y: number } }) => {
        const layer = heatLayer.current;
        const box = el.current?.getBoundingClientRect();
        if (!layer || !box || !event.pointOnPage) return;
        handlers.current.onHeatPick?.(layer.pick(event.pointOnPage.x - box.left - window.scrollX, event.pointOnPage.y - box.top - window.scrollY));
      });
      map.addEventListener('select', (event: { annotation?: MapKit }) => {
        const id = event.annotation?.data?.id;
        if (id) handlers.current.onSelectIncident(id);
      });
    }).catch(() => { if (!cancelled) handlers.current.onUnavailable(); });
    return () => {
      cancelled = true;
      kit?.removeEventListener('error', onError);
      heatLayer.current?.destroy();
      heatLayer.current = null;
      map?.destroy();
      mapRef.current = null;
      me.current = null;
      shown.clear();
    };
  // A page has one kind of map; only if that changed would it be made again
  }, [variant]);

  useEffect(() => {
    if (mapRef.current && kitRef.current) applyType(mapRef.current, kitRef.current);
  }, [mapType]);

  // The events as markers: only those that came or went are added or taken away
  useEffect(() => {
    const sync = () => {
      const map = mapRef.current;
      const mapkit = kitRef.current;
      if (!map || !mapkit) return false;
      // As on the website: the last seven days, crowded events spread a little apart, and on a
      // phone only the newest few pulse (every pulse is redrawn each frame while panning)
      const recent = incidents.filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lng) && isWithinDays(i.time, 7));
      const positions = getJitteredPositions(recent);
      // A computer has room for every new event to pulse, and the smaller dots, as on the website
      const touch = variant === 'app' || ('ontouchstart' in window || navigator.maxTouchPoints > 0);
      const pulsing = touch ? touchPulseIds(recent) : null;
      const wanted = new Map(recent.map((incident, index) => [incident.id, { incident, position: positions[index], pulse: pulsing ? pulsing.has(incident.id) : shouldIncidentPulse(incident) }]));
      const gone: MapKit[] = [];
      for (const [id, marker] of markers.current) {
        // An event that has stopped (or started) pulsing is drawn again
        if (!wanted.has(id) || wanted.get(id)!.pulse !== marker.data.pulse) { gone.push(marker); markers.current.delete(id); }
      }
      if (gone.length) map.removeAnnotations(gone);
      const added: MapKit[] = [];
      for (const [id, { incident, position, pulse }] of wanted) {
        if (markers.current.has(id)) continue;
        const community = incident.source === 'Medborgarrapport';
        const { html, size } = markerHtml(incident, touch, pulse);
        const marker = new mapkit.Annotation(new mapkit.Coordinate(position.lat, position.lng), () => centredOnSpot(html, size), {
          // MapKit puts an element's bottom middle on the spot, and that is the dot's middle here
          // (centredOnSpot), so no offset is needed: an offset that pointed the wrong way kept the
          // dots on the spot only when zoomed in, and they drifted off it when zoomed out
          size: { width: size, height: size / 2 },
          // No drop-in: a marker drawn again (an event that stops pulsing) stays where it is
          animates: false,
          displayPriority: mapkit.Annotation.DisplayPriority?.Required ?? 1000,
          title: cleanPoliceTitle(incident.title),
          subtitle: [incident.area, formatTimeAgo(incident.time)].filter(Boolean).join(' · '),
          data: { id, pulse, size },
          // An event opens on its own page, a citizen report too (pages/Handelse)
          callout: {
            calloutRightAccessoryForAnnotation: () => {
              const button = document.createElement('button');
              button.type = 'button';
              button.setAttribute('aria-label', community ? 'Öppna rapporten' : 'Öppna händelsen');
              button.textContent = '›';
              button.style.cssText = 'font: 600 26px -apple-system, system-ui; color: #ff453a; background: none; border: 0; padding: 0 4px 2px 10px; line-height: 1;';
              button.addEventListener('click', () => handlers.current.navigate(eventPath(id)));
              return button;
            },
          },
        });
        markers.current.set(id, marker);
        added.push(marker);
      }
      if (added.length) map.addAnnotations(added);
      // After MapKit has drawn the new markers
      requestAnimationFrame(() => updateHitAreas.current());
      return true;
    };
    if (sync()) return;
    // Until MapKit has loaded, try again shortly
    const timer = setInterval(() => { if (sync()) clearInterval(timer); }, 300);
    return () => clearInterval(timer);
  }, [incidents, variant]);

  // An event picked in the sheet: fly there and open its callout
  useEffect(() => {
    const map = mapRef.current;
    const mapkit = kitRef.current;
    if (!map || !mapkit || !selectedId) return;
    const marker = markers.current.get(selectedId);
    if (!marker) return;
    map.setRegionAnimated(regionAt(mapkit, marker.coordinate.latitude, marker.coordinate.longitude, 14), true);
    setTimeout(() => { if (mapRef.current === map) map.selectedAnnotation = marker; }, 450);
  }, [selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    const mapkit = kitRef.current;
    if (!map || !mapkit || !flyToLocation) return;
    map.setRegionAnimated(regionAt(mapkit, flyToLocation.lat, flyToLocation.lng, flyToLocation.zoom), true);
  }, [flyToLocation]);

  // The blue dot for where you are, and how sure the phone is as a faint ring in metres
  useEffect(() => {
    const place = () => {
      const map = mapRef.current;
      const mapkit = kitRef.current;
      if (!map || !mapkit) return false;
      if (!myLocation) {
        if (me.current) {
          map.removeAnnotation(me.current.dot);
          if (me.current.ring) map.removeOverlay(me.current.ring);
          me.current = null;
        }
        return true;
      }
      const at = new mapkit.Coordinate(myLocation.lat, myLocation.lng);
      if (!me.current) {
        addMyDotStyles();
        const dot = new mapkit.Annotation(at, () => centredOnSpot(MY_DOT_HTML, MY_DOT_SIZE), { size: { width: MY_DOT_SIZE, height: MY_DOT_SIZE / 2 }, animates: false, enabled: false, displayPriority: mapkit.Annotation.DisplayPriority?.Required ?? 1000 });
        // Overlays may be missing if MapKit was loaded without them; the dot shows either way
        const ring = mapkit.CircleOverlay ? new mapkit.CircleOverlay(at, myLocation.accuracy, {
          style: new mapkit.Style({ fillColor: MY_BLUE, fillOpacity: 0.12, strokeColor: MY_BLUE, strokeOpacity: 0.35, lineWidth: 1 }),
          enabled: false,
        }) : null;
        if (ring) map.addOverlay(ring);
        map.addAnnotation(dot);
        me.current = { dot, ring };
      } else {
        me.current.dot.coordinate = at;
        if (me.current.ring) { me.current.ring.coordinate = at; me.current.ring.radius = myLocation.accuracy; }
      }
      return true;
    };
    if (place()) return;
    const timer = setInterval(() => { if (place()) clearInterval(timer); }, 300);
    return () => clearInterval(timer);
  }, [myLocation]);

  // The Värmekarta: made when it is first shown, gone when it is closed
  useEffect(() => {
    const show = () => {
      const map = mapRef.current;
      if (!map || !el.current) return false;
      if (!heat) {
        heatLayer.current?.destroy();
        heatLayer.current = null;
        return true;
      }
      heatLayer.current ??= new HeatOverlay(el.current, () => heatView(mapRef.current, el.current), (tier) => handlers.current.onHeatTier?.(tier));
      heatLayer.current.setAreas(heat);
      return true;
    };
    if (show()) return;
    const timer = setInterval(() => { if (show()) clearInterval(timer); }, 300);
    return () => clearInterval(timer);
  }, [heat]);

  useEffect(() => {
    const set = () => {
      if (!heatLayer.current) return !heat;
      heatLayer.current.setPicked(heatPicked);
      return true;
    };
    if (set()) return;
    const timer = setInterval(() => { if (set()) clearInterval(timer); }, 300);
    return () => clearInterval(timer);
  }, [heatPicked, heat]);

  // --pulse-scale: how far the pulse reaches, as on the website's map at a town's zoom
  return <div ref={el} className="absolute inset-0 overflow-hidden bg-[#1c1c1e]" style={{ ['--pulse-scale' as string]: '3' }} aria-label="Karta" role="application" />;
};

export default AppleMap;
