// The named places (lib/textPlace) worked out away from the page: reading the 600 kB of districts
// and searching them takes a phone a few hundred milliseconds, which would otherwise freeze the
// page (taps, scrolling) while it first shows. The page sends the events and gets back, for each,
// the place its text names or null (lib/placeEvents).
import districts from '@/data/districts.json';
import { placeFromText, type Districts, type PlaceInput } from './textPlace';

const data = districts as unknown as Districts;

self.onmessage = (e: MessageEvent<{ id: number; events: PlaceInput[] }>) => {
  const { id, events } = e.data;
  const places = events.map((ev) => {
    try { return placeFromText(ev, data); } catch { return null; }
  });
  (self as unknown as Worker).postMessage({ id, places });
};
