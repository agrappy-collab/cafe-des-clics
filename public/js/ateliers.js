// Page « Nos ateliers » : séances à venir, inscription et désinscription.
import { supabase } from './supabase.js';
import { demarrerPage } from './auth.js';
import { creer, accord, afficherMessage, messageErreur, patienter } from './outils.js';
import {
  afficherParJour, placesRestantes, etatInscrit, boutonDesinscrire, etatVide, rappelSeance, idTitre,
} from './seances.js';

const liste = document.getElementById('liste-seances');
const zoneMessage = document.getElementById('zone-message');
let compte = null;

// Charge les séances depuis la base et les affiche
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

// Boutons en bas de chaque carte, selon la situation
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

// Arrivée depuis la connexion (ateliers.html#seance-12) : on amène la
// personne directement sur la séance qu'elle avait choisie.
function allerALaSeanceDemandee() {
  if (!/^#seance-\d+$/.test(window.location.hash)) return;
  const carte = document.getElementById(window.location.hash.slice(1));
  if (!carte) return;
  carte.scrollIntoView({ block: 'center' });
  carte.focus({ preventScroll: true });
}

compte = await demarrerPage();
await charger();
allerALaSeanceDemandee();
