// Page « Créer une séance » (seance.html) et « Modifier la séance » (seance.html?id=12).
//
// Les vérifications reprennent les contraintes de la table ateliers, pour un
// message clair tout de suite. La base refuse de toute façon ce qui est hors
// règles, et seuls les bénévoles ont le droit d'écrire (règles RLS).
// Page réservée aux bénévoles (exigerBenevole).
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
import { supabase } from './supabase.js';
import { demarrerPage, exigerBenevole } from './auth.js';
import {
  afficherMessage, effacerMessage, preparerMessage, messageErreur, erreurChamp, patienter,
} from './outils.js';
import { dateDepuisChamps, champsDepuisDate, cleJour, moment } from './format.js';
import { confirmer } from './dialogue.js';

const formulaire = document.getElementById('formulaire');
const zoneMessage = document.getElementById('zone-message');
const chargement = document.getElementById('chargement');
/**
 * Raccourci pour trouver un élément de la page.
 * @param {string} id  l'id de l'élément, ex. 'titre'
 * @returns {HTMLElement|null} l'élément, ou null s'il n'existe pas
 */
const champParId = (id) => document.getElementById(id);

// « ?id=12 » dans l'adresse : modification de la séance 12. Absent : création.
// idSeance vaut null si le paramètre est absent ou mal formé.
const parametre = new URLSearchParams(window.location.search).get('id');
const idSeance = /^\d{1,9}$/.test(parametre ?? '') ? Number(parametre) : null;

let original = null; // la séance telle qu'elle est en base (modification)
let inscrits = 0;    // nombre d'inscrits à cette séance (0 en création)

// Durées proposées dans la liste, en minutes (règle de la base : multiple de 30).
const DUREES = [30, 60, 90, 120, 150, 180];
// Champs dont on efface le message d'erreur avant chaque nouvelle vérification.
const CHAMPS = ['titre', 'description', 'categorie', 'niveau', 'date', 'heure', 'duree', 'places'];

// --- Préparation de la page ---------------------------------------------------------

/**
 * Remplit la liste des heures : de 8 h à 20 h (« 08 » … « 20 », au format
 * 24 h partout).
 *
 * @returns {void} rien (aucun paramètre)
 */
function remplirHeures() {
  for (let heureDuJour = 8; heureDuJour <= 20; heureDuJour += 1) {
    const valeur = String(heureDuJour).padStart(2, '0');
    champParId('heure-h').append(new Option(valeur, valeur));
  }
}

/**
 * Choisit une valeur dans une liste déroulante, en l'ajoutant si elle n'y
 * est pas (séance existante à 7 h 10, par exemple : on ne perd pas son heure).
 *
 * @param {HTMLSelectElement} liste  la liste déroulante
 * @param {string} valeur  la valeur à sélectionner, ex. '14'
 * @returns {void} rien
 */
function choisir(liste, valeur) {
  if (![...liste.options].some((option) => option.value === valeur)) {
    liste.append(new Option(valeur, valeur));
  }
  liste.value = valeur;
}

/**
 * Prépare la page. En création, affiche le formulaire vide. En
 * modification, lit la séance et son nombre d'inscrits dans la base, puis
 * remplit le formulaire ; si la séance est introuvable (ou l'adresse mal
 * formée), affiche un message à la place.
 *
 * @returns {Promise<void>} rien (aucun paramètre) ; remplit les variables
 *   original et inscrits
 */
async function preparer() {
  champParId('date').min = cleJour(new Date()); // pas de date passée dans le calendrier
  remplirHeures();

  if (parametre === null) { // création : formulaire vide
    formulaire.hidden = false;
    return;
  }

  champParId('titre-page').textContent = 'Modifier la séance';
  document.title = 'Modifier la séance, Le Café des Clics';

  if (idSeance === null) {
    afficherIntrouvable();
    return;
  }

  chargement.hidden = false;
  // La séance et son nombre d'inscrits (un bénévole a le droit de lire les inscriptions)
  const [seance, comptage] = await Promise.all([
    supabase.from('ateliers')
      .select('id, titre, description, categorie, niveau, debut, duree_minutes, places')
      .eq('id', idSeance)
      .maybeSingle(),
    supabase.from('inscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('atelier_id', idSeance),
  ]);
  chargement.hidden = true;
  if (seance.error || comptage.error || !seance.data) {
    afficherIntrouvable(seance.error ?? comptage.error);
    return;
  }

  original = seance.data;
  inscrits = comptage.count ?? 0;
  remplir(original);
  formulaire.hidden = false;
}

/**
 * Affiche « Séance introuvable » en haut de la page (le formulaire reste caché).
 *
 * @param {Object|null} [erreur=null]  erreur de Supabase, traduite par
 *   messageErreur() ; sans erreur, le message dit que la séance a
 *   peut-être été supprimée
 * @returns {void} rien
 */
function afficherIntrouvable(erreur = null) {
  afficherMessage(zoneMessage, {
    type: 'erreur',
    titre: 'Séance introuvable.',
    texte: erreur ? messageErreur(erreur) : 'Elle a peut-être été supprimée. Revenez à l’espace bénévole.',
  });
}

/**
 * Remplit le formulaire avec une séance existante (heure de Paris). S'il y
 * a des inscrits, le nombre de places ne peut pas descendre en dessous, et
 * une aide l'explique sous le champ.
 *
 * @param {Object} seance  la séance lue dans la table ateliers : titre,
 *   description (string|null), categorie, niveau, debut (texte ISO),
 *   duree_minutes et places (number)
 * @returns {void} rien
 */
function remplir(seance) {
  champParId('titre').value = seance.titre;
  champParId('description').value = seance.description ?? '';
  cocher('categorie', seance.categorie);
  cocher('niveau', seance.niveau);
  const { jour, heure } = champsDepuisDate(new Date(seance.debut));
  champParId('date').value = jour;
  const [heures, minutes] = heure.split(':');
  choisir(champParId('heure-h'), heures);
  choisir(champParId('heure-m'), minutes);
  // Une séance déjà passée ne bloque pas le calendrier
  if (jour < champParId('date').min) champParId('date').min = jour;
  champParId('duree').value = String(seance.duree_minutes);
  champParId('places').value = String(seance.places);

  if (inscrits > 0) {
    champParId('places').min = String(inscrits);
    champParId('places-aide').textContent = `De ${inscrits} à 30 : ${inscrits} personne${inscrits > 1 ? 's sont déjà inscrites' : ' est déjà inscrite'}.`;
  }
}

/**
 * Coche le bouton radio d'un groupe qui a la valeur donnée (rien ne se
 * passe si aucun ne correspond).
 *
 * @param {string} nom  nom du groupe, ex. 'categorie'
 * @param {string} valeur  valeur à cocher, ex. 'smartphone'
 * @returns {void} rien
 */
function cocher(nom, valeur) {
  const bouton = formulaire.querySelector(`input[name="${nom}"][value="${valeur}"]`);
  if (bouton) bouton.checked = true;
}

// --- Lecture et vérification du formulaire ----------------------------------------------

/**
 * Lit et vérifie le formulaire. Chaque champ incorrect reçoit son message
 * d'erreur et le focus va sur le premier à corriger. Une date passée est
 * refusée, sauf si c'est la date d'origine d'une séance modifiée.
 *
 * @returns {{titre: string, description: string|null, categorie: string,
 *   niveau: string, debut: string, duree_minutes: number, places: number}|null}
 *   les valeurs prêtes à enregistrer (debut en texte ISO, UTC), ou null
 *   s'il y a au moins une erreur (aucun paramètre)
 */
function lireFormulaire() {
  const titre = champParId('titre').value.trim().replace(/\s+/g, ' ');
  const description = champParId('description').value.trim();
  const categorie = formulaire.querySelector('input[name="categorie"]:checked')?.value ?? '';
  const niveau = formulaire.querySelector('input[name="niveau"]:checked')?.value ?? '';
  const jour = champParId('date').value;
  const heure = champParId('heure-h').value ? `${champParId('heure-h').value}:${champParId('heure-m').value}` : '';
  const duree = Number(champParId('duree').value);
  const placesTexte = champParId('places').value.trim();
  const places = Number(placesTexte);
  const minimumPlaces = Math.max(1, inscrits);

  const erreurs = [];
  /**
   * Note un champ en erreur si la condition n'est pas remplie.
   * @param {string} id  id du champ (sa zone d'erreur est « <id>-erreur »)
   * @param {boolean} condition  true si le champ est correct
   * @param {string} texte  message à afficher sous le champ sinon
   * @returns {void} rien ; ajoute id à la liste erreurs en cas d'échec
   */
  const verifier = (id, condition, texte) => {
    if (condition) return;
    erreurChamp(id, texte);
    erreurs.push(id);
  };

  verifier('titre', titre.length >= 3 && titre.length <= 120, 'Entrez un titre de 3 à 120 caractères.');
  verifier('description', description.length <= 600, 'La description est trop longue (600 caractères au plus).');
  verifier('categorie', ['groupe', 'demarches', 'smartphone'].includes(categorie), 'Choisissez une catégorie.');
  verifier('niveau', ['debutant', 'intermediaire', 'tous'].includes(niveau), 'Choisissez un niveau.');
  verifier('date', /^\d{4}-\d{2}-\d{2}$/.test(jour), 'Choisissez une date.');
  verifier('heure', /^\d{2}:\d{2}$/.test(heure), 'Choisissez une heure.');

  let debut = null;
  if (!erreurs.includes('date') && !erreurs.includes('heure')) {
    debut = dateDepuisChamps(jour, heure);
    const inchangee = original && new Date(original.debut).getTime() === debut.getTime();
    verifier('date', inchangee || debut > new Date(), 'Cette date et cette heure sont déjà passées.');
  }

  verifier('places', /^\d+$/.test(placesTexte) && places >= minimumPlaces && places <= 30,
    inscrits > 1
      ? `Choisissez un nombre de ${minimumPlaces} à 30 : ${inscrits} personnes sont déjà inscrites.`
      : 'Choisissez un nombre de places de 1 à 30.');

  // Impossible avec la liste, sauf si la page a été modifiée dans le navigateur
  verifier('duree', DUREES.includes(duree), 'Choisissez une durée dans la liste.');

  if (erreurs.length) {
    let premier = champParId(erreurs[0]);
    if (['categorie', 'niveau'].includes(erreurs[0])) premier = formulaire.querySelector(`input[name="${erreurs[0]}"]`);
    if (erreurs[0] === 'heure') premier = champParId('heure-h');
    premier?.focus();
    return null;
  }
  return {
    titre,
    description: description || null,
    categorie,
    niveau,
    debut: debut.toISOString(), // la base stocke en UTC
    duree_minutes: duree,
    places,
  };
}

// --- Enregistrement ---------------------------------------------------------------------

// Envoi du formulaire : vérification, confirmation si une séance avec des
// inscrits change d'horaire, enregistrement (création ou modification),
// puis retour à l'espace bénévole sur la séance, avec un message.
formulaire.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  effacerMessage(zoneMessage);
  CHAMPS.forEach((id) => erreurChamp(id));

  const valeurs = lireFormulaire();
  if (!valeurs) return;

  const nouveauDebut = new Date(valeurs.debut);
  const deplacee = original && new Date(original.debut).getTime() !== nouveauDebut.getTime();

  // Alerte de déplacement : seulement s'il y a des inscrits à prévenir
  if (deplacee && inscrits > 0) {
    const confirme = await confirmer({
      titre: 'Déplacer cette séance ?',
      rappel: {
        titre: valeurs.titre,
        texte: `Avant : ${moment(new Date(original.debut))}. Après : ${moment(nouveauDebut)}.`,
      },
      texte: `${inscrits} personne${inscrits > 1 ? 's sont inscrites' : ' est inscrite'}. Pensez à les prévenir du nouvel horaire : leurs numéros sont dans « Voir les inscrits », dans l’espace bénévole.`,
      oui: 'Oui, déplacer la séance',
      non: 'Non, revenir au formulaire',
    });
    if (!confirme) return;
  }

  const finAttente = patienter(formulaire.querySelector('[type="submit"]'), 'Enregistrement…');
  // .select('id') renvoie les lignes réellement écrites. Les règles RLS ne
  // refusent pas de la même façon selon l'opération :
  // - modification : 0 ligne et pas d'erreur (séance supprimée entre-temps,
  //   ou compte sans le droit), d'où le message du bas ;
  // - création : une vraie erreur, code 42501, traduite par messageErreur
  //   (outils.js).
  const { data, error } = original
    ? await supabase.from('ateliers').update(valeurs).eq('id', original.id).select('id')
    : await supabase.from('ateliers').insert(valeurs).select('id');

  if (error || !data || data.length !== 1) {
    finAttente();
    if (String(error?.message).includes('PLACES_INSUFFISANTES')) {
      erreurChamp('places', messageErreur(error));
      champParId('places').focus();
      return;
    }
    afficherMessage(zoneMessage, {
      type: 'erreur',
      titre: 'La séance n’a pas été enregistrée.',
      texte: error
        ? messageErreur(error)
        : 'Elle a peut-être été supprimée entre-temps, ou votre compte n’a pas ce droit.',
    });
    return;
  }

  preparerMessage({
    type: 'succes',
    titre: original ? 'La séance est modifiée.' : 'La séance est créée.',
    texte: `« ${valeurs.titre} », ${moment(nouveauDebut)}.${deplacee && inscrits > 0 ? ' Pensez à prévenir les inscrits du nouvel horaire.' : ''}`,
  });
  window.location.replace(`espace-benevole.html#seance-${data[0].id}`);
});

// Démarrage de la page (seulement pour un bénévole).
const compte = await demarrerPage();
if (exigerBenevole(compte)) await preparer();
