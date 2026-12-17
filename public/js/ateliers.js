// Page « Nos ateliers » (ateliers.html) : séances à venir, inscription et
// désinscription. Visible sans compte ; les boutons changent selon que la
// personne est un visiteur, un participant ou un bénévole.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
// Le type Atelier est décrit dans seances.js.
import { supabase } from './supabase.js';
import { demarrerPage } from './auth.js';
import { creer, accord, afficherMessage, messageErreur, patienter } from './outils.js';
import {
  afficherParJour, placesRestantes, etatInscrit, boutonDesinscrire, etatVide, rappelSeance, idTitre,
} from './seances.js';

const liste = document.getElementById('liste-seances');
const zoneMessage = document.getElementById('zone-message');
// Compte connecté (voir lireCompte() dans auth.js), ou null pour un visiteur.
let compte = null;

/**
 * Charge les séances à venir depuis la base et les affiche, groupées par
 * jour. Affiche un message à la place en cas d'erreur ou s'il n'y a aucune
 * séance. Met aria-busy="false" sur la liste quand c'est fini.
 *
 * @returns {Promise<void>} rien (aucun paramètre)
 */
async function charger() {
  // ateliers_a_venir() : séances futures, nombre d'inscrits et « déjà inscrit »
  // pour le compte connecté (fonction SQL, lisible sans compte)
  const { data, error } = await supabase.rpc('ateliers_a_venir');
  liste.setAttribute('aria-busy', 'false');
  if (error) {
    liste.replaceChildren(creer('p', {
      classe: 'message message-erreur',
      texte: `Impossible d’afficher les ateliers. ${messageErreur(error)}`,
    }));
    return;
  }
  if (data.length === 0) {
    liste.replaceChildren(etatVide(
      'Aucun atelier n’est prévu pour le moment.',
      'Revenez bientôt, ou passez nous voir au café.',
    ));
    return;
  }
  afficherParJour(liste, data, actionsPour, { pourBenevole: compte?.role === 'benevole' });
}

/**
 * Choisit les boutons en bas d'une carte, selon la situation : rien pour un
 * bénévole ; « Vous êtes inscrit(e) » et « Me désinscrire » si la personne
 * y est déjà ; « Complet » ; un lien « M'inscrire » vers la connexion pour
 * un visiteur ; sinon un bouton « M'inscrire ».
 *
 * @param {Atelier} atelier  la séance de la carte
 * @returns {HTMLElement[]} les éléments à placer en bas de la carte (liste
 *   vide pour un bénévole)
 */
function actionsPour(atelier) {
  // Un bénévole ne s'inscrit pas en ligne : il voit seulement les places
  if (compte?.role === 'benevole') return [];

  if (atelier.deja_inscrit) {
    return [etatInscrit(compte), boutonDesinscrire(atelier, apresDesinscription(atelier))];
  }

  if (placesRestantes(atelier) === 0) {
    return [creer('p', { classe: 'bouton-complet', texte: 'Complet' })];
  }

  // Pas connecté : « M'inscrire » mène à la connexion, puis revient ici
  if (!compte) {
    return [creer('a', {
      classe: 'bouton bouton-principal',
      href: `connexion.html?suite=ateliers.html&atelier=${atelier.id}`,
      'aria-describedby': idTitre(atelier),
      texte: 'M’inscrire',
    })];
  }

  const bouton = creer('button', {
    type: 'button',
    classe: 'bouton bouton-principal',
    'aria-describedby': idTitre(atelier),
    texte: 'M’inscrire',
  });
  bouton.addEventListener('click', () => inscrire(atelier, bouton));
  return [bouton];
}

/**
 * Inscrit le compte connecté à une séance (fonction SQL inscrire()), recharge
 * la liste, puis affiche le résultat en haut de la page.
 *
 * @param {Atelier} atelier  la séance choisie
 * @param {HTMLButtonElement} bouton  le bouton cliqué, mis en attente pendant
 *   l'envoi (la liste rechargée le remplace ensuite)
 * @returns {Promise<void>} rien ; une erreur de la base est affichée, pas levée
 */
async function inscrire(atelier, bouton) {
  patienter(bouton, 'Inscription en cours…');
  // La base vérifie tout (connexion, places, doublon, séance commencée)
  // et verrouille la séance : deux clics sur la dernière place ne peuvent
  // pas réussir tous les deux.
  const { error } = await supabase.rpc('inscrire', { p_atelier_id: atelier.id });
  await charger(); // les places ont pu changer entre-temps
  if (error) {
    afficherMessage(zoneMessage, {
      type: 'erreur',
      titre: 'L’inscription n’a pas pu se faire.',
      texte: messageErreur(error),
    });
    return;
  }
  afficherMessage(zoneMessage, {
    type: 'succes',
    titre: `C’est noté, vous êtes ${accord(compte, 'inscrit', 'inscrite')} !`,
    texte: `${rappelSeance(atelier)}. Vous retrouvez vos ateliers dans « Mon espace ».`,
  });
}

/**
 * Prépare ce qu'il faut faire après une désinscription : recharger la liste
 * et afficher le résultat. Elle est passée à boutonDesinscrire() (seances.js).
 *
 * @param {Atelier} atelier  la séance concernée (pour le rappel dans le message)
 * @returns {function({error: Object|null}): Promise<void>} la fonction à
 *   appeler avec la réponse de la base
 */
function apresDesinscription(atelier) {
  return async ({ error }) => {
    await charger();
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
 * Arrivée depuis la connexion (ateliers.html#seance-12) : amène la personne
 * directement sur la séance qu'elle avait choisie (défilement et focus).
 * Ne fait rien si l'adresse n'a pas de « #seance-<numéro> » ou si la séance
 * n'est plus affichée.
 *
 * @returns {void} rien (aucun paramètre)
 */
function allerALaSeanceDemandee() {
  if (!/^#seance-\d+$/.test(window.location.hash)) return;
  const carte = document.getElementById(window.location.hash.slice(1));
  if (!carte) return;
  carte.scrollIntoView({ block: 'center' });
  carte.focus({ preventScroll: true });
}

// Démarrage de la page.
compte = await demarrerPage();
await charger();
allerALaSeanceDemandee();
