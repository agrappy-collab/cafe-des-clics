// Compte connecté et en-tête commun à toutes les pages.
//
// Important : ce que fait ce fichier est un CONFORT d'affichage (montrer le
// bon bouton, rediriger vers la bonne page). La vraie protection est dans la
// base : les règles RLS refusent tout ce qu'un compte n'a pas le droit de
// faire, même si quelqu'un modifie ce code dans son navigateur.
import { supabase } from './supabase.js';
import {
  creer, accord, nomPage, pageSure, preparerMessage, afficherMessagePrepare,
} from './outils.js';

/**
 * Lit le compte connecté sur cet appareil et son profil dans la base.
 *
 * @returns {Promise<Object|null>} le compte
 *   { id, identifiant, civilite, prenom, nom, role } (tout en string ;
 *   role vaut 'participant' ou 'benevole'), ou null si personne n'est
 *   connecté. Attention : renvoie aussi null si la lecture du profil échoue
 *   (réseau coupé, par exemple), comme si personne n'était connecté.
 */
export async function lireCompte() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data: profil, error } = await supabase
    .from('profils')
    .select('identifiant, civilite, prenom, nom, role')
    .eq('id', session.user.id)
    .maybeSingle();
  if (error || !profil) return null;
  return { id: session.user.id, ...profil };
}

/**
 * À appeler au chargement de chaque page : prépare l'en-tête, affiche le
 * message laissé par la page précédente, et renvoie le compte.
 *
 * @returns {Promise<Object|null>} le compte connecté, sous la forme
 *   renvoyée par lireCompte(), ou null (aucun paramètre)
 */
export async function demarrerPage() {
  const compte = await lireCompte();
  preparerEntete(compte);
  afficherMessagePrepare(document.getElementById('zone-message'));
  return compte;
}

/**
 * Adapte l'en-tête de la page au compte : lien de la page courante mis en
 * évidence, entrée « Mon espace » ou « Espace bénévole » selon le rôle,
 * bouton « Se connecter » ou « Se déconnecter », nom de la personne.
 *
 * @param {Object|null} compte  compte renvoyé par lireCompte(), ou null
 * @returns {void} rien
 */
function preparerEntete(compte) {
  const page = nomPage();

  // Lien de la page courante mis en évidence dans le menu
  document.querySelectorAll('.menu a').forEach((lien) => {
    if (lien.getAttribute('href') === page) lien.setAttribute('aria-current', 'page');
  });

  // « Mon espace » pour les participants, « Espace bénévole » pour les bénévoles
  document.querySelectorAll('.menu [data-role]').forEach((element) => {
    element.hidden = !compte || element.dataset.role !== compte.role;
  });

  const boutonConnexion = document.getElementById('bouton-connexion');
  const boutonDeconnexion = document.getElementById('bouton-deconnexion');
  const info = document.getElementById('info-compte');
  if (!boutonConnexion || !boutonDeconnexion || !info) return;

  if (!compte) {
    // Après la connexion, on revient sur la page où l'on était
    if (pageSure(page)) boutonConnexion.href = `connexion.html?suite=${page}`;
    boutonConnexion.hidden = page === 'connexion.html';
    boutonDeconnexion.hidden = true;
    info.hidden = true;
    return;
  }

  boutonConnexion.hidden = true;
  boutonDeconnexion.hidden = false;
  boutonDeconnexion.addEventListener('click', () => seDeconnecter(compte));
  info.replaceChildren(
    accord(compte, 'Vous êtes connecté : ', 'Vous êtes connectée : '),
    creer('strong', { texte: `${compte.prenom} ${compte.nom}` }),
    compte.role === 'benevole' ? ', bénévole' : '',
  );
  info.hidden = false;
}

/**
 * Déconnecte la personne de cet appareil, puis la renvoie à l'accueil avec
 * le message « Vous êtes bien déconnecté(e) ».
 *
 * @param {Object} compte  compte connecté (lireCompte()), utilisé pour
 *   accorder le message selon la civilité
 * @returns {Promise<void>} rien ; la page change aussitôt
 */
export async function seDeconnecter(compte) {
  // scope « local » : déconnecte cet appareil seulement
  await supabase.auth.signOut({ scope: 'local' });
  preparerMessage({
    type: 'succes',
    titre: `Vous êtes bien ${accord(compte, 'déconnecté', 'déconnectée')}.`,
    texte: 'À bientôt au Café des Clics !',
  });
  window.location.href = 'index.html';
}

/**
 * Où aller après la connexion ou la création du compte ?
 * connexion.html?suite=ateliers.html&atelier=12 → ateliers.html#seance-12
 * Sans « suite » (ou si elle n'est pas dans la liste des pages sûres) :
 * espace bénévole pour un bénévole, liste des ateliers pour un participant.
 *
 * @param {string} role  rôle du compte : 'participant' ou 'benevole'
 * @returns {string} la page de destination, ex. « ateliers.html#seance-12 »
 */
export function destinationApresConnexion(role) {
  const parametres = new URLSearchParams(window.location.search);
  let page = pageSure(parametres.get('suite'))
    ?? (role === 'benevole' ? 'espace-benevole.html' : 'ateliers.html');
  const atelier = numeroAtelierDemande();
  if (page === 'ateliers.html' && atelier) page += `#seance-${atelier}`;
  return page;
}

/**
 * Lit le numéro de la séance choisie avant de se connecter (paramètre
 * « ?atelier= » de l'adresse). Seuls 1 à 9 chiffres sont acceptés.
 *
 * @returns {string|null} le numéro (en texte, ex. '12'), ou null s'il est
 *   absent ou mal formé (aucun paramètre)
 */
export function numeroAtelierDemande() {
  const atelier = new URLSearchParams(window.location.search).get('atelier') ?? '';
  return /^\d{1,9}$/.test(atelier) ? atelier : null;
}

/**
 * Page réservée aux bénévoles : un participant est renvoyé vers « Mon
 * espace », un visiteur vers l'accueil (voir exigerConnexion).
 * (Confort seulement : même sans cette redirection, la base refuserait
 * toutes les actions de bénévole à un participant.)
 *
 * @param {Object|null} compte  compte renvoyé par lireCompte(), ou null
 * @returns {boolean} true si la page peut s'afficher ; false si la
 *   personne est en train d'être redirigée (la page doit alors s'arrêter)
 */
export function exigerBenevole(compte) {
  if (!exigerConnexion(compte)) return false;
  if (compte.role === 'benevole') return true;
  preparerMessage({
    type: 'info',
    titre: 'Cette page est réservée aux bénévoles.',
    texte: 'Vous retrouvez vos ateliers ici, dans « Mon espace ».',
  });
  window.location.replace('mon-espace.html');
  return false;
}

/**
 * Page réservée aux comptes connectés : sinon, retour à l'accueil avec un
 * message (décision d'Arnaud du 8 déc.).
 *
 * @param {Object|null} compte  compte renvoyé par lireCompte(), ou null
 * @returns {boolean} true si quelqu'un est connecté ; false si la personne
 *   est en train d'être redirigée vers l'accueil
 */
export function exigerConnexion(compte) {
  if (compte) return true;
  preparerMessage({
    type: 'info',
    titre: 'Connectez-vous pour accéder à cette page.',
    texte: 'Utilisez le bouton « Se connecter », en haut de la page (dans le Menu sur téléphone).',
  });
  window.location.replace('index.html');
  return false;
}
