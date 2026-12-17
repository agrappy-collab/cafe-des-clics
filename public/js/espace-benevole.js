// Espace bénévole (espace-benevole.html) : séances à venir, liste des
// inscrits, suppression. Réservé aux bénévoles (un participant est renvoyé
// vers « Mon espace ») ; la base refuse de toute façon leurs actions aux
// autres comptes. La création et la modification se font sur seance.html.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
// Le type Atelier est décrit dans seances.js.
import { supabase } from './supabase.js';
import { demarrerPage, exigerBenevole } from './auth.js';
import { creer, afficherMessage, messageErreur } from './outils.js';
import { afficherParJour, etatVide, idTitre, rappelSeance } from './seances.js';
import { moment } from './format.js';
import { confirmer } from './dialogue.js';

const liste = document.getElementById('liste-seances');
const zoneMessage = document.getElementById('zone-message');

// Compte connecté (voir lireCompte() dans auth.js), ou null.
const compte = await demarrerPage();

/**
 * Charge toutes les séances à venir et les affiche par jour, avec le
 * nombre d'inscrits. Affiche un message à la place en cas d'erreur ou s'il
 * n'y a aucune séance.
 *
 * @returns {Promise<void>} rien (aucun paramètre)
 */
async function charger() {
  const { data, error } = await supabase.rpc('ateliers_a_venir');
  liste.setAttribute('aria-busy', 'false');
  if (error) {
    liste.replaceChildren(creer('p', {
      classe: 'message message-erreur',
      texte: `Impossible d’afficher les séances. ${messageErreur(error)}`,
    }));
    return;
  }
  if (data.length === 0) {
    liste.replaceChildren(etatVide(
      'Aucune séance n’est prévue.',
      'Créez la première avec le bouton « Créer une séance ».',
    ));
    return;
  }
  afficherParJour(liste, data, actionsBenevole, { pourBenevole: true });
}

/**
 * Fabrique le bas d'une carte de séance pour un bénévole : la liste des
 * inscrits, puis les boutons « Modifier » et « Supprimer ».
 *
 * @param {Atelier} atelier  la séance de la carte
 * @returns {HTMLElement[]} le bloc des inscrits et la barre de boutons
 */
function actionsBenevole(atelier) {
  const modifier = creer('a', {
    classe: 'bouton bouton-neutre',
    href: `seance.html?id=${atelier.id}`,
    'aria-describedby': idTitre(atelier),
    texte: 'Modifier',
  });
  const supprimer = creer('button', {
    type: 'button',
    classe: 'bouton bouton-danger-contour',
    'aria-describedby': idTitre(atelier),
    texte: 'Supprimer',
  });
  supprimer.addEventListener('click', () => supprimerSeance(atelier, supprimer));
  return [blocInscrits(atelier), creer('div', { classe: 'barre-actions' }, modifier, supprimer)];
}

// --- Liste des inscrits (dépliable) ------------------------------------------

/**
 * Fabrique le bloc dépliable « Voir les inscrits (N) ». La liste (nom et
 * téléphone cliquable) est demandée à la base (inscrits_de()) seulement à
 * la première ouverture ; en cas d'erreur, elle sera redemandée à
 * l'ouverture suivante.
 *
 * @param {Atelier} atelier  la séance
 * @returns {HTMLElement} le bloc dépliable (balise details), ou une simple
 *   phrase « Personne n'est encore inscrit. » s'il n'y a aucun inscrit
 */
function blocInscrits(atelier) {
  if (atelier.inscrits === 0) {
    return creer('p', { classe: 'seance-niveau', texte: 'Personne n’est encore inscrit.' });
  }
  const contenu = creer('div', { classe: 'liste-inscrits' });
  const details = creer('details', { classe: 'inscrits' },
    creer('summary', { texte: `Voir les inscrits (${atelier.inscrits})` }),
    contenu);
  // La liste n'est demandée à la base qu'à la première ouverture
  let chargee = false;
  details.addEventListener('toggle', async () => {
    if (!details.open || chargee) return;
    chargee = true;
    contenu.replaceChildren(creer('p', { classe: 'chargement', texte: 'Chargement…' }));
    // inscrits_de() : fonction SQL réservée aux bénévoles (refus ACCES_REFUSE sinon)
    const { data, error } = await supabase.rpc('inscrits_de', { p_atelier_id: atelier.id });
    if (error) {
      chargee = false;
      contenu.replaceChildren(creer('p', { classe: 'erreur-champ', texte: messageErreur(error) }));
      return;
    }
    contenu.replaceChildren(creer('ul', { classe: 'sans-puces' },
      ...data.map((personne) => creer('li', {},
        creer('strong', { texte: `${personne.civilite === 'madame' ? 'Mme' : 'M.'} ${personne.prenom} ${personne.nom}` }),
        creer('a', {
          href: `tel:${personne.telephone.replace(/[^0-9+]/g, '')}`,
          'aria-label': `Appeler ${personne.prenom} ${personne.nom} au ${personne.telephone}`,
          texte: personne.telephone,
        })))));
  });
  return details;
}

// --- Suppression -----------------------------------------------------------------

/**
 * Supprime une séance après confirmation (la fenêtre annonce le nombre
 * d'inscrits à prévenir), recharge la liste, puis affiche le résultat.
 * Si la personne répond « Non », rien ne se passe.
 *
 * @param {Atelier} atelier  la séance à supprimer
 * @param {HTMLButtonElement} bouton  le bouton « Supprimer », désactivé
 *   pendant l'envoi
 * @returns {Promise<void>} rien ; une erreur de la base est affichée, pas levée
 */
async function supprimerSeance(atelier, bouton) {
  const nombreInscrits = atelier.inscrits;
  const texte = nombreInscrits === 0
    ? 'Personne n’est inscrit à cette séance.'
    : `${nombreInscrits} personne${nombreInscrits > 1 ? 's sont inscrites' : ' est inscrite'} à cette séance. Pensez à les prévenir. Notez d’abord leurs numéros dans « Voir les inscrits » : après la suppression, la liste ne sera plus visible.`;
  const confirme = await confirmer({
    titre: 'Supprimer cette séance ?',
    rappel: { titre: atelier.titre, texte: moment(new Date(atelier.debut)) },
    texte,
    oui: 'Oui, supprimer la séance',
    non: 'Non, garder la séance',
    danger: true,
  });
  if (!confirme) return;

  bouton.disabled = true;
  // .select() renvoie les lignes réellement supprimées. Piège connu : si les
  // règles RLS bloquent, Supabase ne renvoie pas d'erreur mais 0 ligne.
  const { data, error } = await supabase.from('ateliers').delete().eq('id', atelier.id).select('id');
  await charger();
  if (error || data.length !== 1) {
    afficherMessage(zoneMessage, {
      type: 'erreur',
      titre: 'La séance n’a pas été supprimée.',
      texte: error ? messageErreur(error) : 'Elle a peut-être déjà été supprimée, ou votre compte n’a pas ce droit.',
    });
    return;
  }
  afficherMessage(zoneMessage, {
    type: 'succes',
    titre: 'La séance est supprimée.',
    texte: nombreInscrits > 0
      ? `${rappelSeance(atelier)}. N’oubliez pas de prévenir ${nombreInscrits === 1 ? 'la personne inscrite' : `les ${nombreInscrits} personnes inscrites`}.`
      : `${rappelSeance(atelier)}.`,
  });
}

/**
 * Retour depuis seance.html (espace-benevole.html#seance-12) : amène le
 * bénévole sur la séance qu'il vient de créer ou de modifier (défilement et
 * focus). Ne fait rien sans « #seance-<numéro> » dans l'adresse.
 *
 * @returns {void} rien (aucun paramètre)
 */
function allerALaSeance() {
  if (!/^#seance-\d+$/.test(window.location.hash)) return;
  const carte = document.getElementById(window.location.hash.slice(1));
  if (!carte) return;
  carte.scrollIntoView({ block: 'center' });
  carte.focus({ preventScroll: true });
}

// Démarrage de la page (seulement pour un bénévole).
if (exigerBenevole(compte)) {
  document.getElementById('bonjour').textContent = `Bonjour ${compte.prenom}. Voici les séances à venir.`;
  await charger();
  allerALaSeance();
}
