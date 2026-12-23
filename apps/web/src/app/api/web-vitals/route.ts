// Route POST /api/web-vitals : reçoit les mesures de vitesse d'une page (Web Vitals) et les passe à
// l'API, qui en fait des métriques. Le navigateur ne connaît pas l'adresse de l'API, et l'API ne
// voit jamais celle du visiteur : on ne transmet que le type de page et les valeurs.

// Contrôles communs aux envois des pages.
import { emptyAnswer, perMinute, readPageJson } from '@ortm/observability/server';
// Forme des mesures, partagée avec l'API.
import { webVitalsSchema } from '@ortm/domain';
// Adresse de l'API et secret du serveur du site.
import { apiUrl } from '../../../lib/api';
import { serverHeaders } from '../../../lib/visitor';

// 600 lots par minute au plus : au-delà, un échantillon suffit pour des statistiques.
const allowed = perMinute(600);

// Réception d'un lot.
export async function POST(request: Request): Promise<Response> {
  // Origine, débit, taille et lecture.
  const received = await readPageJson(request, allowed);
  if ('refusal' in received) return received.refusal;
  // Forme stricte : aucun champ en plus.
  const parsed = webVitalsSchema.safeParse(received.body);
  if (!parsed.success) return emptyAnswer(400);
  // Transmission à l'API. Une mesure perdue n'est pas grave : on n'insiste pas.
  await fetch(`${apiUrl()}/api/v1/web-vitals`, {
    method: 'POST',
    headers: {
      ...serverHeaders(),
      'content-type': 'application/json',
      'x-request-id': request.headers.get('x-request-id') ?? crypto.randomUUID(),
    },
    body: JSON.stringify(parsed.data),
    cache: 'no-store',
    signal: AbortSignal.timeout(3000),
  }).catch(() => undefined);
  return emptyAnswer(204);
}
