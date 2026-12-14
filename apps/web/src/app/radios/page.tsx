// Liste des radios de l'ORTM : Radio Mali, Chaîne 2, Radio Rurale. Chacune a sa page, avec son
// direct et ses émissions.

// Types des métadonnées.
import type { Metadata } from 'next';
// Lien interne de Next.js.
import Link from 'next/link';
// Styles.
import { container, pageTitle } from '../../components/styles';
// Données.
import { getChannels } from '../../lib/data';

// Durée de vie de la page en cache, en secondes.
export const revalidate = 300;

// Titre et adresse canonique.
export const metadata: Metadata = {
  title: 'Radios',
  description: 'Écoutez en direct Radio Mali, la Chaîne 2 et la Radio Rurale de l’ORTM.',
  alternates: { canonical: '/radios' },
};

// Composant serveur.
export default async function RadiosPage() {
  // Chaînes de radio, dans l'ordre réglé dans le back-office.
  const { channels } = await getChannels();
  const radios = channels.filter((channel) => channel.type === 'RADIO');
  return (
    <div className={`${container} space-y-6 py-8`}>
      <h1 className={pageTitle}>Radios</h1>
      {radios.length > 0 ? (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {radios.map((radio) => (
            <li key={radio.id}>
              <article className="relative flex h-full flex-col gap-3 rounded border border-encre-douce/20 border-l-4 border-l-jaune-400 bg-papier p-4">
                {radio.logo ? (
                  // Logo servi par l'API.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={radio.logo.url}
                    alt=""
                    width={120}
                    height={60}
                    loading="lazy"
                    className="h-12 w-auto self-start"
                  />
                ) : null}
                <h2 className="text-xl font-bold text-encre">
                  <Link
                    href={`/radios/${radio.slug}`}
                    className="text-vert-700 hover:text-vert-900 hover:underline after:absolute after:inset-0"
                  >
                    {radio.name}
                  </Link>
                </h2>
                {radio.description ? <p>{radio.description}</p> : null}
                <p className="text-sm text-encre-douce">
                  {radio.streamUrl ? 'Direct disponible sur le site' : 'Direct bientôt disponible'}
                </p>
              </article>
            </li>
          ))}
        </ul>
      ) : (
        <p>Les radios arrivent bientôt.</p>
      )}
    </div>
  );
}
