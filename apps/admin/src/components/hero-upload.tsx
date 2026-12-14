'use client';
// Téléversement d'une image publique : l'illustration d'un article, ou le logo et la photo du
// Conseil dans les réglages. Le fichier part vers le BFF, qui le transmet à l'API. L'API vérifie
// le vrai type du fichier : ces contrôles-ci servent seulement à donner une réponse rapide,
// sans attendre l'envoi.

// Métadonnées d'un média, partagées avec l'API.
import { mediaMetaSchema } from '@ortm/domain';
// Outils React.
import { useId, useRef, useState } from 'react';
// Bibliothèque de validation.
import { z } from 'zod';
// Messages de Zod en français.
import '../lib/client/zod-fr';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Forme du média renvoyé.
import type { MediaAsset } from '../lib/types';
// Styles communs.
import {
  alertClass,
  hintClass,
  inputClass,
  labelClass,
  secondaryButton,
  successClass,
} from './styles';

// Formats d'image acceptés par l'API pour une illustration.
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
// Taille maximale d'une image dans l'API : 8 Mio.
const MAX_BYTES = 8 * 1024 * 1024;

// Une image publique doit être décrite : c'est obligatoire pour l'accessibilité.
const heroMetaSchema = mediaMetaSchema.extend({
  altText: z.string().trim().min(1, 'Décrivez l’image en une phrase (texte alternatif).').max(300),
});

// Propriétés.
interface HeroUploadProps {
  // Illustration actuelle (adresse et description), ou rien.
  hero: { url: string; altText: string } | null;
  // Nouvelle image téléversée.
  onUploaded: (media: MediaAsset) => void;
  // Illustration retirée.
  onRemove: () => void;
  // Textes, pour réutiliser le composant ailleurs que dans un article.
  texts?: Partial<typeof ARTICLE_TEXTS>;
}

// Textes par défaut, ceux du formulaire d'article.
const ARTICLE_TEXTS = {
  // Titre du groupe de champs.
  legend: 'Illustration',
  // Aucune image pour l'instant.
  empty: 'Aucune illustration pour l’instant.',
  // Bouton qui retire l'image.
  remove: 'Retirer l’illustration',
  // Message après le téléversement.
  done: 'Image téléversée. Enregistrez l’article pour la garder.',
};

// Composant.
export function HeroUpload({ hero, onUploaded, onRemove, texts }: HeroUploadProps) {
  // Textes de cet emploi.
  const text = { ...ARTICLE_TEXTS, ...texts };
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Identifiants des champs.
  const id = useId();
  // Champ de fichier (vidé après un envoi réussi).
  const fileInput = useRef<HTMLInputElement>(null);
  // Description, crédit, envoi en cours et messages.
  const [altText, setAltText] = useState('');
  const [credit, setCredit] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // Envoi du fichier.
  const upload = async () => {
    // On efface les anciens messages.
    setProblem(null);
    setDone(false);
    // Fichier choisi.
    const file = fileInput.current?.files?.[0];
    if (!file) return setProblem('Choisissez d’abord une image.');
    // Format.
    if (!IMAGE_TYPES.includes(file.type))
      return setProblem('Formats acceptés : JPEG, PNG, WebP ou AVIF.');
    // Taille.
    if (file.size > MAX_BYTES) return setProblem('L’image dépasse 8 Mo.');
    // Description et crédit.
    const meta = heroMetaSchema.safeParse({ altText, credit, visibility: 'PUBLIC' });
    if (!meta.success) return setProblem(meta.error.issues[0]?.message ?? 'Données invalides.');
    // Formulaire multipart attendu par l'API.
    const form = new FormData();
    form.set('file', file);
    form.set('altText', meta.data.altText);
    form.set('credit', meta.data.credit);
    form.set('visibility', meta.data.visibility);
    setBusy(true);
    try {
      // Téléversement.
      const media = await bff<MediaAsset>('/bff/api/admin/media', { method: 'POST', form });
      // L'article utilisera ce média.
      onUploaded(media);
      // Champs remis à zéro.
      if (fileInput.current) fileInput.current.value = '';
      setAltText('');
      setCredit('');
      setDone(true);
    } catch (error) {
      // Format refusé, fichier trop gros, description manquante...
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="rounded border border-encre-douce/40 p-4">
      <legend className="px-1 font-semibold">{text.legend}</legend>
      {/* Image actuelle. */}
      {hero ? (
        <div className="flex flex-wrap items-start gap-4">
          {/* Aperçu d'une image servie par l'API : next/image n'apporterait rien ici. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={hero.url}
            alt={hero.altText}
            className="h-32 w-48 rounded border border-encre-douce/40 object-cover"
          />
          <button type="button" onClick={onRemove} className={secondaryButton}>
            {text.remove}
          </button>
        </div>
      ) : (
        <p className={hintClass}>{text.empty}</p>
      )}
      {/* Nouvelle image. */}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label htmlFor={`${id}-fichier`} className={labelClass}>
            Nouvelle image
          </label>
          <p id={`${id}-fichier-aide`} className={hintClass}>
            JPEG, PNG, WebP ou AVIF, 8 Mo au plus.
          </p>
          <input
            id={`${id}-fichier`}
            ref={fileInput}
            type="file"
            accept={IMAGE_TYPES.join(',')}
            aria-describedby={`${id}-fichier-aide`}
            className="mt-1 block"
          />
        </div>
        <div>
          <label htmlFor={`${id}-alt`} className={labelClass}>
            Description de l’image
          </label>
          <input
            id={`${id}-alt`}
            type="text"
            value={altText}
            onChange={(event) => setAltText(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor={`${id}-credit`} className={labelClass}>
            Crédit (facultatif)
          </label>
          <input
            id={`${id}-credit`}
            type="text"
            value={credit}
            onChange={(event) => setCredit(event.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      {/* Messages. */}
      {problem && (
        <p role="alert" className={`mt-4 ${alertClass}`}>
          {problem}
        </p>
      )}
      {done && (
        <p role="status" className={`mt-4 ${successClass}`}>
          {text.done}
        </p>
      )}
      {/* Envoi : désactivé pendant le téléversement. */}
      <button
        type="button"
        onClick={upload}
        disabled={!hydrated || busy}
        className={`mt-4 ${secondaryButton}`}
      >
        {busy ? 'Téléversement…' : 'Téléverser l’image'}
      </button>
    </fieldset>
  );
}
