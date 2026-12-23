import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import '@/lib/components/shared/landing/landing.css';
import { LandingHeader } from '@/lib/components/shared/landing/LandingHeader';
import { FooterSection } from '@/lib/components/shared/landing/FooterSection';
import { ABOUT_PUBLISHED, SIGNATURES } from '@/lib/const/about';
import { Gap } from './_components/Gap';
import { Signature } from './_components/Signature';
import { WelcomeVideo } from './_components/WelcomeVideo';
import { WriteToUs } from './_components/WriteToUs';

const title = 'Chi siamo — Lume';
const description =
  'Siamo Alessandro e Lorena. Lume è nato nel salone di famiglia, e a chi ci scrive rispondiamo noi.';

export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, type: 'website', locale: 'it_IT' },
  robots: ABOUT_PUBLISHED ? undefined : { index: false, follow: false },
};

/* Real requests from the first salon, checked against the commits and the
   deployments that answered them. Add one only if it happened. */
const CHANGES = [
  {
    date: '23 ottobre 2026',
    problem:
      'Due clienti avevano comprato un prodotto senza fare nessun servizio, e Lume non lasciava registrare la vendita.',
    change: 'Dallo stesso giorno una fiche può contenere anche solo prodotti.',
  },
  {
    date: '23 ottobre 2026',
    problem:
      'Il computer del salone ha uno schermo piccolo: si vedeva solo un pezzo della giornata e il menu non ci stava tutto.',
    change:
      'Dallo stesso giorno la grandezza di testi e pulsanti si sceglie computer per computer. Sugli schermi bassi si adatta da sola.',
  },
  {
    date: '18 dicembre 2026',
    problem:
      'Passando il mouse sul calendario i testi si spostavano, ed era difficile cliccare nel punto giusto.',
    change: 'Dal 20 dicembre i testi stanno fermi.',
  },
];

/** Heading on the left, text on the right, like the landing's questions section. */
function Chapter({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="lp-section">
      <div className="lp-container grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <h2 className="lp-h2">{heading}</h2>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

const LETTER = 'flex max-w-[60ch] flex-col gap-5 text-lg leading-relaxed text-pretty';

export default function ChiSiamoPage() {
  if (!ABOUT_PUBLISHED && process.env.VERCEL_ENV === 'production') notFound();

  return (
    <div className="lp-page">
      <LandingHeader />

      <main>
        <section className="pt-16 md:pt-28">
          <div className="lp-container flex flex-col gap-10 md:gap-14">
            <div className="flex flex-col gap-5">
              <h1 className="lp-display">Siamo Alessandro e Lorena.</h1>
              <p className="lp-lede max-w-[46ch]">
                Lume lo facciamo noi due. Nel video ci presentiamo, qui sotto ti raccontiamo da dove
                viene.
              </p>
            </div>
            <WelcomeVideo />
          </div>
        </section>

        <Chapter heading="Lume è nato nel salone dei miei zii.">
          <div className={LETTER}>
            <p>
              Sono Alessandro.{' '}
              <Gap>due righe su di te, per esempio dove vivi e come hai cominciato a fare software</Gap>
            </p>
            <p>
              I miei zii hanno un salone <Gap>di che tipo e in quale città</Gap>. Dal giugno 2021
              lavoravano con un altro gestionale.{' '}
              <Gap>
                la scena che ti ha fatto dire «lo rifaccio io». Una sola, successa davvero: che cosa
                stava facendo tua zia e dove si è bloccata
              </Gap>
            </p>
            <p>
              Ho cominciato a scrivere Lume{' '}
              <Gap>quando? Il 31 marzo 2026, data del primo salvataggio, era già avviato</Gap>. Il
              loro è stato il primo salone a usarlo. Quando qualcosa non va, mia zia mi scrive.
              Alla cassa, con una cliente che aspetta, un pulsante nel posto sbagliato si nota
              subito.
            </p>
          </div>
          <Signature name="Alessandro" file={SIGNATURES.alessandro} />
        </Chapter>

        <Chapter heading="Tre cose cambiate grazie a loro.">
          <ol className="border-t border-line">
            {CHANGES.map(({ date, problem, change }) => (
              <li
                key={problem}
                className="grid gap-2 border-b border-line py-6 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6"
              >
                <span className="pt-0.5 text-sm tabular-nums text-[var(--lume-text-secondary)]">
                  {date}
                </span>
                <div className="flex max-w-[56ch] flex-col gap-2">
                  <p className="lp-body">{problem}</p>
                  <p className="text-[length:var(--lp-text-body)] leading-normal text-pretty">
                    {change}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Chapter>

        <Chapter heading="Adesso siamo in due.">
          <div className={LETTER}>
            <p>
              Sono Lorena.{' '}
              <Gap>
                questa parte è di Lorena, con parole sue. Tre domande da cui partire: che cosa facevi
                prima? Di che cosa ti occupi in Lume? Qual è la prima cosa che hai voluto cambiare?
              </Gap>
            </p>
          </div>
          <Signature name="Lorena" file={SIGNATURES.lorena} />
        </Chapter>

        <Chapter heading="Raccontaci come lavori.">
          <div className="flex flex-col items-start gap-8">
            <p className={LETTER}>
              Che programma usi oggi nel tuo salone? Che cosa ti fa perdere tempo? Scrivici, anche
              solo per sfogarti. Leggiamo e rispondiamo noi due.
            </p>
            <WriteToUs />
          </div>
        </Chapter>
      </main>

      <FooterSection />
    </div>
  );
}
