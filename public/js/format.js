// Dates et durées au format du site : « mardi 12 janvier », « 14 h 30 ».
// La base stocke les dates en UTC ; on les affiche toujours à l'heure de
// Paris, quel que soit le réglage de l'appareil.

const FUSEAU = 'Europe/Paris';
const formatJour = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, weekday: 'long', day: 'numeric', month: 'long' });
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
const formatCle = new Intl.DateTimeFormat('en-CA', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' });

// « mardi 12 janvier » (et « vendredi 1er janvier »)
export function jour(date) {
  return formatJour.format(date).replace(/ 1 /, ' 1er ');
}

// « 14 h » ou « 14 h 30 »
export function heure(date) {
  const parties = Object.fromEntries(formatHeure.formatToParts(date).map((p) => [p.type, p.value]));
  const h = Number(parties.hour);
  return parties.minute === '00' ? `${h} h` : `${h} h ${parties.minute}`;
}

// 90 → « 1 h 30 », 60 → « 1 h », 30 → « 30 min »
export function duree(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m}` : `${h} h`;
}

// « De 14 h à 15 h 30 »
export function horaire(debut, dureeMinutes) {
  const fin = new Date(debut.getTime() + dureeMinutes * 60000);
  return `De ${heure(debut)} à ${heure(fin)}`;
}

// « mardi 12 janvier à 14 h » : rappel complet dans les messages
export function moment(debut) {
  return `${jour(debut)} à ${heure(debut)}`;
}

// Clé « 2026-12-08 » (jour à Paris) pour regrouper les séances par jour
export function cleJour(date) {
  return formatCle.format(date);
}

// --- Saisie d'une date et d'une heure (formulaire de séance) ---------------

const formatComplet = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function partiesParis(date) {
  const p = Object.fromEntries(formatComplet.formatToParts(date).map((x) => [x.type, x.value]));
  return { an: +p.year, mois: +p.month, jour: +p.day, heure: +p.hour, minute: +p.minute };
}

// Écart entre l'heure de Paris et l'heure UTC à un instant donné, en
// millisecondes : 1 h en hiver, 2 h en été (on ne le code pas en dur).
function decalageParis(date) {
  const p = partiesParis(date);
  const commeSiUTC = Date.UTC(p.an, p.mois - 1, p.jour, p.heure, p.minute);
  return commeSiUTC - Math.floor(date.getTime() / 60000) * 60000;
}

// Champs du formulaire (« 2027-01-12 », « 14:00 », heure de Paris) → Date
export function dateDepuisChamps(jourTexte, heureTexte) {
  const [an, mois, jourDuMois] = jourTexte.split('-').map(Number);
  const [h, m] = heureTexte.split(':').map(Number);
  const naif = Date.UTC(an, mois - 1, jourDuMois, h, m);
  // Deux passes : la seconde corrige le cas où le changement d'heure tombe
  // entre l'estimation et le résultat.
  let instant = naif - decalageParis(new Date(naif));
  instant = naif - decalageParis(new Date(instant));
  return new Date(instant);
}

// Date → champs du formulaire, à l'heure de Paris
export function champsDepuisDate(date) {
  const p = partiesParis(date);
  const deux = (n) => String(n).padStart(2, '0');
  return {
    jour: `${p.an}-${deux(p.mois)}-${deux(p.jour)}`,
    heure: `${deux(p.heure)}:${deux(p.minute)}`,
  };
}

// Titre d'un jour : « Aujourd'hui, mardi 8 décembre », « Demain, ... », « Jeudi 10 décembre »
export function titreJour(date) {
  const maintenant = new Date();
  const demain = new Date(maintenant.getTime() + 24 * 3600 * 1000);
  const texte = jour(date);
  if (cleJour(date) === cleJour(maintenant)) return `Aujourd’hui, ${texte}`;
  if (cleJour(date) === cleJour(demain)) return `Demain, ${texte}`;
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}
