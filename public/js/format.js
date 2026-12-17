// Dates et durées au format du site : « mardi 12 janvier », « 14 h 30 ».
// La base stocke les dates en UTC ; on les affiche toujours à l'heure de
// Paris, quel que soit le réglage de l'appareil.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
// Dans ce fichier, une « Date » est un objet Date de JavaScript : un instant
// précis, sans fuseau horaire. Le fuseau n'intervient qu'à l'affichage.

// Fuseau horaire du café, utilisé pour tous les affichages.
const FUSEAU = 'Europe/Paris';
// Formats réutilisés (les créer une seule fois est plus rapide) :
// « mardi 12 janvier », « 14:30 », et « 2026-12-08 » (le format canadien
// en-CA donne justement l'ordre année-mois-jour).
const formatJour = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, weekday: 'long', day: 'numeric', month: 'long' });
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
const formatCle = new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * Écrit le jour d'une date, à l'heure de Paris.
 *
 * @param {Date} date  l'instant à afficher
 * @returns {string} ex. « mardi 12 janvier » (et « vendredi 1er janvier »)
 */
export function jour(date) {
  return formatJour.format(date).replace(/ 1 /, ' 1er ');
}

/**
 * Écrit l'heure d'une date, à l'heure de Paris, sans les minutes si elles
 * valent zéro.
 *
 * @param {Date} date  l'instant à afficher
 * @returns {string} ex. « 14 h » ou « 14 h 30 »
 */
export function heure(date) {
  const parties = Object.fromEntries(formatHeure.formatToParts(date).map((partie) => [partie.type, partie.value]));
  const heures = Number(parties.hour);
  return parties.minute === '00' ? `${heures} h` : `${heures} h ${parties.minute}`;
}

/**
 * Écrit une durée.
 *
 * @param {number} minutes  durée en minutes (entier positif)
 * @returns {string} 90 → « 1 h 30 », 60 → « 1 h », 30 → « 30 min »
 */
export function duree(minutes) {
  const heures = Math.floor(minutes / 60);
  const minutesEnPlus = minutes % 60;
  if (heures === 0) return `${minutesEnPlus} min`;
  return minutesEnPlus ? `${heures} h ${minutesEnPlus}` : `${heures} h`;
}

/**
 * Écrit l'heure de début et de fin d'une séance.
 *
 * @param {Date} debut  début de la séance
 * @param {number} dureeMinutes  durée de la séance, en minutes
 * @returns {string} ex. « De 14 h à 15 h 30 »
 */
export function horaire(debut, dureeMinutes) {
  const fin = new Date(debut.getTime() + dureeMinutes * 60000);
  return `De ${heure(debut)} à ${heure(fin)}`;
}

/**
 * Écrit le jour et l'heure d'une séance : rappel complet dans les messages.
 *
 * @param {Date} debut  début de la séance
 * @returns {string} ex. « mardi 12 janvier à 14 h »
 */
export function moment(debut) {
  return `${jour(debut)} à ${heure(debut)}`;
}

/**
 * Donne le jour d'une date (à Paris) sous une forme qui sert de clé pour
 * regrouper les séances par jour.
 *
 * @param {Date} date  l'instant à classer
 * @returns {string} ex. « 2026-12-08 »
 */
export function cleJour(date) {
  return formatCle.format(date);
}

// --- Saisie d'une date et d'une heure (formulaire de séance) ---------------

// Format qui découpe un instant en année, mois, jour, heure et minute à Paris.
const formatComplet = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/**
 * Découpe un instant en ses parties, telles qu'on les lit sur une horloge
 * à Paris.
 *
 * @param {Date} date  l'instant à découper
 * @returns {{annee: number, mois: number, jour: number, heure: number, minute: number}}
 *   les parties en nombres ; mois va de 1 (janvier) à 12
 */
function partiesParis(date) {
  const parties = Object.fromEntries(formatComplet.formatToParts(date).map((partie) => [partie.type, partie.value]));
  return {
    annee: +parties.year, mois: +parties.month, jour: +parties.day,
    heure: +parties.hour, minute: +parties.minute,
  };
}

/**
 * Calcule l'écart entre l'heure de Paris et l'heure UTC à un instant donné :
 * 1 h en hiver, 2 h en été (on ne le code pas en dur).
 *
 * @param {Date} date  l'instant voulu (l'écart change avec la saison)
 * @returns {number} l'écart en millisecondes (3 600 000 en hiver,
 *   7 200 000 en été)
 */
function decalageParis(date) {
  const parties = partiesParis(date);
  const commeSiUTC = Date.UTC(parties.annee, parties.mois - 1, parties.jour, parties.heure, parties.minute);
  return commeSiUTC - Math.floor(date.getTime() / 60000) * 60000;
}

/**
 * Transforme le jour et l'heure saisis dans le formulaire de séance (heure
 * de Paris) en un instant précis, quel que soit le fuseau de l'appareil.
 *
 * @param {string} jourTexte  jour au format « AAAA-MM-JJ », ex. « 2027-01-12 »
 * @param {string} heureTexte  heure au format « HH:MM », ex. « 14:00 »
 * @returns {Date} l'instant correspondant
 * @throws {RangeError} si un texte est vide ou pas numérique (ex. '' ou 'abc').
 *   Attention : des nombres hors limites ne lèvent PAS d'erreur, ils
 *   débordent sans prévenir (mois 13 → janvier de l'année suivante, 99:99 →
 *   plus de 4 jours plus tard). L'appelant doit donc vérifier la saisie
 *   avant : seance.js contrôle le format, et ses heures viennent d'une liste.
 */
export function dateDepuisChamps(jourTexte, heureTexte) {
  const [annee, mois, jourDuMois] = jourTexte.split('-').map(Number);
  const [heures, minutes] = heureTexte.split(':').map(Number);
  // « naïf » : l'heure saisie traitée comme si c'était l'heure UTC.
  const naif = Date.UTC(annee, mois - 1, jourDuMois, heures, minutes);
  // Deux passes : la seconde corrige le cas où le changement d'heure tombe
  // entre l'estimation et le résultat.
  let instant = naif - decalageParis(new Date(naif));
  instant = naif - decalageParis(new Date(instant));
  return new Date(instant);
}

/**
 * L'inverse de dateDepuisChamps() : donne le jour et l'heure à mettre dans
 * le formulaire de séance pour un instant, à l'heure de Paris.
 *
 * @param {Date} date  début de la séance
 * @returns {{jour: string, heure: string}} ex. { jour: '2027-01-12', heure: '14:00' }
 */
export function champsDepuisDate(date) {
  const parties = partiesParis(date);
  /**
   * Écrit un nombre sur deux chiffres : les champs du formulaire l'attendent.
   * @param {number} nombre  ex. 7
   * @returns {string} ex. « 07 »
   */
  const deuxChiffres = (nombre) => String(nombre).padStart(2, '0');
  return {
    jour: `${parties.annee}-${deuxChiffres(parties.mois)}-${deuxChiffres(parties.jour)}`,
    heure: `${deuxChiffres(parties.heure)}:${deuxChiffres(parties.minute)}`,
  };
}

/**
 * Écrit le titre d'un jour dans la liste des séances.
 * Limite connue : « demain » est calculé comme maintenant + 24 h ; le soir
 * de la veille d'un changement d'heure, le titre peut être décalé d'un jour.
 *
 * @param {Date} date  un instant du jour à titrer
 * @returns {string} « Aujourd’hui, mardi 8 décembre », « Demain, mercredi
 *   9 décembre » ou « Jeudi 10 décembre »
 */
export function titreJour(date) {
  const maintenant = new Date();
  const demain = new Date(maintenant.getTime() + 24 * 3600 * 1000);
  const texte = jour(date);
  if (cleJour(date) === cleJour(maintenant)) return `Aujourd’hui, ${texte}`;
  if (cleJour(date) === cleJour(demain)) return `Demain, ${texte}`;
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}
