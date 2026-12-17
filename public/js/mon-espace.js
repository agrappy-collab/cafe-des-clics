// Page « Mon espace » (mon-espace.html, participant) : mes ateliers à venir,
// désinscription. Réservée aux comptes connectés ; un bénévole est renvoyé
// vers l'espace bénévole.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
// Le type Atelier est décrit dans seances.js.
import { supabase } from './supabase.js';
import { demarrerPage, exigerConnexion } from './auth.js';
import { creer, accord, messageErreur } from './outils.js';
import { afficherParJour, boutonDesinscrire, apresDesinscription, etatVide } from './seances.js';

const liste = document.getElementById('liste-seances');
const zoneMessage = document.getElementById('zone-message');

// Compte connecté (voir lireCompte() dans auth.js), ou null.
const compte = await demarrerPage();

/**
 * Charge les séances à venir, garde celles où la personne est inscrite et
 * les affiche par jour. Affiche un message à la place en cas d'erreur ou
 * s'il n'y en a aucune.
 *
 * @returns {Promise<void>} rien (aucun paramètre)
 */
async function charger() {
  // Même fonction que la page Ateliers ; on garde les séances où « déjà inscrit »
  const { data, error } = await supabase.rpc('ateliers_a_venir');
  liste.setAttribute('aria-busy', 'false');
  if (error) {
    liste.replaceChildren(creer('p', {
      classe: 'message message-erreur',
      texte: `Impossible d’afficher vos ateliers. ${messageErreur(error)}`,
    }));
    return;
  }
  const mesAteliers = data.filter((atelier) => atelier.deja_inscrit);
  if (mesAteliers.length === 0) {
    liste.replaceChildren(etatVide(
      `Vous n’êtes ${accord(compte, 'inscrit', 'inscrite')} à aucun atelier pour le moment.`,
      'Choisissez une séance dans la liste des ateliers.',
      { href: 'ateliers.html', texte: 'Voir les ateliers' },
    ));
    return;
  }
  afficherParJour(liste, mesAteliers, (atelier) => [
    boutonDesinscrire(atelier, apresDesinscription(atelier, { recharger: charger, zoneMessage, compte })),
  ]);
}

// Démarrage de la page : visiteur renvoyé à l'accueil, bénévole renvoyé
// vers son espace, participant accueilli par son prénom.
if (exigerConnexion(compte)) {
  if (compte.role === 'benevole') {
    // Les bénévoles ne s'inscrivent pas : leur page est l'espace bénévole
    window.location.replace('espace-benevole.html');
  } else {
    document.getElementById('titre-page').textContent = `Bonjour ${compte.prenom}`;
    document.querySelector('.page-titre p').firstChild.textContent =
      `Les ateliers auxquels vous êtes ${accord(compte, 'inscrit', 'inscrite')}. Pour en ajouter, allez dans `;
    await charger();
  }
}
