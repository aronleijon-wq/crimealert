import { describe, expect, it } from 'vitest';
import { ILLUSTRATIONS, illustrationFocus, illustrationFor, illustrationKeys, inDaylight } from './eventIllustration';

const ev = (originalType: string, description = '', type = 'police') => ({ type, originalType, title: `22 november 02.14, ${originalType}, Stockholm`, description });

describe('illustrationKeys', () => {
  it('picks the picture from the kind of event and the words in its text', () => {
    expect(illustrationKeys(ev('Brand', 'Brand i lägenhet på tredje våningen.', 'fire'))[0]).toBe('brand-lagenhet');
    expect(illustrationKeys(ev('Brand', 'En personbil brinner på en parkering.', 'fire'))[0]).toBe('brand-bil');
    expect(illustrationKeys(ev('Brand', 'Brand i villa i Bromma.', 'fire'))[0]).toBe('brand-villa');
    expect(illustrationKeys(ev('Trafikolycka, vilt', 'Kollision med älg.'))[0]).toBe('trafik-vilt');
    expect(illustrationKeys(ev('Trafikolycka', 'Två bilar har kolliderat på E4 norr om Uppsala.'))[0]).toBe('trafik-motorvag');
    expect(illustrationKeys(ev('Trafikolycka', 'Kollision i en korsning i centrum.'))[0]).toBe('trafik-stad');
    expect(illustrationKeys(ev('Inbrott', 'Inbrott i en villa under natten.'))[0]).toBe('inbrott-villa');
    expect(illustrationKeys(ev('Rån', 'Rån mot en butik.'))[0]).toBe('ran');
    expect(illustrationKeys(ev('Rattfylleri'))).toEqual(['rattfylleri', 'trafikkontroll', 'polisinsats']);
    expect(illustrationKeys(ev('Trafikkontroll'))[0]).toBe('trafikkontroll');
    expect(illustrationKeys(ev('Sammanfattning natt'))[0]).toBe('natt');
  });
});

describe('illustrationFor', () => {
  const available = { 'brand-lagenhet': '/a.jpg', 'trafik-stad': '/b.jpg', 'inbrott-villa': '/c.jpg' };

  it('uses the picture made for the event when there is one', () => {
    expect(illustrationFor(ev('Brand', 'Brand i lägenhet.', 'fire'), available)).toBe('/a.jpg');
  });

  it('falls back to a picture of the same kind, and shows none for a kind without pictures', () => {
    expect(illustrationFor(ev('Brand', 'En bil brinner.', 'fire'), available)).toBe('/a.jpg');
    expect(illustrationFor(ev('Trafikolycka', 'Kollision på E4.'), available)).toBe('/b.jpg');
    expect(illustrationFor(ev('Inbrott', 'Inbrott i källarförråd.'), available)).toBe('/c.jpg');
    expect(illustrationFor(ev('Misshandel', 'Misshandel utanför en krog.'), available)).toBeNull();
    expect(illustrationFor(ev('Rattfylleri'), available)).toBeNull();
  });

  it('shows a robbery of a shop as a shop behind cordon tape until robberies have their own picture', () => {
    const shops = { 'inbrott-butik': '/e.jpg' };
    expect(illustrationFor(ev('Rån', 'Rån mot en butik i centrum.'), shops)).toBe('/e.jpg');
    expect(illustrationFor(ev('Rån', 'En man blev rånad på sin telefon i en park.'), shops)).toBeNull();
  });

  it('shows police cars on a street for a police event without a picture of its own', () => {
    const street = { misshandel: '/m.jpg', 'brand-lagenhet': '/a.jpg' };
    expect(illustrationFor(ev('Bedrägeri', 'Ett telefonbedrägeri.'), street)).toBe('/m.jpg');
    expect(illustrationFor(ev('Brand', 'En bil brinner.', 'fire'), street)).toBe('/a.jpg');
  });

  it('uses the daylight picture in daylight and the night one otherwise', () => {
    const pics = { 'trafik-stad': '/n.jpg', 'trafik-stad-dag': '/d.jpg', misshandel: '/mn.jpg', 'misshandel-dag': '/md.jpg', 'stold-dag': '/sd.jpg' };
    const at = (time: string, orig: string, desc: string) => ({ ...ev(orig, desc), time });
    // 14.00 in November is daylight, 17.00 is dark; in June 21.00 is still light
    expect(illustrationFor(at('2026-11-22T13:00:00Z', 'Trafikolycka', 'Krock i en korsning.'), pics)).toBe('/d.jpg');
    expect(illustrationFor(at('2026-11-22T16:00:00Z', 'Trafikolycka', 'Krock i en korsning.'), pics)).toBe('/n.jpg');
    expect(illustrationFor(at('2026-06-20T19:00:00Z', 'Trafikolycka', 'Krock i en korsning.'), pics)).toBe('/d.jpg');
    // A theft in daylight has its own picture; at night it falls back to the street, at night
    expect(illustrationFor(at('2026-11-22T11:00:00Z', 'Stöld', 'Stöld ur en butik.'), pics)).toBe('/sd.jpg');
    expect(illustrationFor(at('2026-11-22T22:00:00Z', 'Stöld', 'Stöld ur en butik.'), pics)).toBe('/mn.jpg');
    // Drunk driving by day shows a traffic check by day, at night its own picture
    const roads = { rattfylleri: '/r.jpg', trafikkontroll: '/t.jpg', 'trafikkontroll-dag': '/td.jpg' };
    expect(illustrationFor(at('2026-11-22T11:00:00Z', 'Rattfylleri', ''), roads)).toBe('/td.jpg');
    expect(illustrationFor(at('2026-11-22T22:00:00Z', 'Rattfylleri', ''), roads)).toBe('/r.jpg');
    // In the police's own format too
    expect(inDaylight('2026-11-22 14:05:00 +01:00')).toBe(true);
    expect(inDaylight('2026-11-22 21:05:00 +01:00')).toBe(false);
    expect(inDaylight(null)).toBe(false);
  });

  it('keeps the general picture of a family in front when there are more', () => {
    const more = { ...available, 'trafik-lastbil': '/d.jpg' };
    expect(illustrationFor(ev('Trafikolycka', 'Kollision på E4.'), more)).toBe('/b.jpg');
    expect(illustrationFor(ev('Trafikolycka', 'En lastbil har vält.'), more)).toBe('/d.jpg');
  });

  it('keeps the action in view when a picture is cropped', () => {
    expect(illustrationFocus('/a.jpg', { 'brand-lagenhet': '/a.jpg' })).toBe('50% 28%');
    expect(illustrationFocus('/d.jpg', { 'trafik-lastbil': '/d.jpg' })).toBe('50% 62%');
  });

  it('finds the pictures in src/assets/illustrationer', () => {
    expect(Object.keys(ILLUSTRATIONS)).toEqual(expect.arrayContaining(['brand-lagenhet', 'trafik-stad', 'inbrott-villa', 'trafik-lastbil', 'skottlossning', 'vatten', 'trafik-motorvag', 'inbrott-butik', 'sprangning', 'brand-container', 'brand-skog', 'inbrott-lagenhet', 'natt', 'trafikkontroll', 'misshandel', 'trafik-vilt', 'brand-bil', 'narkotika', 'hot', 'skadegorelse', 'rattfylleri', 'fylleri', 'forsvunnen', 'stold-fordon', 'stold', 'brand-lagenhet-dag', 'inbrott-villa-dag', 'brand-villa', 'brand-industri', 'ran', 'inbrott-butik-dag', 'narkotika-dag', 'trafik-vilt-dag', 'trafik-singel', 'arbetsplatsolycka', 'trafik-stad-dag', 'trafik-motorvag-dag', 'trafikkontroll-dag', 'stold-dag', 'bedrageri-dag', 'misshandel-dag', 'polisinsats', 'trafikhinder', 'vagarbete', 'vma', 'djur', 'farligt-foremal', 'ovrigt', 'brand', 'inbrott', 'ambulans', 'trafik-singel-dag', 'brand-bil-dag', 'ran-dag', 'vatten-dag', 'arbetsplatsolycka-dag', 'brand-skog-dag', 'fylleri-dag', 'forsvunnen-dag', 'sprangning-dag', 'skottlossning-dag', 'stold-fordon-dag', 'skadegorelse-dag', 'hot-dag', 'brand-container-dag', 'trafikolycka', 'brand-industri-dag', 'brand-villa-dag', 'trafik-lastbil-dag']));
  });
});

describe('the police car on a quiet street', () => {
  it('shows for an event without a picture of its own, instead of an assault', () => {
    const night = '2026-11-30T23:00:00+01:00';
    expect(illustrationFor({ type: 'other', originalType: 'Övrigt', title: 'Övrigt, Malmö', time: night })).toBe(ILLUSTRATIONS.ovrigt);
    expect(illustrationFor({ type: 'other', originalType: 'Brottsplatsundersökning', title: 'Brottsplatsundersökning, Lund', time: night })).toBe(ILLUSTRATIONS.polisinsats);
  });

  it('shows the queue with warning lights for Trafikverket and Polisen\'s traffic disruptions', () => {
    const night = '2026-11-30T23:00:00+01:00';
    expect(illustrationFor({ type: 'trafikverket', originalType: 'Vägarbete', title: 'E4: Vägarbete', time: night })).toBe(ILLUSTRATIONS.vagarbete);
    expect(illustrationFor({ type: 'trafikverket', originalType: 'Trafikmeddelande', title: 'E4: Kö', time: night })).toBe(ILLUSTRATIONS.trafikhinder);
    expect(illustrationFor({ type: 'trafikverket', originalType: 'Olycka', title: 'E6: Trafikolycka', time: night })).toBe(ILLUSTRATIONS['trafik-motorvag']);
    expect(illustrationFor({ type: 'trafikverket', originalType: 'Trafikmeddelande', title: 'Väg 50: Fordonsbrand', time: night })).toBe(ILLUSTRATIONS['brand-bil']);
    expect(illustrationFor({ type: 'traffic', originalType: 'Trafikhinder', title: 'Trafikhinder, Umeå', time: night })).toBe(ILLUSTRATIONS.trafikhinder);
  });

  it('has its own picture for an alert to the public, an animal, a dangerous object and a fire in general', () => {
    const night = '2026-11-30T23:00:00+01:00';
    expect(illustrationFor({ type: 'crisis', originalType: 'VMA', title: 'VMA, Göteborg', time: night })).toBe(ILLUSTRATIONS.vma);
    expect(illustrationFor({ type: 'police', originalType: 'Djur', title: 'Djur, Umeå', time: night })).toBe(ILLUSTRATIONS.djur);
    expect(illustrationFor({ type: 'trafikverket', originalType: 'Trafikmeddelande', title: 'E4: Djur på vägen', time: night })).toBe(ILLUSTRATIONS.djur);
    expect(illustrationFor({ type: 'police', originalType: 'Farligt föremål, misstänkt', title: 'Farligt föremål, Malmö', time: night })).toBe(ILLUSTRATIONS['farligt-foremal']);
    expect(illustrationFor({ type: 'fire', originalType: 'Brand', title: 'Brand, Lund', description: 'Räddningstjänsten är på plats.', time: night })).toBe(ILLUSTRATIONS.brand);
  });

  it('has a break-in in general and an ambulance', () => {
    const night = '2026-11-30T23:00:00+01:00';
    expect(illustrationFor({ type: 'police', originalType: 'Inbrott', title: 'Inbrott, Uppsala', description: 'En person har tagit sig in.', time: night })).toBe(ILLUSTRATIONS.inbrott);
    expect(illustrationFor({ type: 'ambulance', originalType: 'Ambulans', title: 'Ambulans, Lund', time: night })).toBe(ILLUSTRATIONS.ambulans);
  });

  it('shows the daylight pictures by day and the dark ones at night', () => {
    const day = '2026-06-15T13:00:00+02:00';
    const night = '2026-06-16T02:00:00+02:00';
    const at = (time: string, originalType: string, description = '') => illustrationFor({ type: 'police', originalType, title: `${originalType}, Växjö`, description, time });
    expect(at(day, 'Trafikolycka, singel', 'En bil har kört in i ett träd.')).toBe(ILLUSTRATIONS['trafik-singel-dag']);
    expect(at(day, 'Brand', 'En bil brinner på parkeringen.')).toBe(ILLUSTRATIONS['brand-bil-dag']);
    expect(at(day, 'Rån', 'Rån mot en kiosk.')).toBe(ILLUSTRATIONS['ran-dag']);
    expect(at(day, 'Drunkning, befarad', 'En person har dragits upp ur vattnet.')).toBe(ILLUSTRATIONS['vatten-dag']);
    expect(at(day, 'Arbetsplatsolycka')).toBe(ILLUSTRATIONS['arbetsplatsolycka-dag']);
    expect(at(day, 'Brand', 'Brand i skog, cirka en hektar.')).toBe(ILLUSTRATIONS['brand-skog-dag']);
    expect(at(day, 'Fylleri/LOB')).toBe(ILLUSTRATIONS['fylleri-dag']);
    expect(at(day, 'Försvunnen person')).toBe(ILLUSTRATIONS['forsvunnen-dag']);
    expect(at(day, 'Explosion')).toBe(ILLUSTRATIONS['sprangning-dag']);
    expect(at(day, 'Skottlossning')).toBe(ILLUSTRATIONS['skottlossning-dag']);
    expect(at(day, 'Stöld', 'En bil har stulits från en parkering.')).toBe(ILLUSTRATIONS['stold-fordon-dag']);
    expect(at(day, 'Skadegörelse', 'Glaset i en busskur är krossat.')).toBe(ILLUSTRATIONS['skadegorelse-dag']);
    expect(at(day, 'Olaga hot')).toBe(ILLUSTRATIONS['hot-dag']);
    expect(at(day, 'Brand', 'Brand i en container.')).toBe(ILLUSTRATIONS['brand-container-dag']);
    expect(at(day, 'Brand', 'Brand i en industrilokal.')).toBe(ILLUSTRATIONS['brand-industri-dag']);
    expect(at(day, 'Brand', 'Brand i en villa.')).toBe(ILLUSTRATIONS['brand-villa-dag']);
    expect(at(day, 'Trafikolycka', 'En lastbil har kolliderat med ett träd.')).toBe(ILLUSTRATIONS['trafik-lastbil-dag']);
    // Two cars that collided, by day and by night, when the text says nothing more
    expect(at(day, 'Trafikolycka', 'Två bilar har kolliderat.')).toBe(ILLUSTRATIONS.trafikolycka);
    expect(at(night, 'Trafikolycka', 'Två bilar har kolliderat.')).toBe(ILLUSTRATIONS.trafikolycka);
    expect(at(night, 'Rån', 'Rån mot en kiosk.')).toBe(ILLUSTRATIONS.ran);
    expect(at(night, 'Arbetsplatsolycka')).toBe(ILLUSTRATIONS.arbetsplatsolycka);
  });
});
