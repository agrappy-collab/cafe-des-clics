// Affichage des séances (cartes groupées par jour) et désinscription.
// Partagé par la page Ateliers, par « Mon espace » et par l'espace bénévole.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
import { supabase } from './supabase.js';
import { creer, icone, accord, afficherMessage, messageErreur } from './outils.js';
import { cleJour, titreJour, horaire, moment, duree } from './format.js';
import { confirmer } from './dialogue.js';

/**
 * Une séance, telle que la renvoie la fonction SQL ateliers_a_venir()
 * (supabase/001_schema.sql).
 * @typedef {Object} Atelier
 * @property {number} id  numéro de la séance
 * @property {string} titre
 * @property {string|null} description
 * @property {string} categorie  clé de CATEGORIES, ex. 'smartphone'
 * @property {string} niveau  clé de NIVEAUX, ex. 'debutant'
 * @property {string} debut  date et heure de début, en texte ISO (UTC)
 * @property {number} duree_minutes
 * @property {number} places  nombre total de places
 * @property {number} inscrits  nombre de personnes inscrites
 * @property {boolean} deja_inscrit  true si le compte connecté y est inscrit
 *   (toujours false pour un visiteur)
 */

// Noms affichés des catégories et des niveaux (les clés sont celles de la base).
const CATEGORIES = {
  groupe: 'Atelier en groupe',
  demarches: 'Démarches',
  smartphone: 'Smartphone',
};

const NIVEAUX = {
  debutant: 'Débutant',
  intermediaire: 'Un peu à l’aise',
  tous: 'Tous niveaux',
};

/**
 * Compte les places encore libres d'une séance.
 *
 * @param {Atelier} atelier  la séance
 * @returns {number} le nombre de places libres (jamais négatif)
 */
export function placesRestantes(atelier) {
  return Math.max(atelier.places - atelier.inscrits, 0);
}

/**
 * Écrit la ligne des places d'une carte de séance.
 *
 * @param {Atelier} atelier  la séance
 * @param {boolean} pourBenevole  true pour la version bénévole (nombre
 *   d'inscrits), false pour la version participant (places restantes)
 * @returns {string} version bénévole : « 1 inscrit sur 2 places », ou
 *   « 2 inscrits sur 2 places : complet » ; version participant :
 *   « Il reste 3 places sur 8 », ou « Complet : les 8 places sont prises »
 */
function textePlaces(atelier, pourBenevole) {
  const restantes = placesRestantes(atelier);
  if (pourBenevole) {
    const marquePluriel = atelier.inscrits > 1 ? 's' : '';
    const complet = restantes === 0 ? ' : complet' : '';
    return `${atelier.inscrits} inscrit${marquePluriel} sur ${atelier.places} place${atelier.places > 1 ? 's' : ''}${complet}`;
  }
  if (restantes === 0) return `Complet : les ${atelier.places} places sont prises`;
  return `Il reste ${restantes} place${restantes > 1 ? 's' : ''} sur ${atelier.places}`;
}

/**
 * Écrit le rappel d'une séance pour les messages.
 *
 * @param {Atelier} atelier  la séance
 * @returns {string} ex. « « Premiers pas sur l’ordinateur », mardi 12 janvier à 14 h »
 */
export function rappelSeance(atelier) {
  return `« ${atelier.titre} », ${moment(new Date(atelier.debut))}`;
}

/**
 * Donne l'id HTML du titre d'une carte de séance. Les boutons de la carte
 * s'y réfèrent (aria-describedby) pour que les lecteurs d'écran disent de
 * quelle séance il s'agit.
 *
 * @param {Atelier} atelier  la séance
 * @returns {string} ex. « seance-12-titre »
 */
export function idTitre(atelier) {
  return `seance-${atelier.id}-titre`;
}

/**
 * Fabrique la carte d'une séance : catégorie, titre, horaire, niveau,
 * description et places.
 *
 * @param {Atelier} atelier  la séance
 * @param {Array<Node|null>} [actions=[]]  boutons ou états à placer en bas
 *   de la carte
 * @param {Object} [options]
 * @param {boolean} [options.pourBenevole=false]  affichage bénévole des places
 * @returns {HTMLElement} la carte (balise article, id « seance-<id> »)
 */
function carteSeance(atelier, actions = [], { pourBenevole = false } = {}) {
  const debut = new Date(atelier.debut);
  const plein = placesRestantes(atelier) === 0;
  return creer('article', {
    classe: `seance${atelier.deja_inscrit ? ' est-inscrit' : ''}`,
    id: `seance-${atelier.id}`,
    tabindex: '-1',
    'aria-labelledby': idTitre(atelier),
  },
  creer('span', { classe: `categorie ${atelier.categorie}`, texte: CATEGORIES[atelier.categorie] ?? atelier.categorie }),
  creer('h3', { id: idTitre(atelier), texte: atelier.titre }),
  creer('p', { classe: 'seance-moment', texte: `${horaire(debut, atelier.duree_minutes)} (${duree(atelier.duree_minutes)})` }),
  creer('p', { classe: 'seance-niveau' }, 'Niveau : ', creer('strong', { texte: NIVEAUX[atelier.niveau] ?? atelier.niveau })),
  atelier.description ? creer('p', { classe: 'seance-description', texte: atelier.description }) : null,
  creer('p', { classe: `seance-places${plein && !pourBenevole ? ' plein' : ''}`, texte: textePlaces(atelier, pourBenevole) }),
  ...actions);
}

/**
 * Remplit un conteneur avec les séances groupées par jour (un titre h2 par
 * jour). Le contenu précédent du conteneur est remplacé.
 *
 * @param {HTMLElement} conteneur  la zone de la page à remplir
 * @param {Atelier[]} ateliers  les séances, déjà triées par date de début
 * @param {function(Atelier): Array<Node|null>} fabriquerActions  donne la
 *   liste des boutons de chaque carte
 * @param {Object} [options={}]  transmises à carteSeance(), ex. { pourBenevole: true }
 * @returns {void} rien
 */
export function afficherParJour(conteneur, ateliers, fabriquerActions, options = {}) {
  const jours = new Map();
  for (const atelier of ateliers) {
    const cleDuJour = cleJour(new Date(atelier.debut));
    if (!jours.has(cleDuJour)) jours.set(cleDuJour, []);
    jours.get(cleDuJour).push(atelier);
  }
  const sections = [];
  for (const [cleDuJour, seancesDuJour] of jours) {
    const idJour = `jour-${cleDuJour}`;
    sections.push(creer('section', { classe: 'jour-seances', 'aria-labelledby': idJour },
      creer('h2', { id: idJour, texte: titreJour(new Date(seancesDuJour[0].debut)) }),
      creer('div', { classe: 'grille-seances' },
        ...seancesDuJour.map((atelier) => carteSeance(atelier, fabriquerActions(atelier), options)))));
  }
  conteneur.replaceChildren(...sections);
}

/**
 * Fabrique la pastille « Vous êtes inscrit(e) » d'une carte de séance.
 *
 * @param {Object} compte  compte connecté (lireCompte(), auth.js), pour
 *   l'accord selon la civilité
 * @returns {HTMLElement} la pastille (balise p)
 */
export function etatInscrit(compte) {
  return creer('p', { classe: 'etat-inscrit' },
    icone('succes'),
    accord(compte, 'Vous êtes inscrit', 'Vous êtes inscrite'));
}

/**
 * Fabrique le bouton « Me désinscrire ». Au clic, il demande confirmation,
 * appelle la fonction SQL desinscrire(), puis appelle apres() pour que la
 * page affiche le résultat. Si la personne répond « Non », rien ne se passe.
 *
 * @param {Atelier} atelier  la séance concernée
 * @param {function({error: Object|null}): (void|Promise<void>)} apres
 *   appelée après la réponse de la base ; error vaut null si la
 *   désinscription a réussi. Elle peut être asynchrone, mais elle n'est
 *   pas attendue : une erreur qu'elle lèverait ne serait pas rattrapée ici.
 * @returns {HTMLButtonElement} le bouton, prêt à placer dans la carte
 */
export function boutonDesinscrire(atelier, apres) {
  const bouton = creer('button', {
    type: 'button',
    classe: 'bouton-lien',
    'aria-describedby': idTitre(atelier),
    texte: 'Me désinscrire',
  });
  bouton.addEventListener('click', async () => {
    const confirme = await confirmer({
      titre: 'Vous désinscrire de cet atelier ?',
      rappel: { titre: atelier.titre, texte: moment(new Date(atelier.debut)) },
      texte: 'Votre place sera libérée pour quelqu’un d’autre.',
      oui: 'Oui, me désinscrire',
      non: 'Non, garder ma place',
      danger: true,
    });
    if (!confirme) return;
    bouton.disabled = true;
    const { error } = await supabase.rpc('desinscrire', { p_atelier_id: atelier.id });
    apres({ error });
  });
  return bouton;
}

/**
 * Prépare ce qu'il faut faire après une désinscription : recharger la liste
 * de la page, puis afficher le résultat en haut. La fonction renvoyée est à
 * passer à boutonDesinscrire(). Sert à la page Ateliers et à « Mon espace ».
 *
 * @param {Atelier} atelier  la séance concernée (pour le rappel dans le message)
 * @param {Object} page  ce que la page fournit :
 * @param {function(): Promise<void>} page.recharger  recharge la liste
 * @param {HTMLElement} page.zoneMessage  zone du message en haut de la page
 * @param {Object|null} page.compte  compte connecté (lireCompte(), auth.js),
 *   pour l'accord selon la civilité
 * @returns {function({error: Object|null}): Promise<void>} la fonction à
 *   appeler avec la réponse de la base
 */
export function apresDesinscription(atelier, { recharger, zoneMessage, compte }) {
  return async ({ error }) => {
    await recharger();
    if (error) {
      afficherMessage(zoneMessage, {
        type: 'erreur',
        titre: 'La désinscription n’a pas pu se faire.',
        texte: messageErreur(error),
      });
      return;
    }
    afficherMessage(zoneMessage, {
      type: 'succes',
      titre: `C’est fait, vous êtes ${accord(compte, 'désinscrit', 'désinscrite')}.`,
      texte: `${rappelSeance(atelier)}. Votre place est libérée pour quelqu’un d’autre.`,
    });
  };
}

/**
 * Amène la personne sur la séance indiquée dans l'adresse
 * (ex. ateliers.html#seance-12) : défilement jusqu'à la carte et focus.
 * Sert au retour de la connexion (page Ateliers) et au retour du
 * formulaire de séance (espace bénévole). Ne fait rien si l'adresse n'a
 * pas de « #seance-<numéro> » ou si la séance n'est plus affichée.
 *
 * @returns {void} rien (aucun paramètre)
 */
export function allerALaSeanceDeLAdresse() {
  if (!/^#seance-\d+$/.test(window.location.hash)) return;
  const carte = document.getElementById(window.location.hash.slice(1));
  if (!carte) return;
  carte.scrollIntoView({ block: 'center' });
  carte.focus({ preventScroll: true });
}

/**
 * Fabrique le bloc affiché quand il n'y a rien à montrer (ex. aucune séance).
 *
 * @param {string} titre  phrase principale
 * @param {string} texte  précision ; vide pour ne rien ajouter
 * @param {{href: string, texte: string}|null} [lien=null]  bouton-lien facultatif
 * @returns {HTMLElement} le bloc (balise div)
 */
export function etatVide(titre, texte, lien = null) {
  return creer('div', { classe: 'vide' },
    creer('p', { classe: 'vide-titre', texte: titre }),
    texte ? creer('p', { texte }) : null,
    lien ? creer('a', { classe: 'bouton bouton-principal', href: lien.href, texte: lien.texte }) : null);
}
