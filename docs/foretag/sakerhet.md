# CrimeAlert för säkerhetsbranschen

Ett förslag. Priserna är startpriser att testa, inte fasta. När de ska stå på sajten flyttas de till `supabase/functions/_shared/planFacts.ts`.

Exempelrapport: [sakerhet-exempel.pdf](sakerhet-exempel.pdf) (Malmö, november 2026, påhittade siffror).

## 1. Vad de får

| Del | Vad det svarar på | Finns nu? |
|---|---|---|
| **Var det händer** | Karta i rutor om 500 meter och en tabell per stadsdel: inbrott, stöld, skadegörelse, brand och rån. | Ja, i rapporten |
| **När det händer** | Veckodag och timme. Vilka timmar som är värst för varje typ av brott. | Ja, i rapporten |
| **Nattmönster** | Hur stor del som händer klockan 22–06, per typ och per stadsdel. | Ja, i rapporten |
| **Inbrottsserier** | Minst 3 inbrott inom 1 km på 7 dagar, och minst 3 gånger fler än vanligt där. Märks "Kan pågå" om den fortsatte till månadens slut. | Ja, i rapporten |
| **Era områden** | Allt som hänt runt kundens egna objekt, med den radie de väljer. | Ja, i rapporten |
| **Notiser** | Notis i appen när Polisen rapporterar något nära en vald plats. Typ av händelse och tysta timmar går att välja. Rapporten visar hur snabbt de kom. | Ja, i appen (Pro) |
| **Serievarning samma dag** | Notis när en ny inbrottsserie börjar i deras område. | Nej, måste byggas |
| **Flera konton under ett företag** | Ett företag med många väktare. | Nej, idag ges Pro konto för konto |
| **Rapport med deras logga** | Att lämna till sina egna kunder. | Nej, måste byggas |

Sälj inte notiserna som larm. Uppmätt för hela Sverige i november 2026 (2 160 händelser), från tiden i Polisens rubrik tills CrimeAlert hade händelsen:

- en fjärdedel inom 7 minuter
- hälften inom 51 minuter
- en tiondel efter mer än 7,5 timmar

Det beror på när Polisen publicerar, inte på CrimeAlert. Polisens samtal i realtid går inte att få: det är sekretess. Sälj analysen (var, när, serier) och se notiserna som ett sätt att hålla koll.

## 2. Vem vi säljer till först

| Ordning | Kund | Varför de köper | Vem vi pratar med |
|---|---|---|---|
| 1 | Lokala bevakningsbolag (ronder, larmutryckning) | Planera ronder efter var och när inbrotten sker. Visa kunderna att de har koll. Snabba beslut. | VD, driftchef |
| 2 | Larminstallatörer och låssmeder | Inbrottsserier visar var folk behöver larm just nu. Bra för annonser och dörrknackning. | VD, säljchef |
| 3 | Bevakningsbolag som lämnar anbud | En riskbild för objektet att lägga i anbudet. | Anbudsansvarig |
| 4 | Stora rikstäckande säkerhetsbolag | Störst budget men långa beslut. Börja med en region eller ett kontor. | Regionchef |

Börja med lokala bevakningsbolag och larminstallatörer i Skåne. Malmö-rapporten blir exemplet.

## 3. Säljmejl

**Ämne:** Var och när det sker inbrott i [kommun], varje månad

Hej [namn],

Ni planerar ronder och utryckningar i [kommun]. Vi på CrimeAlert kan visa var och när inbrotten faktiskt sker.

Varje månad får ni en rapport som PDF:
- var det händer, på kartan och per stadsdel
- vilka timmar och nätter som är värst
- inbrottsserier, när flera inbrott sker nära varandra på kort tid
- allt som hänt runt era kunders objekt

Era väktare kan också få en notis i mobilen när Polisen rapporterar något nära ett objekt.

Jag bifogar ett exempel för Malmö. Vill ni ha en gratis rapport för [kommun] för förra månaden? Svara med upp till fem adresser ni vill att vi tittar extra på.

Vänliga hälsningar
[namn]
CrimeAlert

## 4. Pris

Per månad, utan moms, med avtal på 12 månader.

| Paket | Innehåll | Pris |
|---|---|---|
| **Bevakning** | Månadsrapport för en kommun. Upp till 10 egna områden i rapporten. Pro för 5 konton (notiser i appen). | 1 990 kr |
| **Bevakning Plus** | Upp till 3 kommuner. Upp till 30 egna områden. Pro för 20 konton. Händelserna som fil. | 4 900 kr |
| **Partner** | Upp till 10 kommuner. Rapporter med er logga att ge era kunder. Serievarning samma dag. Pro för 50 konton. | 11 900 kr |

**Riskbild för ett objekt**, till exempel till ett anbud: 3 900 kr per rapport.

**Prova:** första rapporten gratis. Pilot i 3 månader till halva priset.

Argument: Bevakning kostar mindre än en väktares arbetsdag i månaden.

Partner säljs först när serievarning, logga och företagskonton är byggda. Bevakning och Bevakning Plus går att leverera redan nu.

## 5. Så gör du en riktig rapport

1. Öppna `scripts/lagesrapport/sakerhet.sql` och ändra kommun, månad och kundens områden (`z`). Ett områdes mitt hittar du i Google Maps: högerklicka på platsen och klicka på siffrorna, så kopieras de.
2. Kör frågan i Lovable (SQL editor) och kopiera cellen `rapport`.
3. Klistra in den i chatten med Claude, så gör Claude PDF:en.
