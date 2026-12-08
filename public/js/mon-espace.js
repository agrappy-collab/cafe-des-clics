// Page « Mon espace » (participant) : mes ateliers à venir, désinscription.
import { supabase } from './supabase.js';
import { demarrerPage, exigerConnexion } from './auth.js';
import { creer, accord, afficherMessage, messageErreur } from './outils.js';
import { afficherParJour, boutonDesinscrire, etatVide, rappelSeance } from './seances.js';

const liste = document.getElementById('liste-seances');
const zoneMessage = document.getElementById('zone-message');

const compte = await demarrerPage();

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
  afficherParJour(liste, mesAteliers, (atelier) => [boutonDesinscrire(atelier, apresDesinscription(atelier))]);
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
