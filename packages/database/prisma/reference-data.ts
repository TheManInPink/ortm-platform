// Données de référence extraites du cahier des charges ORTM.
// Elles ne sont écrites qu'ici : le site les lit depuis l'API et elles restent administrables.

// Catégories d'actualité. « Malii » (doublon manifeste de « Mali ») est volontairement écarté.
export const CATEGORIES: string[] = [
  'Politique',
  'Économie',
  'Société',
  'Mali',
  'Internationale',
  'Sport',
  'Culture',
  'Musique',
  'Cinéma',
  'Santé',
  'TIC',
  'Divertissement',
  'Deuil',
];

// Régions [nom, chef-lieu] : 19 régions administratives.
export const REGIONS: [name: string, capital: string][] = [
  ['Bandiagara', 'Bandiagara'],
  ['Bougouni', 'Bougouni'],
  ['Dioïla', 'Dioïla'],
  ['Douentza', 'Douentza'],
  ['Gao', 'Gao'],
  ['Kayes', 'Kayes'],
  ['Kidal', 'Kidal'],
  ['Kita', 'Kita'],
  ['Koulikoro', 'Koulikoro'],
  ['Koutiala', 'Koutiala'],
  ['Ménaka', 'Ménaka'],
  ['Mopti', 'Mopti'],
  ['Nara', 'Nara'],
  ['Nioro', 'Nioro du Sahel'],
  ['San', 'San'],
  ['Ségou', 'Ségou'],
  ['Sikasso', 'Sikasso'],
  ['Taoudénit', 'Taoudéni'],
  ['Tombouctou', 'Tombouctou'],
];

// District, distinct des régions.
export const DISTRICT = 'District de Bamako';

// Chaînes [code, nom, slug, famille, adresse historique].
export const CHANNELS: [
  code: string,
  name: string,
  slug: string,
  type: 'TELEVISION' | 'RADIO',
  websiteUrl: string,
][] = [
  ['ORTM1', 'ORTM 1', 'ortm1', 'TELEVISION', 'https://www.ortm.ml/ortm1'],
  ['ORTM2', 'ORTM 2', 'ortm2', 'TELEVISION', 'https://www.ortm.ml/ortm2'],
  ['RADIO_MALI', 'Radio Mali', 'radiomali', 'RADIO', 'https://www.ortm.ml/radiomali'],
  ['CHAINE2', 'Chaîne 2', 'radiochaine2', 'RADIO', 'https://www.ortm.ml/radiochaine2'],
  ['RADIO_RURALE', 'Radio Rurale', 'radiorural', 'RADIO', 'https://www.ortm.ml/radiorural'],
];

// Créneaux des journaux télévisés [slug, libellé, heure, code de chaîne].
export const NEWSCAST_SLOTS: [slug: string, label: string, time: string, channel: string][] = [
  ['jt-13h', 'Journal de 13H', '13:00', 'ORTM1'],
  ['jt-18h-don-kibaru', '18H Don Kibaru', '18:00', 'ORTM1'],
  ['jt-18h30-kibaru', '18H30 Kibaru', '18:30', 'ORTM2'],
  ['jt-19h30', 'Journal de 19H30', '19:30', 'ORTM2'],
  ['jt-20h', 'Journal de 20H', '20:00', 'ORTM1'],
  ['jt-23h30', 'Journal de 23H30', '23:30', 'ORTM1'],
];

// Description d'une émission de référence.
export interface ProgramSeed {
  // Titre.
  title: string;
  // Code de chaîne.
  channel: string;
  // Animation, si connue.
  host?: string;
  // Région, si connue.
  region?: string;
  // Présente dans la rubrique Sport.
  sport?: boolean;
}

// Émissions citées dans le cahier des charges.
export const PROGRAMS: ProgramSeed[] = [
  // Radio Mali : journaux parlés.
  { title: 'Le JP de 07 h 00', channel: 'RADIO_MALI' },
  { title: 'Le JP de 09 h 00', channel: 'RADIO_MALI' },
  { title: 'Le JP de 13 h 00', channel: 'RADIO_MALI' },
  { title: 'Le JP de 19 h 30', channel: 'RADIO_MALI' },
  // Radio Mali : magazines.
  { title: 'Culture et Développement', channel: 'RADIO_MALI' },
  { title: 'Surface Littéraire', channel: 'RADIO_MALI' },
  { title: 'Justice et Justiciables', channel: 'RADIO_MALI' },
  { title: 'RMW « Retro Musical du Weekend »', channel: 'RADIO_MALI' },
  { title: 'Contes et légendes du Mali « Fils de Djéli Baba »', channel: 'RADIO_MALI' },
  { title: 'Le grand Format', channel: 'RADIO_MALI' },
  // Chaîne 2.
  {
    title: 'Belle Époque',
    channel: 'CHAINE2',
    host: 'Aguibou Coulibaly',
    region: 'Koulikoro',
  },
  { title: 'Infos-Cité', channel: 'CHAINE2' },
  { title: 'Tchi-baw-baw', channel: 'CHAINE2', sport: true },
  { title: 'Magazine des Sports', channel: 'CHAINE2', sport: true },
  // Radio Rurale.
  { title: 'Coup d’œil', channel: 'RADIO_RURALE' },
  { title: 'Poï kan Poï', channel: 'RADIO_RURALE' },
  // Émissions sportives : la chaîne de diffusion reste à confirmer par l'ORTM.
  { title: 'Performance', channel: 'ORTM1', sport: true },
  { title: 'Mondial Sports', channel: 'ORTM1', sport: true },
  { title: 'Farikolo Niènadjè', channel: 'ORTM1', sport: true },
  { title: 'Sports et Musique', channel: 'ORTM1', sport: true },
];

// Paramètres initiaux du site.
export const SETTINGS: Record<string, string | boolean | null> = {
  'site.name': 'Office de Radio et Télévision du Mali',
  'site.logoMediaId': null,
  'site.communiquePhotoMediaId': null,
  'contact.address': 'Rue de la Marne, Bozola, BP 171 Bamako, Mali',
  'contact.phone': '+223 20 21 20 19',
  'contact.email': 'ortmortmml@gmail.com',
  'social.facebook': 'https://www.facebook.com/ortmofficiel',
  // Adresse X à confirmer par l'ORTM.
  'social.x': null,
  'social.youtube': 'https://www.youtube.com/@ORTMRN1957',
  // Principe des quatre yeux : on ne relit pas son propre article.
  'editorial.fourEyes': true,
};
