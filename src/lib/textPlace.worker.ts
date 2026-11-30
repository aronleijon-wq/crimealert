// The named places (lib/textPlace) worked out away from the page: reading the 600 kB of districts
// and searching them takes a phone a few hundred milliseconds, which would otherwise freeze the
// page (taps, scrolling) while it first shows. The page sends the events and gets back, for each,
// the place its text names or null (lib/placeEvents).
import districts from '@/data/districts.json';
import { areaOf, placeFromText, type Districts, type PlaceInput } from './textPlace';

const data = districts as unknown as Districts;

// Two questions: where each event goes (placeEvents), or which area of a kommun each is in (areaNames)
self.onmessage = (e: MessageEvent<{ id: number; events: PlaceInput[]; kommun?: string }>) => {
  const { id, events, kommun } = e.data;
  const places = kommun
    ? events.map((ev) => { try { return areaOf(ev, kommun, data); } catch { return null; } })
    : events.map((ev) => { try { return placeFromText(ev, data); } catch { return null; } });
  (self as unknown as Worker).postMessage({ id, places });
};
