// Pied de page commun : lettre d'information, coordonnées, réseaux sociaux et copyright.

// Lien interne de Next.js.
import Link from 'next/link';
// Formulaire d'inscription.
import { NewsletterForm } from './newsletter-form';
// Liens de la navigation principale, repris en bas de page.
import { NAV_LINKS } from './site-header';
// Styles.
import { container } from './styles';

// Données du pied de page, lues dans les réglages (/settings).
export interface SiteFooterProps {
  // Nom officiel du site.
  siteName: string;
  // Adresse postale, sur plusieurs lignes.
  address: string | null;
  // Téléphone.
  phone: string | null;
  // Courriel de contact.
  email: string | null;
  // Adresses des pages sur les réseaux sociaux.
  facebook: string | null;
  x: string | null;
  youtube: string | null;
  // Année du copyright, calculée par l'API.
  copyrightYear: number;
}

// Titre d'une colonne.
const columnTitle = 'mb-3 text-lg font-bold';
// Lien du pied de page.
const footerLink = 'font-semibold text-vert-700 underline hover:text-vert-900';

// Composant serveur.
export function SiteFooter(props: SiteFooterProps) {
  // Réseaux réglés dans le back-office, dans un ordre fixe.
  const networks = [
    { name: 'Facebook', url: props.facebook },
    { name: 'X', url: props.x },
    { name: 'YouTube', url: props.youtube },
  ].filter((network): network is { name: string; url: string } => Boolean(network.url));
  // Numéro sans espaces pour le lien « tel: ».
  const phoneLink = props.phone?.replace(/[^\d+]/g, '');
  return (
    <footer className="border-t-4 border-vert-500 bg-papier">
      <div className={`${container} grid gap-8 py-10 md:grid-cols-3`}>
        {/* Lettre d'information. */}
        <section aria-labelledby="pied-lettre">
          <h2 id="pied-lettre" className={columnTitle}>
            Lettre d’information
          </h2>
          <p className="mb-3 text-encre-douce">
            Recevez chaque semaine l’essentiel de l’actualité de l’ORTM par courriel.
          </p>
          <NewsletterForm />
        </section>
        {/* Coordonnées. */}
        <section aria-labelledby="pied-contact">
          <h2 id="pied-contact" className={columnTitle}>
            Nous contacter
          </h2>
          <address className="space-y-2 not-italic">
            {/* Adresse : les retours à la ligne saisis dans le back-office sont gardés. */}
            {props.address ? <p className="whitespace-pre-line">{props.address}</p> : null}
            {props.phone ? (
              <p>
                Téléphone :{' '}
                <a href={`tel:${phoneLink}`} className={footerLink}>
                  {props.phone}
                </a>
              </p>
            ) : null}
            {props.email ? (
              <p>
                Courriel :{' '}
                <a href={`mailto:${props.email}`} className={`${footerLink} break-all`}>
                  {props.email}
                </a>
              </p>
            ) : null}
          </address>
          {/* Réseaux sociaux : le nom du réseau est écrit en toutes lettres. */}
          {networks.length > 0 ? (
            <>
              <h3 className="mt-5 mb-2 font-bold">Suivez-nous</h3>
              <ul className="flex flex-wrap gap-x-4 gap-y-2">
                {networks.map((network) => (
                  <li key={network.name}>
                    <a href={network.url} rel="noopener noreferrer" className={footerLink}>
                      {network.name}
                      <span className="sr-only"> (page de l’ORTM)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
        {/* Rappel de la navigation. */}
        <nav aria-labelledby="pied-navigation">
          <h2 id="pied-navigation" className={columnTitle}>
            Rubriques du site
          </h2>
          <ul className="space-y-2">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={footerLink}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {/* Copyright, avec l'année calculée par l'API (elle change seule chaque 1er janvier). */}
      <div className="border-t border-encre-douce/20 bg-fond">
        <p className={`${container} py-4 text-sm text-encre-douce`}>
          © {props.copyrightYear} {props.siteName}. Tous droits réservés.
        </p>
      </div>
    </footer>
  );
}
