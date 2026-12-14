'use client';
// Régie d'un direct : état relu toutes les 10 secondes, clé de diffusion affichée à la demande
// avec des boutons pour la copier, commandes (tester, démarrer, terminer, annuler) et alerte
// quand le direct approche de la limite des 12 heures de YouTube.
// La clé reste dans la mémoire de la page : elle n'est ni enregistrée ni remise dans l'adresse.

// Outils React.
import { useEffect, useState } from 'react';
// Erreurs du BFF.
import { BffError, errorMessage } from '../lib/client/bff';
// Appel du BFF avec le jeton anti-CSRF.
import { useBff } from '../lib/client/csrf';
// Vrai une fois React branché sur la page.
import { useHydrated } from '../lib/client/use-hydrated';
// Dates.
import { formatDateTime } from '../lib/labels';
// Règles de la régie.
import {
  ALERT_THRESHOLD,
  archiveAlert,
  availableCommands,
  canShowKey,
  COMMAND_DONE,
  COMMAND_LABELS,
  elapsed,
  isActive,
  type LiveCommand,
} from '../lib/live-control';
// Formes des données.
import type { AdminLive, IngestInfo } from '../lib/types';
// Fenêtre de confirmation.
import { Dialog } from './dialog';
// Pastille de statut.
import { LiveStatusBadge } from './live-status-badge';
// Styles communs.
import {
  alertClass,
  dangerButton,
  hintClass,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
  successClass,
} from './styles';

// Intervalle de relecture de l'état.
export const POLL_MS = 10_000;

// Commandes qui demandent une confirmation, avec le texte de leur fenêtre.
const CONFIRMATIONS: Partial<
  Record<LiveCommand, { title: string; text: string; confirm: string; danger: boolean }>
> = {
  start: {
    title: 'Démarrer le direct ?',
    text: 'Le direct devient public : il apparaît sur le site et sur YouTube. Vérifiez l’image avant.',
    confirm: 'Démarrer',
    danger: false,
  },
  end: {
    title: 'Terminer le direct ?',
    text: 'La diffusion s’arrête pour tout le monde. Le replay apparaîtra sur la même page du site.',
    confirm: 'Terminer',
    danger: true,
  },
  cancel: {
    title: 'Annuler ce direct ?',
    text: 'Il disparaît du site et ne pourra pas être relancé. Planifiez-en un autre si besoin.',
    confirm: 'Annuler le direct',
    danger: true,
  },
};

// Propriétés.
interface LiveControlRoomProps {
  // État lu par le serveur au chargement de la page.
  initialLive: AdminLive;
  // Droit d'opérer (clé, test, début, fin, annulation).
  canOperate: boolean;
  // Heure du serveur au rendu : la même valeur sert au premier affichage dans le navigateur.
  serverNow: number;
}

// Composant.
export function LiveControlRoom({ initialLive, canOperate, serverNow }: LiveControlRoomProps) {
  // Appel du BFF et hydratation.
  const bff = useBff();
  const hydrated = useHydrated();
  // État du direct et heure de la dernière relecture.
  const [live, setLive] = useState(initialLive);
  const [now, setNow] = useState(serverNow);
  // Relecture en échec (réseau, session...).
  const [pollError, setPollError] = useState<string | null>(null);
  // Paramètres de l'encodeur, chargés à la demande.
  const [ingest, setIngest] = useState<IngestInfo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Commande en attente de confirmation, envoi en cours et messages.
  const [open, setOpen] = useState<LiveCommand | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Relecture régulière tant que l'état peut changer, seulement quand l'onglet est visible.
  useEffect(() => {
    // Direct annulé ou replay établi : plus rien à suivre.
    if (!isActive(live.status)) return;
    // Faux une fois la page quittée : une réponse tardive est alors ignorée.
    let alive = true;
    // Une relecture.
    const poll = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const fresh = await bff<AdminLive>(`/bff/api/admin/lives/${live.id}`);
        if (!alive) return;
        setLive(fresh);
        setPollError(null);
      } catch (error) {
        if (alive) setPollError(errorMessage(error));
      }
      if (alive) setNow(Date.now());
    };
    // Toutes les 10 secondes, et au retour sur l'onglet.
    const timer = window.setInterval(() => void poll(), POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener('visibilitychange', onVisible);
    // Nettoyage quand on quitte la page ou que le statut change.
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [bff, live.id, live.status]);

  // Commandes possibles et affichages qui en dépendent.
  const commands = availableCommands(live.status, canOperate);
  const keyAllowed = canShowKey(live.status, canOperate);
  const alertOn = archiveAlert(live, now);
  const dialog = open ? CONFIRMATIONS[open] : undefined;

  // Envoie une commande à l'API.
  const send = async (command: LiveCommand) => {
    setBusy(true);
    try {
      const updated = await bff<AdminLive>(`/bff/api/admin/lives/${live.id}/${command}`, {
        method: 'POST',
      });
      setLive(updated);
      setNow(Date.now());
      setMessage(COMMAND_DONE[command]);
    } catch (error) {
      // Refus de l'API (encodeur éteint, statut changé entre-temps...) : message, puis état relu.
      setProblem(errorMessage(error));
      if (error instanceof BffError && error.status === 409)
        await bff<AdminLive>(`/bff/api/admin/lives/${live.id}`)
          .then(setLive)
          .catch(() => undefined);
    } finally {
      setBusy(false);
      setOpen(null);
    }
  };

  // Bouton d'une commande : confirmation d'abord si besoin.
  const start = (command: LiveCommand) => {
    setMessage(null);
    setProblem(null);
    if (CONFIRMATIONS[command]) setOpen(command);
    else void send(command);
  };

  // Demande la clé à l'API (chaque consultation est notée dans le journal d'audit).
  const showKey = async () => {
    setProblem(null);
    setCopied(null);
    try {
      setIngest(await bff<IngestInfo>(`/bff/api/admin/lives/${live.id}/ingest`));
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  // Copie une valeur dans le presse-papiers.
  const copy = async (value: string, done: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(done);
    } catch {
      setCopied('Copie impossible : sélectionnez le texte et copiez-le à la main.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Alerte des 12 heures : YouTube ne garde pas l'archive d'un direct plus long. */}
      {alertOn && (
        <div role="alert" className={alertClass}>
          <p className="font-bold">
            Ce direct dure depuis {live.startedAt ? elapsed(live.startedAt, now) : ALERT_THRESHOLD}.
          </p>
          <p className="mt-1">
            Au-delà de 12 heures, YouTube ne garde pas de replay. Terminez ce direct puis
            planifiez-en un autre pour continuer.
          </p>
        </div>
      )}
      {/* Problème signalé par la vérification automatique de l'API. */}
      {live.lastError && !alertOn && (
        <div className={alertClass}>
          <p className="font-bold">Problème signalé</p>
          <p className="mt-1">{live.lastError}</p>
        </div>
      )}
      {/* État du direct. */}
      <section aria-labelledby="etat-titre" className="rounded border border-encre-douce/30 p-4">
        <h2 id="etat-titre" className="text-lg font-bold">
          État
        </h2>
        <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Statut</dt>
          <dd data-testid="statut-direct">
            <LiveStatusBadge status={live.status} />
          </dd>
          <dt className="font-semibold">Chaîne</dt>
          <dd>{live.channel?.name ?? 'Aucune'}</dd>
          <dt className="font-semibold">Début prévu</dt>
          <dd>{formatDateTime(live.scheduledStartAt)}</dd>
          {live.startedAt && (
            <>
              <dt className="font-semibold">Début réel</dt>
              <dd>{formatDateTime(live.startedAt)}</dd>
            </>
          )}
          {live.status === 'EN_DIRECT' && live.startedAt && (
            <>
              <dt className="font-semibold">Durée</dt>
              <dd>{elapsed(live.startedAt, now)}</dd>
            </>
          )}
          {live.endedAt && (
            <>
              <dt className="font-semibold">Fin</dt>
              <dd>{formatDateTime(live.endedAt)}</dd>
            </>
          )}
          <dt className="font-semibold">Page du site</dt>
          <dd>
            <code>/directs/{live.slug}</code>
          </dd>
        </dl>
        {/* Suivi automatique. */}
        <p className={hintClass}>
          {isActive(live.status)
            ? 'L’état est relu toutes les 10 secondes.'
            : 'Ce direct n’évolue plus.'}
          {live.checkedAt
            ? ` Dernière vérification chez YouTube : ${formatDateTime(live.checkedAt)}.`
            : ''}
        </p>
        {pollError && (
          <p className={`mt-2 ${alertClass}`}>L’état n’a pas pu être relu : {pollError}</p>
        )}
      </section>
      {/* Paramètres de l'encodeur. */}
      {keyAllowed && (
        <section aria-labelledby="cle-titre" className="rounded border border-encre-douce/30 p-4">
          <h2 id="cle-titre" className="text-lg font-bold">
            Paramètres de l’encodeur
          </h2>
          <p className={hintClass}>
            La clé est secrète : chaque affichage est noté dans le journal d’audit. Ne la partagez
            pas et masquez-la après usage.
          </p>
          {ingest ? (
            <div className="mt-4 space-y-4">
              {/* Adresse du serveur. */}
              <div>
                <label htmlFor="ingest-serveur" className={labelClass}>
                  Adresse du serveur
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="ingest-serveur"
                    type="text"
                    readOnly
                    value={ingest.serverUrl}
                    className={`${inputClass} flex-1 font-mono`}
                  />
                  <button
                    type="button"
                    className={`${secondaryButton} mt-1`}
                    onClick={() => void copy(ingest.serverUrl, 'Adresse copiée.')}
                  >
                    Copier l’adresse
                  </button>
                </div>
              </div>
              {/* Clé de diffusion. */}
              <div>
                <label htmlFor="ingest-cle" className={labelClass}>
                  Clé de diffusion
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="ingest-cle"
                    type="text"
                    readOnly
                    autoComplete="off"
                    spellCheck={false}
                    value={ingest.streamKey}
                    className={`${inputClass} flex-1 font-mono`}
                  />
                  <button
                    type="button"
                    className={`${secondaryButton} mt-1`}
                    onClick={() => void copy(ingest.streamKey, 'Clé copiée.')}
                  >
                    Copier la clé
                  </button>
                </div>
              </div>
              <button
                type="button"
                className={secondaryButton}
                onClick={() => {
                  setIngest(null);
                  setCopied(null);
                }}
              >
                Masquer la clé
              </button>
              {/* Résultat de la copie. */}
              <p role="status" className="text-sm font-semibold">
                {copied}
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={!hydrated}
              className={`${secondaryButton} mt-4`}
              onClick={() => void showKey()}
            >
              Afficher la clé de diffusion
            </button>
          )}
        </section>
      )}
      {/* Commandes. */}
      {commands.length > 0 && (
        <section
          aria-labelledby="commandes-titre"
          className="rounded border border-encre-douce/30 p-4"
        >
          <h2 id="commandes-titre" className="text-lg font-bold">
            Commandes
          </h2>
          {live.status === 'PLANIFIE' && (
            <p className={hintClass}>
              Démarrez l’encodeur avec la clé ci-dessus, puis lancez le test privé pour vérifier
              l’image avant de démarrer le direct.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-3">
            {commands.map((command) => (
              <button
                key={command}
                type="button"
                disabled={!hydrated || busy}
                onClick={() => start(command)}
                className={CONFIRMATIONS[command]?.danger ? dangerButton : primaryButton}
              >
                {COMMAND_LABELS[command]}
              </button>
            ))}
          </div>
        </section>
      )}
      {/* Résultat de la dernière commande. */}
      {message && (
        <p role="status" className={successClass}>
          {message}
        </p>
      )}
      {problem && (
        <p role="alert" className={alertClass}>
          {problem}
        </p>
      )}
      {/* Confirmation. */}
      <Dialog
        role={dialog?.danger ? 'alertdialog' : 'dialog'}
        title={dialog?.title ?? ''}
        open={open !== null}
        onClose={() => setOpen(null)}
      >
        <p>{dialog?.text}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            className={dialog?.danger ? dangerButton : primaryButton}
            onClick={() => open && void send(open)}
          >
            {busy ? 'Envoi…' : dialog?.confirm}
          </button>
          <button type="button" className={secondaryButton} onClick={() => setOpen(null)}>
            Retour
          </button>
        </div>
      </Dialog>
    </div>
  );
}
