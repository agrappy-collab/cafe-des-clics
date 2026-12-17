// Petits outils partagés par toutes les pages : identifiants, redirections
// sûres, création d'éléments HTML sans risque d'injection, messages à
// l'écran, traduction des erreurs de Supabase et aide aux formulaires.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns) :
// VS Code les affiche quand on survole le nom d'une fonction.
import { PREFIXE_MAIL, DOMAINE_MAIL } from './config.js';

// --- Identifiant ---------------------------------------------------------------

/**
 * Met un identifiant sous sa forme enregistrée : minuscules, sans accent,
 * espaces remplacés par des points.
 * « Jeanne Dupont » → « jeanne.dupont » ; « Hélène » → « helene ».
 * Même transformation à la création du compte et à la connexion : la personne
 * peut taper son identifiant avec majuscules, accents ou espaces.
 *
 * @param {string} texte  l'identifiant tel que la personne l'a tapé
 * @returns {string} l'identifiant normalisé (il peut rester invalide : le
 *   vérifier ensuite avec FORMAT_IDENTIFIANT)
 */
export function normaliserIdentifiant(texte) {
  return texte
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // retire les accents
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .trim()
    .replace(/\s+/g, '.');
}

// Forme autorisée d'un identifiant normalisé : 3 à 30 caractères parmi les
// lettres sans accent, les chiffres, le point, le tiret et le tiret bas.
export const FORMAT_IDENTIFIANT = /^[a-z0-9._-]{3,30}$/;

/**
 * Construit l'adresse mail technique d'un compte. Supabase identifie les
 * comptes par une adresse mail ; les personnes, elles, ne retiennent qu'un
 * identifiant. Aucun mail n'est envoyé à cette adresse, tant que la
 * confirmation par mail reste désactivée dans les réglages
 * d'authentification de Supabase (option « Confirm email ») : sinon, les
 * mails arriveraient dans la boîte Gmail du café.
 *
 * @param {string} identifiant  identifiant déjà normalisé, ex. « jeanne.dupont »
 * @returns {string} l'adresse mail correspondante (préfixe et domaine de config.js)
 */
export function identifiantVersMail(identifiant) {
  return PREFIXE_MAIL + identifiant + DOMAINE_MAIL;
}

// --- Redirections ----------------------------------------------------------------

// Seules ces pages sont acceptées dans « ?suite=... » : sinon un lien piégé
// pourrait renvoyer vers un faux site après la connexion.
const PAGES_SURES = ['ateliers.html', 'mon-espace.html', 'espace-benevole.html', 'seance.html'];

/**
 * Vérifie qu'une page de retour (paramètre « ?suite= ») fait partie des pages
 * sûres du site.
 *
 * @param {string|null} nom  nom de page demandé, ex. « ateliers.html »
 * @returns {string|null} le même nom s'il est autorisé, sinon null
 */
export function pageSure(nom) {
  return PAGES_SURES.includes(nom) ? nom : null;
}

/**
 * Donne le nom de la page affichée. En ligne, Netlify retire le « .html »
 * des adresses (/ateliers au lieu de /ateliers.html) : on le remet.
 *
 * @returns {string} le nom de la page, ex. « ateliers.html » (« index.html »
 *   pour la page d'accueil)
 */
export function nomPage() {
  const nom = window.location.pathname.split('/').pop() || 'index.html';
  return nom.includes('.') ? nom : `${nom}.html`;
}

// --- Création d'éléments ---------------------------------------------------------

/**
 * Crée un élément HTML. Les textes passent TOUJOURS par textContent (ou par
 * append d'une chaîne, qui crée un nœud texte) : un titre d'atelier contenant
 * du code HTML s'affiche tel quel, il n'est jamais exécuté (protection XSS).
 *
 * @param {string} balise  nom de la balise, ex. 'p', 'button'
 * @param {Object} [attributs={}]  attributs à poser. Deux noms spéciaux :
 *   « classe » (la classe CSS) et « texte » (le texte de l'élément). Une
 *   valeur true pose l'attribut sans valeur (ex. hidden) ; null, undefined
 *   ou false ne pose rien.
 * @param {...(Node|string|null|undefined|false)} enfants  contenus ajoutés
 *   dans l'ordre ; null, undefined et false sont ignorés
 * @returns {HTMLElement} l'élément créé (pas encore placé dans la page)
 */
export function creer(balise, attributs = {}, ...enfants) {
  const element = document.createElement(balise);
  for (const [nom, valeur] of Object.entries(attributs)) {
    if (valeur === null || valeur === undefined || valeur === false) continue;
    if (nom === 'classe') element.className = valeur;
    else if (nom === 'texte') element.textContent = valeur;
    else element.setAttribute(nom, valeur === true ? '' : String(valeur));
  }
  for (const enfant of enfants) {
    if (enfant !== null && enfant !== undefined && enfant !== false) element.append(enfant);
  }
  return element;
}

// Espace de noms imposé par le navigateur pour créer des dessins SVG.
const SVG = 'http://www.w3.org/2000/svg';
// Tracé de chaque icône (dans un carré de 24 sur 24).
const DESSINS = {
  succes: 'M5 12.5l4.5 4.5L19 7.5',
  erreur: 'M12 7v6M12 16.5v.5M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
  info: 'M12 11v6M12 7.5v.5M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
};

/**
 * Dessine une petite icône (coche, point d'exclamation ou « i ») pour les
 * messages. Elle est décorative : cachée aux lecteurs d'écran (aria-hidden).
 *
 * @param {string} type  'succes', 'erreur' ou 'info' (tout autre type
 *   donne l'icône 'info')
 * @param {number} [taille=26]  largeur et hauteur, en pixels
 * @returns {SVGSVGElement} le dessin, prêt à être placé dans la page
 */
export function icone(type, taille = 26) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [nom, valeur] of Object.entries({
    width: taille, height: taille, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true',
  })) svg.setAttribute(nom, valeur);
  const trait = document.createElementNS(SVG, 'path');
  trait.setAttribute('d', DESSINS[type] ?? DESSINS.info);
  svg.append(trait);
  return svg;
}

// --- Accords -------------------------------------------------------------------------

/**
 * Accorde un mot selon la civilité du compte.
 * Exemple : accord(compte, 'inscrit', 'inscrite').
 *
 * @param {Object|null} compte  compte renvoyé par lireCompte() (auth.js) ;
 *   seule sa propriété civilite ('madame' ou 'monsieur') est lue
 * @param {string} masculin  forme masculine, ex. 'inscrit'
 * @param {string} feminin  forme féminine, ex. 'inscrite'
 * @returns {string} la forme qui convient ; sans civilité connue (ou sans
 *   compte), la forme masculine suivie de « (e) »
 */
export function accord(compte, masculin, feminin) {
  if (compte?.civilite === 'madame') return feminin;
  if (compte?.civilite === 'monsieur') return masculin;
  return `${masculin}(e)`;
}

// --- Messages ------------------------------------------------------------------------

/**
 * Affiche un message dans la zone prévue de la page et y place le focus :
 * il est lu par les lecteurs d'écran et visible à l'écran. Il remplace le
 * message précédent.
 *
 * @param {HTMLElement|null} zone  zone d'affichage (souvent #zone-message)
 * @param {Object} message
 * @param {string} [message.type='succes']  'succes', 'erreur' ou 'info'
 * @param {string} message.titre  phrase principale, en gras
 * @param {string} [message.texte='']  précision facultative, sous le titre
 * @returns {HTMLElement|null} la boîte du message, ou null s'il n'y a pas de zone
 */
export function afficherMessage(zone, { type = 'succes', titre, texte = '' }) {
  if (!zone) return null;
  const boite = creer('div', { classe: `message message-${type}`, tabindex: '-1' },
    icone(type),
    creer('div', {},
      creer('p', { classe: 'message-titre', texte: titre }),
      texte ? creer('p', { texte }) : null));
  zone.replaceChildren(boite);
  boite.focus();
  return boite;
}

/**
 * Efface le message affiché dans une zone.
 *
 * @param {HTMLElement|null} zone  zone d'affichage ; rien ne se passe si elle est absente
 * @returns {void} rien
 */
export function effacerMessage(zone) {
  zone?.replaceChildren();
}

// Message à afficher sur la page suivante (après une redirection) : il est
// gardé le temps du changement de page dans le sessionStorage du navigateur,
// sous ce nom.
const CLE_MESSAGE = 'cafe-des-clics-message';

/**
 * Garde un message pour l'afficher sur la page suivante, juste avant une
 * redirection (ex. « Vous êtes bien déconnectée »).
 *
 * @param {Object} message  même forme que pour afficherMessage() :
 *   { type, titre, texte }
 * @returns {void} rien
 */
export function preparerMessage(message) {
  sessionStorage.setItem(CLE_MESSAGE, JSON.stringify(message));
}

/**
 * Affiche le message gardé par preparerMessage() sur la page précédente,
 * puis l'oublie (il ne s'affiche qu'une fois).
 *
 * @param {HTMLElement|null} zone  zone d'affichage du message
 * @returns {boolean} true si un message a été affiché ; false s'il n'y en
 *   avait pas, s'il n'y a pas de zone ou si le message gardé était illisible
 */
export function afficherMessagePrepare(zone) {
  const brut = sessionStorage.getItem(CLE_MESSAGE);
  if (!brut || !zone) return false;
  sessionStorage.removeItem(CLE_MESSAGE);
  try {
    afficherMessage(zone, JSON.parse(brut));
    return true;
  } catch {
    return false;
  }
}

// --- Erreurs -------------------------------------------------------------------------

// Traduit une erreur de Supabase en phrase claire. Les codes en majuscules
// viennent des fonctions SQL (raise exception 'ATELIER_COMPLET'...). Le code
// 42501 est celui de PostgreSQL quand les droits manquent, par exemple un
// ajout refusé par les règles RLS.
const ERREURS = {
  42501: 'Votre compte n’a pas le droit de faire cette action.',
  invalid_credentials: 'Identifiant ou mot de passe incorrect.',
  user_already_exists: 'Cet identifiant est déjà pris. Choisissez-en un autre, par exemple en ajoutant un chiffre.',
  weak_password: 'Ce mot de passe est trop faible : choisissez au moins 8 caractères.',
  over_request_rate_limit: 'Trop de tentatives. Patientez quelques minutes, puis réessayez.',
  over_email_send_rate_limit: 'Trop de tentatives. Patientez quelques minutes, puis réessayez.',
  ATELIER_COMPLET: 'Désolé, cet atelier vient d’être complet.',
  DEJA_INSCRIT: 'Vous avez déjà une place à cet atelier.',
  ATELIER_COMMENCE: 'Cet atelier a déjà commencé : on ne peut plus s’y inscrire ni s’en désinscrire.',
  ATELIER_INTROUVABLE: 'Cet atelier n’existe plus : il a peut-être été annulé.',
  CONNEXION_REQUISE: 'Vous n’êtes plus connecté. Reconnectez-vous, puis recommencez.',
  DESINSCRIPTION_IMPOSSIBLE: 'Impossible de vous désinscrire : l’atelier a commencé, ou vous n’y étiez plus inscrit.',
  PLACES_INSUFFISANTES: 'Il y a déjà plus d’inscrits que ce nombre de places. Choisissez un nombre au moins égal au nombre d’inscrits.',
  ACCES_REFUSE: 'Cette action est réservée aux bénévoles.',
};

/**
 * Traduit une erreur renvoyée par Supabase en une phrase claire pour la
 * personne. Cherche d'abord le code de l'erreur, puis un code connu dans son
 * texte, puis les signes d'une coupure de réseau.
 *
 * @param {Object|null} erreur  objet erreur de Supabase ; seules ses
 *   propriétés code (string) et message (string) sont lues
 * @returns {string} la phrase à afficher ; une chaîne vide s'il n'y a pas
 *   d'erreur ; une phrase générale si l'erreur est inconnue
 */
export function messageErreur(erreur) {
  if (!erreur) return '';
  if (ERREURS[erreur.code]) return ERREURS[erreur.code];
  const texte = String(erreur.message ?? '');
  for (const [code, phrase] of Object.entries(ERREURS)) {
    if (texte.includes(code)) return phrase;
  }
  if (/fetch|network|réseau/i.test(texte)) {
    return 'La connexion internet semble coupée. Vérifiez-la, puis réessayez.';
  }
  return 'Un problème est survenu. Réessayez dans un instant ; si cela continue, demandez de l’aide au café.';
}

// --- Formulaires -------------------------------------------------------------------

/**
 * Affiche (ou efface, si texte est vide) l'erreur sous un champ de
 * formulaire, et signale le champ comme invalide aux lecteurs d'écran
 * (aria-invalid).
 *
 * @param {string} id  id du champ ; sa zone d'erreur doit avoir l'id
 *   « <id>-erreur » dans la page HTML
 * @param {string} [texte='']  message à afficher ; vide pour effacer
 * @returns {void} rien
 */
export function erreurChamp(id, texte = '') {
  const champ = document.getElementById(id);
  const zone = document.getElementById(`${id}-erreur`);
  if (zone) {
    zone.textContent = texte;
    zone.hidden = !texte;
  }
  if (champ) {
    if (texte) champ.setAttribute('aria-invalid', 'true');
    else champ.removeAttribute('aria-invalid');
  }
}

/**
 * Fait marcher les boutons « Afficher » / « Masquer » des mots de passe.
 * Chaque bouton porte un attribut data-afficher qui contient l'id du champ
 * mot de passe qu'il commande.
 *
 * @returns {void} rien (aucun paramètre)
 */
export function activerBoutonsAfficher() {
  document.querySelectorAll('[data-afficher]').forEach((bouton) => {
    bouton.addEventListener('click', () => {
      const champ = document.getElementById(bouton.dataset.afficher);
      const montrer = champ.type === 'password';
      champ.type = montrer ? 'text' : 'password';
      bouton.textContent = montrer ? 'Masquer' : 'Afficher';
      bouton.setAttribute('aria-label', montrer ? 'Masquer le mot de passe' : 'Afficher le mot de passe');
    });
  });
}

/**
 * Met un bouton d'envoi en attente : il est désactivé (pas de double clic)
 * et affiche un texte d'attente.
 *
 * @param {HTMLButtonElement} bouton  le bouton à mettre en attente
 * @param {string} texteAttente  texte affiché pendant l'attente, ex. « Envoi… »
 * @returns {function(): void} une fonction à appeler, sans paramètre, pour
 *   remettre le bouton dans son état normal (texte d'origine, réactivé)
 */
export function patienter(bouton, texteAttente) {
  const texteNormal = bouton.textContent;
  bouton.disabled = true;
  bouton.textContent = texteAttente;
  return () => {
    bouton.disabled = false;
    bouton.textContent = texteNormal;
  };
}
