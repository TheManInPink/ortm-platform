// Petit compteur en mémoire : pas plus de « max » passages par minute. Pendant une panne, la même
// erreur peut arriver des milliers de fois : quelques exemplaires suffisent pour la comprendre.
export function perMinute(max: number, now: () => number = Date.now): () => boolean {
  // Début de la minute en cours et nombre de passages.
  let start = now();
  let count = 0;
  // Vrai si le passage est permis.
  return () => {
    // Nouvelle minute : on repart de zéro.
    if (now() - start >= 60_000) {
      start = now();
      count = 0;
    }
    count += 1;
    return count <= max;
  };
}
