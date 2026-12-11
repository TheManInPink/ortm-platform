// Filtres jour, mois et année des communiqués du Conseil des ministres.
// C'est un simple formulaire GET vers /communiques : il marche sans JavaScript, et le résultat
// a une adresse qu'on peut partager.

// Noms des mois.
import { monthName } from '../lib/format';
// Styles.
import { inputClass, labelClass, primaryButton } from './styles';

// Propriétés du formulaire.
export interface CommuniqueFiltersProps {
  // Années qui ont au moins un communiqué, de la plus récente à la plus ancienne.
  years: number[];
  // Valeurs déjà choisies (page /communiques), vides ailleurs.
  values?: { jour?: number; mois?: number; annee?: number };
  // Préfixe des identifiants : le formulaire peut apparaître deux fois sur la même page.
  idPrefix: string;
}

// Jours possibles dans un mois.
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1);
// Mois de l'année.
const MONTH_NUMBERS = Array.from({ length: 12 }, (_, index) => index + 1);

// Composant serveur.
export function CommuniqueFilters({ years, values = {}, idPrefix }: CommuniqueFiltersProps) {
  return (
    <form action="/communiques" method="get" className="grid gap-3 sm:grid-cols-4 sm:items-end">
      {/* Jour. */}
      <div>
        <label htmlFor={`${idPrefix}-jour`} className={labelClass}>
          Jour
        </label>
        <select
          id={`${idPrefix}-jour`}
          name="jour"
          defaultValue={values.jour ?? ''}
          className={inputClass}
        >
          <option value="">Tous</option>
          {DAYS.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
      </div>
      {/* Mois. */}
      <div>
        <label htmlFor={`${idPrefix}-mois`} className={labelClass}>
          Mois
        </label>
        <select
          id={`${idPrefix}-mois`}
          name="mois"
          defaultValue={values.mois ?? ''}
          className={inputClass}
        >
          <option value="">Tous</option>
          {MONTH_NUMBERS.map((month) => (
            <option key={month} value={month}>
              {monthName(month)}
            </option>
          ))}
        </select>
      </div>
      {/* Année : seulement celles qui ont des communiqués. */}
      <div>
        <label htmlFor={`${idPrefix}-annee`} className={labelClass}>
          Année
        </label>
        <select
          id={`${idPrefix}-annee`}
          name="annee"
          defaultValue={values.annee ?? ''}
          className={inputClass}
        >
          <option value="">Toutes</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </div>
      {/* Envoi. */}
      <button type="submit" className={primaryButton}>
        Rechercher
      </button>
    </form>
  );
}
