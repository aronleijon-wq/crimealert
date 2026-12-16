import Header from '@/components/Header';
import { useSEO } from '@/hooks/useSEO';
import { ArrowLeft, Shield } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AppPrivacyNote from '@/components/legal/AppPrivacyNote';
import { isNativeApp } from '@/lib/native';
import { COMPANY, COMPANY_ADDRESS, COMPANY_IDENTITY } from '@/lib/company';
import { GOOGLE_ADS_ENABLED } from '@/lib/googleAds';

const Sekretesspolicy = () => {
  useSEO({ title: 'Sekretesspolicy | CrimeAlert', description: 'Så samlar CrimeAlert in, använder och skyddar dina personuppgifter. Läs om cookies, lagring, rättigheter och kontakt.', canonical: 'https://crimealert.se/sekretesspolicy' });
  const navigate = useNavigate();
  // Ads and Stripe are the website's; the app has neither (AppPrivacyNote)
  const app = isNativeApp();

  return (
    <div className="ca-dark h-screen flex flex-col bg-background">
      <Header />
      <div className="flex-1 overflow-y-auto">
        <article className="max-w-2xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div className="flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-[2px] bg-primary/10 border border-border flex items-center justify-center">
              <Shield className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="ca-eyebrow">// sekretesspolicy</p>
              <h1 className="ca-display text-xl sm:text-2xl text-foreground">Sekretesspolicy</h1>
              <p className="ca-meta mt-1">Senast uppdaterad: 2026-11-18</p>
            </div>
          </div>

          <div className="prose-sm space-y-6 text-muted-foreground text-sm leading-relaxed">
            <AppPrivacyNote />
            <section>
              <p>
                CrimeAlert (crimealert.se) värnar om din integritet. Denna sekretesspolicy förklarar vilken information vi
                samlar in, hur vi använder den och vilka rättigheter du har. Tjänsten sammanställer och visualiserar offentlig
                information från Polisen och andra myndigheter – vi skapar inte eget innehåll om brott.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">Personuppgiftsansvarig</h2>
              <p>
                Personuppgiftsansvarig för CrimeAlert, på crimealert.se och i appen, är {COMPANY_IDENTITY}. Frågor om
                hur dina personuppgifter behandlas skickar du till {<a href={`mailto:${COMPANY.email}`} className="text-primary hover:underline">{COMPANY.email}</a>}.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">1. Insamling av information</h2>
              <p>Vi samlar in följande typer av information:</p>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                <li>
                  <strong>Kontoinformation:</strong> E-postadress och namn vid registrering och inloggning. Om du loggar in
                  via Google OAuth samlar vi in din e-postadress och ditt namn från ditt Google-konto för att identifiera dig
                  och tillhandahålla tjänsten. Loggar du in med Apple får vi den e-postadress du väljer att dela, som kan
                  vara en anonym adress från Apple.
                </li>
                <li>
                  <strong>Betalningsuppgifter:</strong> Hanteras av vår betalningsleverantör Stripe. Vi lagrar aldrig
                  kortnummer eller bankuppgifter. Köper du Pro i iPhone-appen sköts betalningen av Apple, och vi får
                  bara veta vilken prenumeration ditt konto har och hur länge den gäller.
                </li>
                <li>
                  <strong>Användningsdata:</strong> Anonym statistik om hur tjänsten används: antal sidvisningar per dag,
                  sida och typ av enhet (mobil eller dator), hur snabbt sidorna laddar och felmeddelanden när något går
                  fel. Den samlas in utan cookies, kopplas inte till dig eller ditt konto och raderas efter 30 dagar.
                  Antalet besökare per dag räknas med en kod som blandas fram av en hemlig nyckel för dagen, din
                  IP-adress och din webbläsare. IP-adressen sparas aldrig, och dagens koder och nyckel raderas när dagen
                  är slut. Kvar blir bara antalet besökare per dag, som sparas i 400 dagar.
                  Felmeddelanden och laddtider skickas också till Sentry, som hjälper oss hitta buggar. Där sparas
                  vilken sida felet hände på, webbläsare och enhet, men inga cookies och inget om ditt konto.
                </li>
                <li>
                  <strong>Trafikkällor:</strong> Varifrån besöken kommer, till exempel en sökmotor, en AI-tjänst eller en
                  annons, räknat som antal besök per källa och dag. Det samlas in utan cookies, kopplas inte till dig eller
                  ditt konto och raderas efter 400 dagar.
                </li>
                <li>
                  <strong>Kommunbevakning:</strong> Vilka kommuner du väljer att bevaka lagras kopplat till ditt konto.
                </li>
                <li>
                  <strong>Användarrapporter:</strong> Om du skickar in rapporter via Medborgarrapporter lagras titel,
                  beskrivning, kategori och ungefärlig plats.
                </li>
                <li>
                  <strong>Kommentarer, anmälningar och blockeringar:</strong> Kommentarer du skriver lagras kopplade till
                  ditt konto och visas med ditt användarnamn. Anmäler du ett inlägg eller blockerar någon lagras det kopplat
                  till ditt konto, så att vi kan granska anmälan och dölja innehållet för dig. Den du anmäler eller
                  blockerar får inte veta att det var du.
                </li>
                <li>
                  <strong>Notiser:</strong> När du slår på notiser sparar vi en adress för notiser till din enhet, från
                  webbläsaren eller, i iPhone-appen, från Apple. Den raderas när du stänger av notiserna, loggar ut i appen
                  eller raderar ditt konto.
                </li>
                <li>
                  <strong>Din position på kartan:</strong> Trycker du på knappen för din position frågar telefonen eller
                  webbläsaren om lov, och kartan visar en blå punkt där du är så länge kartan är öppen. Positionen används
                  bara i din enhet för att rita punkten. Den sparas inte och skickas inte till oss.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">2. Användning av information</h2>
              <p>Vi använder din information för att:</p>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                <li>Tillhandahålla och förbättra tjänsten – inklusive att visa brottshändelser i din närhet.</li>
                <li>Hantera ditt konto och din prenumeration.</li>
                <li>Skicka relevanta notiser om händelser i kommuner du bevakar.</li>
                <li>
                  Skicka nyheter om CrimeAlert till din e-post, till exempel när appen får nya funktioner. Varje utskick har
                  en länk för att avregistrera sig, och du kan också mejla oss. Raderar du kontot tas adressen bort.
                </li>
                <li>Analysera trafik och användarmönster för att förbättra upplevelsen.</li>
                {!app && GOOGLE_ADS_ENABLED && <li>Mäta om våra Google Ads-annonser leder till nya konton och Pro-köp (Google Ads konverteringsspårning). Google tar emot uppgifter om besöket och konverteringen. I EU/EES sker det bara om du godkänner i vår cookieruta, och du kan ändra ditt val när som helst på cookiesidan. Läs mer: <a href="https://business.safety.google/privacy/" className="underline" target="_blank" rel="noopener noreferrer">Googles integritetspolicy för företag</a>.</li>}
              </ul>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">3. Offentlig data</h2>
              <p>
                CrimeAlert sammanställer och presenterar offentlig information som publiceras av Polismyndigheten och andra
                svenska myndigheter. Denna information är redan tillgänglig för allmänheten. Vi visar inga personuppgifter
                om brottsoffer, misstänkta eller vittnen. Exakta adresser visas aldrig – händelser placeras på en ungefärlig
                position baserat på område eller stadsdel.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">4. Tredjepartsdelning</h2>
              <p>
                Vi säljer aldrig din personliga information. Dock delar vi viss data med betrodda tredjepartsleverantörer
                som hjälper oss att driva tjänsten:
              </p>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                {!app && GOOGLE_ADS_ENABLED && (
                  <li>
                    <strong>Google Ads:</strong> Mäter om våra annonser leder till konton och köp, bara om du godkänt det. Se vår{' '}
                    <button onClick={() => navigate('/cookies')} className="text-primary hover:underline">
                      cookiepolicy
                    </button>
                    .
                  </li>
                )}
                <li>
                  <strong>Sentry:</strong> Tar emot felmeddelanden och laddtider så att vi kan rätta fel. Uppgifterna
                  lagras inom EU och raderas automatiskt efter högst 90 dagar.
                </li>
                <li>
                  <strong>Leaflet / OpenStreetMap:</strong> Karttjänst för att visa händelser på kartan.
                </li>
                {!app && (
                  <li>
                    <strong>Stripe:</strong> Säker betalningshantering för Pro-prenumerationer.
                  </li>
                )}
                <li>
                  <strong>Apple:</strong> Levererar notiser till iPhone-appen (Apple Push Notification service) och sköter
                  inloggning med Apple.
                </li>
                <li>
                  <strong>Resend:</strong> Skickar våra e-postutskick. Får din e-postadress och om du har avregistrerat dig.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">5. Dina rättigheter enligt GDPR</h2>
              <p>Enligt EU:s dataskyddsförordning (GDPR) har du rätt att:</p>
              <ul className="list-disc pl-5 space-y-1 mt-2">
                <li>
                  <strong>Tillgång:</strong> Begära en kopia av den information vi har om dig.
                </li>
                <li>
                  <strong>Rättelse:</strong> Begära att felaktig information korrigeras.
                </li>
                <li>
                  <strong>Radering:</strong> Begära att dina personuppgifter raderas ("rätten att bli glömd").
                </li>
                <li>
                  <strong>Portabilitet:</strong> Begära att dina uppgifter överförs till en annan tjänst.
                </li>
                <li>
                  <strong>Invändning:</strong> Invända mot viss typ av behandling, t.ex. direktmarknadsföring.
                </li>
                <li>
                  <strong>Begränsning:</strong> Begära att behandlingen av dina uppgifter begränsas.
                </li>
              </ul>
              <p className="mt-2">
                För att utöva dina rättigheter, mejla {<a href={`mailto:${COMPANY.email}`} className="text-primary hover:underline">{COMPANY.email}</a>}. Du kan också radera ditt konto själv på{' '}
                <button onClick={() => navigate('/installningar')} className="text-primary hover:underline">
                  kontosidan
                </button>
                .
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">6. Datalagring och säkerhet</h2>
              <p>
                Din data lagras säkert på servrar inom EU. Vi använder kryptering och branschstandard för att skydda din
                information. Betalningsuppgifter hanteras uteslutande av Stripe och passerar aldrig våra servrar.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">7. Barn</h2>
              <p>
                CrimeAlert riktar sig inte till barn under 16 år. Vi samlar inte medvetet in personuppgifter från barn. Om
                du som vårdnadshavare upptäcker att ditt barn har lämnat personuppgifter, kontakta oss så raderar vi dem.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">8. Ändringar i policyn</h2>
              <p>
                Vi kan uppdatera denna policy vid behov. Väsentliga ändringar meddelas via e-post eller i tjänsten. Den
                senaste versionen finns alltid tillgänglig på denna sida.
              </p>
            </section>

            <section>
              <h2 className="text-base font-semibold text-foreground mb-2">9. Kontakt</h2>
              <p>
                Har du frågor om hur vi hanterar dina personuppgifter? Kontakta {COMPANY.name} på {<a href={`mailto:${COMPANY.email}`} className="text-primary hover:underline">{COMPANY.email}</a>}, eller
                skriv till {COMPANY.name}, {COMPANY_ADDRESS}.
              </p>
            </section>
          </div>

          <div className="mt-10 pt-6 border-t border-border">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition"
            >
              <ArrowLeft className="w-4 h-4" /> Tillbaka till startsidan
            </button>
          </div>
        </article>
      </div>
    </div>
  );
};

export default Sekretesspolicy;
