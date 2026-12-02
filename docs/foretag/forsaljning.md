# CrimeAlert för företag och kommuner

Ett förslag. Priserna är startpriser att testa, inte fasta. När de ska stå på sajten flyttas de till `supabase/functions/_shared/planFacts.ts`.

## 1. Vem vi säljer till först

| Ordning | Kund | Varför de köper | Vem vi pratar med | Troligt pris per år |
|---|---|---|---|---|
| 1 | Små och mellanstora kommuner | Sedan juli 2023 måste varje kommun ha en lägesbild över brottsligheten. Många saknar en analytiker. Beloppen ryms i en direktupphandling. | Trygghetssamordnare, brottsförebyggande samordnare | 30 000–90 000 kr |
| 2 | Bostadsbolag (allmännyttan) och BID-föreningar | De arbetar med trygghet i sina områden och redovisar det för styrelsen. | Trygghetschef, områdeschef | 20 000–60 000 kr |
| 3 | Lokala och regionala säkerhetsbolag | Använder rapporten för att planera bevakning och för att sälja till sina egna kunder. Snabba beslut. | VD, säljchef | 20 000–50 000 kr |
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
| **Kommunrapport** | Trygghet per stadsdel, jämförelse med liknande kommuner och underlag för trygghetsarbetet, varje månad. Se `docs/kommun/kommunrapport.md`. | Står på /for-kommuner |

**Engångsrapport**, till exempel inför ett evenemang eller ett styrelsemöte: 4 900 kr.

**Prova:** första rapporten gratis. Pilot i 3 månader till halva priset.
