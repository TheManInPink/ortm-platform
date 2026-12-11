// Route POST /api/revalidate, appelée par l'API après chaque publication.
// Elle invalide les étiquettes de cache demandées (« articles », « reglages »...) : les pages
// concernées sont reconstruites à la visite suivante, sans attendre leur durée de vie.
// Elle est protégée par un secret partagé avec l'API (REVALIDATE_SECRET), envoyé dans
// l'en-tête « Authorization: Bearer ... ».

// Comparaison en temps constant et empreinte.
import { createHash, timingSafeEqual } from 'node:crypto';
// Invalidation du cache de Next.js.
import { revalidateTag } from 'next/cache';
// Liste des contenus permis, partagée avec l'API.
import { siteRevalidationSchema } from '@ortm/domain';

// Empreinte SHA-256 : deux textes de longueurs différentes deviennent comparables en temps
// constant (timingSafeEqual exige deux tampons de même taille).
function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Le secret reçu est-il le bon ?
function authorized(header: string | null, secret: string): boolean {
  // Forme attendue : « Bearer <secret> ».
  const received = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  // Comparaison qui ne révèle rien par son temps de réponse.
  return timingSafeEqual(digest(received), digest(secret));
}

// Réponse JSON sans mise en cache.
function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
}

// Appel de l'API.
export async function POST(request: Request): Promise<Response> {
  // Sans secret configuré, la route est fermée : personne ne peut vider le cache.
  const secret = process.env['REVALIDATE_SECRET'];
  if (!secret) return json({ message: 'Rafraîchissement non configuré' }, 503);
  // Mauvais secret.
  if (!authorized(request.headers.get('authorization'), secret))
    return json({ message: 'Non autorisé' }, 401);
  // Corps : liste des contenus modifiés.
  const parsed = siteRevalidationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ message: 'Requête invalide' }, 400);
  // Invalidation immédiate (expire: 0) : la visite suivante attend la nouvelle version, au
  // lieu de recevoir encore l'ancienne. C'est le réglage conseillé pour un appel extérieur.
  for (const content of parsed.data.contents) revalidateTag(content, { expire: 0 });
  // On répond ce qui a été fait, avec l'identifiant de l'appel pour les journaux.
  console.info(
    `Cache invalidé (${parsed.data.contents.join(', ')}), requête ${request.headers.get('x-request-id') ?? 'inconnue'}`,
  );
  return json({ revalidated: parsed.data.contents, now: Date.now() }, 200);
}
