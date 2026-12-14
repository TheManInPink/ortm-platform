'use client';
// Téléversement d'un fichier joint (PDF ou tableur) : pièce jointe d'un communiqué, ou fichier
// d'un document de la Direction. Le fichier est envoyé en PRIVÉ : personne ne peut le lire
// directement. Le site ne le sert qu'une fois le communiqué ou le document publié, par sa propre
// adresse de téléchargement. Un appel d'offres en brouillon ne fuit donc pas avant l'heure.

// Outils React.
import { useId, useRef, useState } from 'react';
// Erreurs du BFF.
import { errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Poids lisible et état de l'analyse antivirus.
import { formatSize, SCAN_STATUS_LABELS } from '../lib/labels';
// Forme du média renvoyé.
import type { MediaAsset, MediaScanStatus } from '../lib/types';
// Styles communs.
import { alertClass, hintClass, labelClass, secondaryButton, successClass } from './styles';

// Formats acceptés par l'API pour un document, et taille maximale de chacun.
const FILE_TYPES: Record<string, { name: string; max: number }> = {
  'application/pdf': { name: 'PDF', max: 20 * 1024 * 1024 },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    name: 'tableur Excel',
    max: 10 * 1024 * 1024,
  },
};

// Fichier actuellement joint.
export interface AttachedFile {
  // Nom du fichier.
  name: string;
  // Poids, s'il est connu.
  sizeBytes?: number;
  // Média, pour l'ouvrir par un lien signé (fichier privé).
  mediaId?: string;
  // Analyse antivirus : tant qu'elle n'est pas finie, le contenu ne peut pas être publié.
  scanStatus?: MediaScanStatus | null;
}

// Propriétés.
interface FileUploadProps {
  // Titre du groupe de champs (« Pièce jointe », « Fichier »...).
  legend: string;
  // Fichier actuel, ou rien.
  file: AttachedFile | null;
  // Nouveau fichier téléversé.
  onUploaded: (media: MediaAsset) => void;
  // Fichier retiré.
  onRemove: () => void;
}

// Composant.
export function FileUpload({ legend, file, onUploaded, onRemove }: FileUploadProps) {
  // Appel du BFF.
  const bff = useBff();
  // Boutons inactifs tant que React n'a pas pris la main sur la page.
  const hydrated = useHydrated();
  // Identifiants des champs.
  const id = useId();
  // Champ de fichier (vidé après un envoi réussi).
  const fileInput = useRef<HTMLInputElement>(null);
  // Envoi en cours et messages.
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Ouverture du fichier en cours.
  const [opening, setOpening] = useState(false);

  // Ouvre le fichier privé : l'API donne un lien signé valable quelques minutes, que le
  // navigateur suit pour télécharger le fichier.
  const open = async (mediaId: string) => {
    setProblem(null);
    setOpening(true);
    try {
      const { url } = await bff<{ url: string }>(`/bff/api/admin/media/${mediaId}/signed-url`);
      window.location.assign(url);
    } catch (error) {
      // Analyse pas finie, fichier retiré, droit manquant...
      setProblem(errorMessage(error));
    } finally {
      setOpening(false);
    }
  };

  // Envoi du fichier.
  const upload = async () => {
    // On efface les anciens messages.
    setProblem(null);
    setDone(false);
    // Fichier choisi.
    const chosen = fileInput.current?.files?.[0];
    if (!chosen) return setProblem('Choisissez d’abord un fichier.');
    // Format et taille, vérifiés avant l'envoi pour répondre vite.
    const rule = FILE_TYPES[chosen.type];
    if (!rule) return setProblem('Formats acceptés : PDF ou tableur Excel (.xlsx).');
    if (chosen.size > rule.max)
      return setProblem(`Ce ${rule.name} dépasse ${formatSize(rule.max)}.`);
    // Formulaire multipart attendu par l'API : fichier privé.
    const form = new FormData();
    form.set('file', chosen);
    form.set('visibility', 'PRIVE');
    setBusy(true);
    try {
      // Téléversement.
      const media = await bff<MediaAsset>('/bff/api/admin/media', { method: 'POST', form });
      // Le formulaire parent utilisera ce média.
      onUploaded(media);
      // Champ remis à zéro.
      if (fileInput.current) fileInput.current.value = '';
      setDone(true);
    } catch (error) {
      // Format refusé par l'API (fichier déguisé...), fichier trop gros, réseau coupé...
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="rounded border border-encre-douce/40 p-4">
      <legend className="px-1 font-semibold">{legend}</legend>
      {/* Fichier actuel. */}
      {file ? (
        <div className="flex flex-wrap items-center gap-4">
          <p>
            <span className="font-semibold">{file.name}</span>
            {file.sizeBytes !== undefined && (
              <span className="text-encre-douce"> ({formatSize(file.sizeBytes)})</span>
            )}
          </p>
          {file.mediaId && file.scanStatus !== 'EN_ATTENTE' && file.scanStatus !== 'INFECTE' && (
            <button
              type="button"
              disabled={!hydrated || opening}
              onClick={() => void open(file.mediaId as string)}
              className={secondaryButton}
            >
              {opening ? 'Ouverture…' : 'Ouvrir le fichier'}
            </button>
          )}
          <button type="button" onClick={onRemove} className={secondaryButton}>
            Retirer le fichier
          </button>
        </div>
      ) : (
        <p className={hintClass}>Aucun fichier pour l’instant.</p>
      )}
      {/* Analyse antivirus : publication possible seulement une fois le fichier déclaré sain. */}
      {file?.scanStatus && file.scanStatus !== 'NON_ANALYSE' && (
        <p
          className={`mt-2 text-sm ${file.scanStatus === 'INFECTE' ? 'font-semibold text-rouge-700' : 'text-encre-douce'}`}
        >
          {SCAN_STATUS_LABELS[file.scanStatus]}
          {file.scanStatus === 'EN_ATTENTE' &&
            ' : la publication sera possible dans quelques instants (rechargez la page).'}
          {file.scanStatus === 'INFECTE' && '. Téléversez un autre fichier.'}
        </p>
      )}
      {/* Nouveau fichier. */}
      <div className="mt-4">
        <label htmlFor={`${id}-fichier`} className={labelClass}>
          Nouveau fichier
        </label>
        <p id={`${id}-fichier-aide`} className={hintClass}>
          PDF (20 Mo au plus) ou tableur Excel .xlsx (10 Mo au plus).
        </p>
        <input
          id={`${id}-fichier`}
          ref={fileInput}
          type="file"
          accept={Object.keys(FILE_TYPES).join(',')}
          aria-describedby={`${id}-fichier-aide`}
          className="mt-1 block"
        />
      </div>
      {/* Messages. */}
      {problem && (
        <p role="alert" className={`mt-4 ${alertClass}`}>
          {problem}
        </p>
      )}
      {done && (
        <p role="status" className={`mt-4 ${successClass}`}>
          Fichier téléversé. Enregistrez pour le garder.
        </p>
      )}
      {/* Envoi : désactivé pendant le téléversement. */}
      <button
        type="button"
        onClick={upload}
        disabled={!hydrated || busy}
        className={`mt-4 ${secondaryButton}`}
      >
        {busy ? 'Téléversement…' : 'Téléverser le fichier'}
      </button>
    </fieldset>
  );
}
