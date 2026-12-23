// File de tâches : ce que l'API fait en arrière-plan (analyse antivirus des fichiers, envoi de la
// lettre d'information). Une tâche qui échoue est réessayée plusieurs fois, avec des pauses de
// plus en plus longues. Celles qui ont échoué à chaque essai apparaissent ici, avec leur dernière
// erreur, et peuvent être relancées une fois la cause réparée.

// Types des métadonnées.
import type { Metadata } from 'next';
// Vérification des permissions.
import { can } from '@ortm/domain';
// Composants.
import { AccessDenied } from '../../../components/access-denied';
import { AutoRefresh } from '../../../components/auto-refresh';
import { JobRetryButton } from '../../../components/job-retry-button';
// Libellés et acteur.
import { formatDateTime, toActor } from '../../../lib/labels';
// Données de l'API.
import { requireActor, serverApi } from '../../../lib/server/api';
// Forme de la réponse.
import type { QueueOverview } from '../../../lib/types';

// Titre de l'onglet.
export const metadata: Metadata = { title: 'File de tâches' };

// Page.
export default async function QueuePage() {
  // Personne connectée, qui doit pouvoir suivre la file.
  const me = await requireActor();
  if (!can(toActor(me), 'jobs:manage')) return <AccessDenied permission="jobs:manage" />;
  // État des files et dernières tâches abandonnées.
  const { queues, failures } = await serverApi<QueueOverview>('/admin/jobs');
  // Du travail en cours : la page se relit toute seule.
  const busy = queues.some((queue) => queue.queued + queue.active > 0);

  return (
    <main id="contenu" className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-3xl font-bold text-encre">File de tâches</h1>
      <p className="mt-2 text-encre-douce">
        Les travaux longs de l’API, faits en arrière-plan et réessayés en cas d’échec.
      </p>
      {busy && <AutoRefresh intervalMs={5000} />}
      {/* État de chaque file. */}
      <table className="mt-6 w-full border-collapse text-left">
        <caption className="sr-only">État des files</caption>
        <thead>
          <tr className="border-b border-encre-douce/40">
            <th scope="col" className="py-2 pr-3">
              File
            </th>
            <th scope="col" className="py-2 pr-3">
              En attente
            </th>
            <th scope="col" className="py-2 pr-3">
              En cours
            </th>
            <th scope="col" className="py-2 pr-3">
              Abandonnées
            </th>
            <th scope="col" className="py-2">
              Gardées 7 jours
            </th>
          </tr>
        </thead>
        <tbody>
          {queues.map((queue) => (
            <tr key={queue.name} className="border-b border-encre-douce/20">
              <th scope="row" className="py-2 pr-3 font-normal">
                {queue.label}
              </th>
              <td className="py-2 pr-3">{queue.queued}</td>
              <td className="py-2 pr-3">{queue.active}</td>
              <td className={`py-2 pr-3 ${queue.failed > 0 ? 'font-semibold text-rouge-700' : ''}`}>
                {queue.failed}
              </td>
              <td className="py-2">{queue.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* Tâches abandonnées. */}
      <h2 className="mt-10 text-xl font-bold">Tâches abandonnées</h2>
      <p role="status" className="mt-2 text-encre-douce">
        {failures.length === 0
          ? 'Aucune tâche abandonnée.'
          : 'Ces tâches ont échoué à chaque essai. Réparez la cause, puis relancez-les.'}
      </p>
      {failures.length > 0 && (
        <ul className="mt-3 space-y-3">
          {failures.map((job) => (
            <li key={job.id} className="rounded border border-encre-douce/30 bg-papier p-4">
              <p className="font-semibold">{job.label}</p>
              <p className="mt-1 text-sm text-encre-douce">
                {job.attempts} essai{job.attempts > 1 ? 's' : ''}
                {job.failedAt ? `, dernier échec le ${formatDateTime(job.failedAt)}` : ''}
              </p>
              <p className="mt-2 break-words">
                <span className="sr-only">Dernière erreur : </span>
                <code>{job.error}</code>
              </p>
              <div className="mt-3">
                <JobRetryButton job={job} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
