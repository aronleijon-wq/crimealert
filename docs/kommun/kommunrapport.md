# Kommunrapport

En månadsrapport för en kommun, byggd på rapportmotorn i `scripts/lagesrapport/`. Den är gjord för den som arbetar med trygghet i kommunen: trygghetssamordnare och brottsförebyggande samordnare.

## Vad rapporten innehåller

Fem sidor som PDF.

1. **Det viktigaste**: siffrorna för månaden, vad som sticker ut och tre förslag att börja med.
2. **Trygghet per stadsdel**: händelser per stadsdel mot månaden innan, uppdelade på våld och hot, stöld och inbrott, skadegörelse, narkotika och bränder, och hur stor del som sker kväll och natt.
3. **Jämfört med liknande kommuner**: händelser per 100 000 invånare mot fyra kommuner av samma storlek, två i samma polisregion och två i resten av landet. Med plats bland dem och utveckling vecka för vecka.
4. **Underlag för trygghetsarbetet**: prioriterade områden med vad kommunen kan göra och vilka som behöver vara med, och mått att följa upp varje månad. Kopplat till lagen om kommuners ansvar för brottsförebyggande arbete (2023:196).
5. **När det händer**: veckodag och timme, allvarliga händelser och om underlaget.

## Så tas en rapport fram

1. Claude gör frågan för kommunen och månaden: `node scripts/lagesrapport/sql.mjs Helsingborg 2026-11`.
2. Ägaren kör frågan i Lovable (SQL-redigeraren) och klistrar in cellen "rapport" i chatten.
3. Claude gör PDF:en: `node scripts/lagesrapport/kommun.mjs rapport.json kommunrapport.pdf`.

Samma fråga ger också den kortare lägesrapporten (`build.mjs`). För att se hur rapporten ser ut utan databasen: `node scripts/lagesrapport/demo.mjs Helsingborg 2026-11 > demo.json`. Då står det "EXEMPEL MED PÅHITTADE SIFFROR" över varje sida. En sådan rapport skickas aldrig till kunder.

## Pris

Priset står på crimealert.se/for-kommuner och kommer från `supabase/functions/_shared/planFacts.ts` (`KOMMUNRAPPORT_MONTHLY_KR`). Ändra det bara där.

- Ett pris per månad, utan moms, tolv månader i taget.
- Den första rapporten är gratis.
- Andra områden och större uppdrag enligt offert.

Varför den nivån: det är mindre än en veckas arbete för en konsult, ryms långt under gränsen för direktupphandling, och en trygghetssamordnare kan ofta besluta om det inom sin egen budget.

## Säljmejl

**Ämne:** Trygghet per stadsdel i [kommun], varje månad

Hej [förnamn],

Kommunen ska ha en lägesbild över brottsligheten och en åtgärdsplan. Vi på CrimeAlert gör en månadsrapport som går att använda direkt i det arbetet.

Rapporten för [kommun] visar:
- vilka stadsdelar som sticker ut, med vilka händelser och vilka tider
- hur [kommun] ligger till mot kommuner av samma storlek
- förslag på insatser per område, och vilka som behöver vara med
- mått att följa upp varje månad

Underlaget är Polisens publicerade händelser och SCB:s befolkningssiffror. Rapporten innehåller inga uppgifter om enskilda personer.

Jag bifogar ett exempel. Vill ni ha en gratis rapport för [kommun] för [förra månaden]? Svara bara på mejlet, så skickar jag den inom en vecka.

Vänliga hälsningar
[namn]
CrimeAlert
kontakt@crimealert.se · crimealert.se/for-kommuner

### Påminnelse efter en vecka

**Ämne:** Sv: Trygghet per stadsdel i [kommun], varje månad

Hej igen [förnamn],

Jag tog fram rapporten för [kommun] ändå. Den ligger bifogad.

En sak som sticker ut: [en mening från sidan "Det viktigaste"].

Har du 20 minuter nästa vecka? Då går jag igenom rapporten och hur den kan användas i lägesbilden.

Vänliga hälsningar
[namn]

## Att tänka på

- Skicka till trygghetssamordnaren eller den brottsförebyggande samordnaren, inte till kommunens allmänna adress.
- Bifoga alltid en rapport med riktiga siffror, aldrig demorapporten.
- Börja med medelstora kommuner med tydliga stadsdelar. I små kommuner blir det för få händelser per stadsdel.
- Polisen publicerar ett urval av sina ärenden. Säg det rakt ut, och föreslå att rapporten kompletteras med Brå:s statistik och kommunens egna uppgifter.
