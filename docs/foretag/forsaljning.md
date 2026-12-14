# CrimeAlert för företag och kommuner

Ett förslag. Priserna är startpriser att testa, inte fasta. När de ska stå på sajten flyttas de till `supabase/functions/_shared/planFacts.ts`.

## 1. Vem vi säljer till först

| Ordning | Kund | Varför de köper | Vem vi pratar med | Troligt pris per år |
|---|---|---|---|---|
| 1 | Små och mellanstora kommuner | Sedan juli 2023 måste varje kommun ha en lägesbild över brottsligheten. Många saknar en analytiker. Beloppen ryms i en direktupphandling. | Trygghetssamordnare, brottsförebyggande samordnare | 30 000–90 000 kr |
| 2 | Bostadsbolag (allmännyttan) och BID-föreningar | De arbetar med trygghet i sina områden och redovisar det för styrelsen. | Trygghetschef, områdeschef | 20 000–60 000 kr |
| 3 | Lokala och regionala säkerhetsbolag | Använder rapporten för att planera bevakning och för att sälja till sina egna kunder. Snabba beslut. Egen rapport och eget pris: [sakerhet.md](sakerhet.md). | VD, säljchef | 24 000–60 000 kr |
| 4 | Butikskedjor | Störst budget men långa beslut på huvudkontoret. Börja med enskilda handlare eller en region. | Säkerhetschef, regionchef | 50 000–200 000 kr |

Börja med kommunerna och bostadsbolagen i Skåne. Malmö-rapporten blir exemplet ni visar.

**När Polisens dygnslistor kommer** (alla anmälda brott, inte bara Polisens urval) blir rapporten mycket mer värd. Då kan priset höjas, och kommunerna får det de behöver för sin lagstadgade lägesbild.

## 2. Säljmejl

**Ämne:** Lägesbild för [kommun] varje månad, utan eget analysarbete

Hej [namn],

Kommunen ska ha en aktuell lägesbild över brottsligheten. Vi på CrimeAlert gör den åt er.

Varje månad får ni en rapport som PDF:
- hur det har utvecklats vecka för vecka
- vilka brott som är vanligast och vilka som ökar
- vilka dagar och tider det händer mest
- jämförelse med liknande kommuner och riket
- vilka områden som sticker ut

Jag bifogar ett exempel för Malmö. Vill ni ha en gratis rapport för [kommun] för förra månaden? Svara bara på det här mejlet.

Vänliga hälsningar
[namn]
CrimeAlert

## 3. Prislista

Alla priser per månad, utan moms, med avtal på 12 månader.

| Paket | Innehåll | Pris |
|---|---|---|
| **Bas** | Månadsrapport för en kommun eller ett område | 1 490 kr |
| **Plus** | Veckorapport och månadsrapport för upp till 3 områden. Data som CSV. | 3 900 kr |
| **Kommun** | Alla stadsdelar, egna jämförelser, kvartalsgenomgång på video, data via API | 8 900 kr |

**Engångsrapport**, till exempel inför ett evenemang eller ett styrelsemöte: 4 900 kr.

**Prova:** första rapporten gratis. Pilot i 3 månader till halva priset.

## 4. Fastighetsbolag

Rapporten visar vad Polisen rapporterat runt varje fastighet: bränder, skadegörelse och inbrott först. Varje hus får läget **Lugnt**, **Som vanligt** eller **Ökat**, de närmaste händelserna, när på dygnet det händer och frågor att ta upp med bevakningsbolaget.

**Var ärlig om underlaget.** Bara händelser där Polisen angett gata eller stadsdel kan mätas från ett hus. I Malmö i november var det 26 av 70. Runt ett enskilt hus blir det därför ofta noll eller några få händelser. Sälj det som en bevakning av området runt husen, inte som en full bild av allt som händer vid varje port. Rapporten säger själv hur tunt underlaget är.

### Säljmejl

Till trygghetschef eller förvaltningschef.

**Ämne:** Vad hände runt era fastigheter förra veckan?

Hej [namn],

Varje måndag kan ni få en kort rapport om vad Polisen rapporterat runt era fastigheter veckan innan. Bränder, skadegörelse och inbrott kommer först.

För varje hus ser ni:
- om det är lugnt, som vanligt eller har ökat
- de närmaste händelserna, med tid och avstånd
- när på dygnet det händer
- frågor att ta upp med ert bevakningsbolag

Vill ni prova? Skicka tre av era adresser, så gör jag en gratis rapport för förra veckan och de fyra veckorna före. Jag bifogar ett exempel.

Rapporten bygger på Polisens publicerade händelser. Alla har inte en exakt plats, så underlaget runt ett enskilt hus kan vara tunt. Det står alltid i rapporten.

Vänliga hälsningar
[namn]
CrimeAlert

### Prislista för fastighetsbolag

Alla priser per månad, utan moms, med avtal på 12 månader.

| Paket | Innehåll | Pris |
|---|---|---|
| **Fastighet** | Månadsrapport för upp till 10 adresser | 1 490 kr |
| **Bevakning** | Veckorapport varje måndag och månadsrapport, upp till 25 adresser | 3 900 kr |
| **Bestånd** | Veckorapport och månadsrapport för alla adresser, egna områden, data som CSV, genomgång varje kvartal | 8 900 kr |

**Fler adresser i Bevakning:** 120 kr per adress och månad. Över 50 adresser lönar sig Bestånd.

**Prova:** gratis rapport för tre egna adresser. Pilot i 3 månader till halva priset.

Priserna följer de andra paketen, så att en kund kan byta mellan dem. Ett mellanstort bostadsbolag hamnar på 45 000–100 000 kr per år. Höj priserna när Polisens dygnslistor finns med, för då blir siffrorna per hus mycket säkrare.

### Så gör du en rapport

1. Be kunden om adresserna. Använd bara bolagets egna fastigheter eller kända platser, aldrig en privatpersons hem.
2. Hämta koordinaterna: högerklicka på huset i Google Maps och kopiera siffrorna.
3. Öppna `scripts/lagesrapport/fastighet.sql` och ändra raderna under `f` (namn, lat, lng) och veckans måndag under `p`.
4. Kör frågan i Lovable och klistra in svaret i chatten. Kolumnen `sammanfattning` går att läsa direkt.
5. Be Claude göra PDF:en med `scripts/lagesrapport/fastighet.mjs`.
