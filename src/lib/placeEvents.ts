// Moves each event to the place its text names (lib/textPlace), away from the page where it can:
// in a worker (textPlace.worker), so the page stays smooth while the districts are read. Where
// workers can't be used (tests, very old browsers) it is done here, as before.
import { loadDistricts, placeFromText, type PlaceInput } from './textPlace';

type Place = { lat: number; lng: number } | null;

let worker: Worker | null | undefined;
let nextId = 0;
const waiting = new Map<number, (places: Place[] | null) => void>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === 'undefined') return (worker = null);
    worker = new Worker(new URL('./textPlace.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; places: Place[] }>) => {
      waiting.get(e.data.id)?.(e.data.places);
      waiting.delete(e.data.id);
    };
    // A worker that fails (couldn't load): every request waiting is done on the page instead
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      waiting.forEach((done) => done(null));
      waiting.clear();
    };
  } catch {
    worker = null;
  }
  return worker;
}

async function onPage(events: PlaceInput[]): Promise<Place[] | null> {
  const data = await loadDistricts().catch(() => null);
  if (!data) return null;
  return events.map((ev) => placeFromText(ev, data));
}

/** Starts the worker reading the districts, so it is ready when the events arrive */
export const warmPlaceEvents = () => { getWorker(); };

/** For each event, the place its text names, or null; null for all when the districts can't be read */
export async function placeEvents(events: PlaceInput[]): Promise<Place[] | null> {
  if (!events.length) return [];
  const w = getWorker();
  if (!w) return onPage(events);
  const id = ++nextId;
  const fromWorker = await new Promise<Place[] | null>((resolve) => {
    waiting.set(id, resolve);
    // Only the fields the search reads
    w.postMessage({ id, events: events.map(({ id: eid, title, area, description, lat, lng, originalType, locationPrecision }) => ({ id: eid, title, area, description, lat, lng, originalType, locationPrecision })) });
  });
  return fromWorker ?? onPage(events);
}
