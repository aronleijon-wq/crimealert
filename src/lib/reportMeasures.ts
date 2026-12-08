// What a reader can do about what the report shows. Each measure is triggered by a clear pattern in
// the numbers, says why with those numbers, gives a few concrete steps from known crime prevention
// work, and names who usually owns the question. Used by buildReportHtml (reportPurpose).
import type { PurposeId } from './reportPurpose';
import type { DetailRow } from './reportedCrimeSummary';
import type { AreaGroup } from './crimeAreas';
import type { Concentration, Delay, RisingArea } from './reportInsights';
import type { GroupCompare } from './kommunCompare';
import type { EventTiming } from './policeTiming';

/** One of the most hit areas, with the groups that are clearly more common there than in the rest of the kommun */
export interface Hotspot { name: string; total: number; groups: AreaGroup[]; more: AreaGroup[] }

export interface MeasureSignals {
  purpose: PurposeId;
  kommun: string;
  /** "brotten" or "brotten i fokus" */
  focusWord: string;
  rows: DetailRow[];
  gathered: Concentration | null;
  rising: RisingArea[];
  /** Groups with clearly more reports per inhabitant than the country */
  above: GroupCompare[];
  delays: Delay[];
  timing: EventTiming | null;
  /** Shootings, explosions and the like among Polisen's events */
  notable: number;
  hotspots: Hotspot[];
}

export interface Measure {
  key: string;
  title: string;
  /** Why, with the period's numbers */
  why: string;
  steps: string[];
  /** Who usually owns the question */
  who: string;
}

const fmt = (n: number) => Math.round(n).toLocaleString('sv-SE');
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} och ${xs[xs.length - 1]}`);
const lower = (s: string) => s.charAt(0).toLocaleLowerCase('sv-SE') + s.slice(1);

/** Kinds of crime counted from Polisen's crime texts */
export const MEASURE_KINDS = {
  klotter: /(?<!ej )klotter/i,
  offentlig: /mot stat, kommun|kollektivtrafiken/i,
  kallare: /inbrott från källare|källare och vind/i,
  bostad: /inbrott.*(lägenhet|villa|radhus|fritidshus)/i,
  cykel: /cykel/i,
  bygg: /byggplats/i,
  butik: /från butik|från kiosk/i,
  lokal: /inbrott från (kontor|fabrik|lager|garage)/i,
  skjutvapen: /med skjutvapen|med användning av skjutvapen|grovt vapenbrott/i,
  /** Assaults on strangers outdoors: violence in public places */
  gata: /misshandel.*obekant.*utomhus/i,
  /** Violence and threats between partners or family */
  nara: /närstående/i,
  /** Violence and threats against children of school age */
  barn: /(misshandel|hot|ofredande).*(pojke|flicka) 7-14 år/i,
};

/** Where to start: the areas with the most, when they hold a large share */
function hotspotMeasure(s: MeasureSignals): Measure | null {
  const g = s.gathered;
  if (!g || g.share < 25) return null;
  const places = s.hotspots.length ? s.hotspots.map((h) => h.name) : g.names;
  const odd = s.hotspots
    .filter((h) => h.more.length)
    .map((h) => `${list(h.more.slice(0, 2).map((m) => lower(m.category)))} i ${h.name}`);
  const why = `${g.share} procent av ${s.focusWord} skedde i ${g.top} av ${g.areas} områden, främst ${list(places)}.${odd.length ? ` Det som är klart vanligare där än i resten av kommunen: ${list(odd)}. Insatserna bör alltså se olika ut.` : ''}`;
  if (s.purpose === 'fastighet') return {
    key: 'omraden', title: 'Börja i de mest drabbade områdena', why,
    steps: [
      'Jämför listan med era egna fastigheter och lägg trygghetsarbetet där först.',
      'Gå trygghetsvandringar med hyresgäster i de områdena och åtgärda belysning, buskage och trasiga lås.',
      'Samarbeta med andra fastighetsägare och kommunen i området, till exempel i en platssamverkan (BID).',
    ],
    who: 'Förvaltning och trygghetsansvarig, tillsammans med kommunen och andra fastighetsägare.',
  };
  if (s.purpose === 'sakerhet') return {
    key: 'omraden', title: 'Lägg bevakningen där brotten samlas', why,
    steps: [
      'Jämför områdena med kundernas objekt och lägg ronderna där först.',
      'Erbjud kunder i områdena en genomgång av larm, lås och belysning.',
      'Följ samma områden månad för månad och visa kunden om det blir bättre.',
    ],
    who: 'Bevakningsplanering och säljansvarig.',
  };
  return {
    key: 'omraden', title: 'Börja i de mest drabbade områdena', why,
    steps: [
      'Gör en lägesbild för varje område tillsammans med kommunpolisen: vad som händer, var och när.',
      'Bjud in fastighetsägare, skola och föreningar i området till samverkan, till exempel med metoden EST (effektiv samordning för trygghet).',
      'Gå trygghetsvandringar och åtgärda den fysiska miljön: belysning, buskage, nedskräpning och trasiga lås.',
      'Ta med områdena när ni förnyar medborgarlöftet med Polisen.',
    ],
    who: 'Kommunens trygghetssamordnare, tillsammans med kommunpolisen och fastighetsägarna.',
  };
}

function risingMeasure(s: MeasureSignals): Measure | null {
  if (!s.rising.length) return null;
  const top = s.rising.slice(0, 3);
  return {
    key: 'okar', title: 'Följ upp områden som ökar',
    why: `${list(top.map((a) => `${a.name} (${fmt(a.before)} till ${fmt(a.now)})`))} hade klart fler brott än perioden innan.`,
    steps: [
      'Fråga kommunpolisen om ökningen beror på en enskild händelse, en person eller ett mönster.',
      'Titta på om något har ändrats i området: en ny mötesplats, en stängd verksamhet, ett bygge.',
      'Följ områdena nästa månad innan ni gör stora insatser. En enda månad kan vara en slump.',
    ],
    who: s.purpose === 'kommun' ? 'Trygghetssamordnaren, i den löpande samverkan med Polisen.' : 'Den som ansvarar för trygghet i området.',
  };
}

/** The measures for the reader, clearest first; none for "Eget syfte", whose reader is unknown */
export function reportMeasures(s: MeasureSignals, limit = 6): Measure[] {
  if (s.purpose === 'fritt') return [];
  const n = (rx: RegExp) => s.rows.filter((r) => rx.test(r.crime)).reduce((a, r) => a + r.reports, 0);
  const group = (c: string) => s.rows.filter((r) => r.category === c).reduce((a, r) => a + r.reports, 0);
  const above = (c: string) => s.above.find((g) => g.category === c);
  const timesCountry = (c: string) => (above(c)?.index ? ` Det är ${above(c)!.index!.toLocaleString('sv-SE')} gånger så många per invånare som i riket.` : '');
  const late = (label: string) => s.delays.find((d) => d.label === label);
  const t = s.timing;
  const out: (Measure | null)[] = [hotspotMeasure(s), risingMeasure(s)];

  const klotter = n(MEASURE_KINDS.klotter);
  const klotterLate = late('Klotter');
  if (klotter >= 20 && s.purpose !== 'sakerhet') out.push({
    key: 'klotter', title: 'Sanera klotter snabbt',
    why: `${fmt(klotter)} anmälningar om klotter.${timesCountry('Skadegörelse')}${klotterLate && klotterLate.share >= 30 ? ` ${klotterLate.share} procent anmäldes mer än en vecka efter att det skedde.` : ''}`,
    steps: s.purpose === 'fastighet' ? [
      'Sanera inom ett dygn. Klotter som får sitta kvar lockar till mer.',
      'Fotografera och anmäl samma dag, så att Polisen kan koppla ihop klotter med samma tagg.',
      'Låt hyresgäster anmäla klotter enkelt, till exempel med en bild i en app eller ett formulär.',
    ] : [
      'Inför en regel om att klotter på kommunens egendom saneras inom ett dygn.',
      'Anmäl samma dag och fotografera, så att Polisen kan koppla ihop klotter med samma tagg.',
      'Gör avtal med de stora fastighetsägarna om samma snabba sanering och en gemensam rapportering.',
    ],
    who: s.purpose === 'fastighet' ? 'Förvaltningen och den som köper saneringstjänster.' : 'Gatukontoret eller tekniska förvaltningen, tillsammans med fastighetsägarna.',
  });

  const offentlig = n(MEASURE_KINDS.offentlig);
  if (offentlig >= 10 && s.purpose === 'kommun') out.push({
    key: 'offentlig', title: 'Skydda kommunens egen egendom',
    why: `${fmt(offentlig)} skadegörelser mot kommun, stat eller kollektivtrafik.`,
    steps: [
      'Ta fram var skadorna sker: skolor, hållplatser, parker eller idrottsplatser.',
      'Prioritera belysning, tåligare material och snabb lagning på de platserna.',
      'Följ upp kostnaden för skadegörelse varje månad. Det gör det lättare att få pengar till förebyggande arbete.',
    ],
    who: 'Tekniska förvaltningen, skolförvaltningen och trafikbolaget.',
  });

  const gata = n(MEASURE_KINDS.gata);
  const nightly = t && (t.night >= 35 || t.weekend >= 40);
  if (s.purpose === 'kommun' && (gata >= 15 || (above('Våld') && nightly))) out.push({
    key: 'gata', title: 'Minska våldet på gator och i nöjeslivet',
    why: `${fmt(gata)} misshandelsfall utomhus mot någon offret inte kände.${timesCountry('Våld')}${t ? ` ${t.night} procent av Polisens händelser skedde på natten och ${t.weekend} procent på helgen.` : ''}`,
    steps: [
      'Arbeta med krogarna enligt STAD-metoden: ansvarsfull alkoholservering, utbildning och tillsyn.',
      'Lägg fältassistenter, nattvandrare och ordningsvakter där och när våldet sker, oftast fredag och lördag natt.',
      'Se över belysning och kameror på de platser där folk samlas när krogarna stänger.',
    ],
    who: 'Tillståndsenheten, socialtjänstens fältgrupp och kommunpolisen.',
  });

  const nara = n(MEASURE_KINDS.nara);
  if (s.purpose === 'kommun' && nara >= 10) out.push({
    key: 'nara', title: 'Våld i nära relationer',
    why: `${fmt(nara)} anmälningar om våld eller hot mot en partner eller närstående. Mörkertalet är stort, så det verkliga antalet är högre.`,
    steps: [
      'Se till att personal i socialtjänst, skola, vård och hemtjänst vet hur de frågar om våld och vart de hänvisar.',
      'Gör det lätt att hitta kommunens stöd för den som är utsatt, även på andra språk.',
      'Erbjud stöd också till den som utövar våld, så att det inte fortsätter i nästa relation.',
    ],
    who: 'Socialtjänsten, med kommunens samordnare mot våld i nära relationer.',
  });

  const barn = n(MEASURE_KINDS.barn);
  if (s.purpose === 'kommun' && barn >= 10) out.push({
    key: 'barn', title: 'Våld och hot mot barn i skolåldern',
    why: `${fmt(barn)} anmälningar om misshandel, hot eller ofredande mot barn 7–14 år. Många sker mellan barn som känner varandra.`,
    steps: [
      'Ta upp siffrorna med skolorna och fritidsgårdarna och fråga var och när det sker.',
      'Arbeta med samverkan mellan skola, socialtjänst, polis och fritid (SSPF) för de barn som syns flera gånger.',
      'Stärk vuxennärvaron på raster, skolvägar och fritids.',
    ],
    who: 'Skolförvaltningen och socialtjänsten.',
  });

  const narkotika = group('Narkotika');
  if (s.purpose === 'kommun' && (above('Narkotika') || narkotika >= 50)) out.push({
    key: 'narkotika', title: 'Narkotika: förebygg tidigt',
    why: `${fmt(narkotika)} narkotikabrott.${timesCountry('Narkotika')} De flesta upptäcks när Polisen själv letar, så siffran visar också hur mycket Polisen arbetar med det.`,
    steps: [
      'Fråga kommunpolisen var och bland vilka åldrar narkotikabrotten upptäcks.',
      'Arbeta förebyggande i skolan och med föräldrar, och erbjud snabb kontakt med socialtjänsten för unga som åker fast.',
      'Använd SSPF för unga som riskerar att dras in i försäljning.',
    ],
    who: 'Socialtjänsten, skolan och kommunpolisen.',
  });

  const skjut = n(MEASURE_KINDS.skjutvapen);
  if (s.purpose === 'kommun' && (skjut >= 3 || s.notable >= 2)) out.push({
    key: 'vapen', title: 'Grovt våld och vapen',
    why: `${fmt(skjut)} brott med skjutvapen eller grova vapenbrott${s.notable ? `, och ${fmt(s.notable)} allvarliga händelser som skottlossningar, explosioner eller rån enligt Polisen` : ''}.`,
    steps: [
      'Pröva en gruppvåldsintervention (GVI), som Sluta skjut i Malmö: tydligt budskap till de kriminella grupperna och en väg ut för den som vill.',
      'Se till att det finns ett avhopparstöd och att det är känt hos Polisen, socialtjänsten och frivården.',
      'Arbeta tidigt med barn och unga som riskerar att rekryteras, tillsammans med skola och föräldrar.',
    ],
    who: 'Kommunledningen, socialtjänsten och Polisen tillsammans.',
  });

  const bostad = n(MEASURE_KINDS.bostad);
  if (bostad >= 15 || (above('Inbrott') && bostad >= 5)) out.push({
    key: 'bostad', title: 'Bostadsinbrott',
    why: `${fmt(bostad)} inbrott i lägenheter, villor och fritidshus.${timesCountry('Inbrott')}`,
    steps: s.purpose === 'sakerhet' ? [
      'Erbjud privatkunder och bostadsrättsföreningar larm och dörrskydd i de mest drabbade områdena.',
      'Lägg extra ronder på vardagar och under semestrar, när många bostäder står tomma.',
    ] : [
      'Starta eller väck liv i grannsamverkan i de mest drabbade områdena, tillsammans med Polisen.',
      'Påminn om säkra dörrar och lås, och om att ta hand om grannens hus vid semester.',
      s.purpose === 'fastighet' ? 'Se över dörrar, lås och belysning i trapphus och entréer.' : 'Informera i kommunens kanaler när inbrotten ökar i ett område.',
    ],
    who: s.purpose === 'kommun' ? 'Trygghetssamordnaren och kommunpolisen.' : s.purpose === 'fastighet' ? 'Förvaltningen.' : 'Sälj och bevakningsplanering.',
  });

  const kallare = n(MEASURE_KINDS.kallare);
  const kallareLate = late('Inbrott och stölder i källare och vind');
  if (kallare >= 15) out.push({
    key: 'kallare', title: 'Inbrott i källare och förråd',
    why: `${fmt(kallare)} inbrott och stölder i källare och vind.${kallareLate && kallareLate.share >= 30 ? ` ${kallareLate.share} procent upptäcktes mer än en vecka efteråt.` : ''}`,
    steps: s.purpose === 'kommun' ? [
      'Ta upp det med de allmännyttiga bostadsbolagen och de största fastighetsägarna.',
      'Föreslå bättre dörrar och lås till förråden, belysning och ronder varje vecka.',
    ] : s.purpose === 'sakerhet' ? [
      'Erbjud ronder i källare och förråd hos fastighetskunder, så upptäcks inbrotten tidigare.',
      'Föreslå larm eller passagesystem på förrådsdörrarna.',
    ] : [
      'Byt till säkrare dörrar och lås till förråden och sätt upp belysning med rörelsevakt.',
      'Gå ronder i källare och förråd varje vecka, så upptäcks inbrotten tidigare.',
      'Påminn hyresgäster om att inte förvara värdesaker i förrådet.',
    ],
    who: s.purpose === 'kommun' ? 'Trygghetssamordnaren, tillsammans med bostadsbolagen.' : s.purpose === 'fastighet' ? 'Förvaltningen.' : 'Bevakningsplanering.',
  });

  const cykel = n(MEASURE_KINDS.cykel);
  if (cykel >= 30 && s.purpose !== 'sakerhet') out.push({
    key: 'cykel', title: 'Cykelstölder',
    why: `${fmt(cykel)} cykelstölder.`,
    steps: s.purpose === 'fastighet' ? [
      'Bygg låsbara cykelrum och sätt upp ställ där ramen kan låsas fast.',
      'Rensa ut övergivna cyklar, så syns det när något är fel.',
    ] : [
      'Sätt upp cykelställ där ramen kan låsas fast vid stationer, skolor och centrum.',
      'Pröva bevakade eller låsbara cykelparkeringar där stölderna är flest.',
    ],
    who: s.purpose === 'fastighet' ? 'Förvaltningen.' : 'Trafik- eller gatukontoret.',
  });

  if (s.purpose === 'sakerhet') {
    const work = n(MEASURE_KINDS.butik) + n(MEASURE_KINDS.lokal);
    if (work >= 15) out.push({
      key: 'foretag', title: 'Inbrott och stölder hos företag',
      why: `${fmt(work)} inbrott och stölder i butiker, kontor, lager och garage.`,
      steps: [
        'Erbjud företag i de mest drabbade områdena en genomgång av larm, lås och kameror.',
        ...(t ? [`Lägg ronderna mellan kl ${String(t.busiest.from).padStart(2, '0')} och ${String((t.busiest.from + 6) % 24).padStart(2, '0')}, då Polisens händelser i kommunen är flest.`] : []),
      ],
      who: 'Sälj och bevakningsplanering.',
    });
    const bygg = n(MEASURE_KINDS.bygg);
    if (bygg >= 5) out.push({
      key: 'bygg', title: 'Byggplatser',
      why: `${fmt(bygg)} inbrott och stölder på byggplatser.`,
      steps: ['Kontakta byggföretag med pågående projekt i kommunen och erbjud byggbevakning, kameror eller larmade containrar.'],
      who: 'Sälj.',
    });
  }

  return out.filter((m): m is Measure => m !== null).slice(0, limit);
}
