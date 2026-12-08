// Petits outils partagés par toutes les pages.
import { PREFIXE_MAIL, DOMAINE_MAIL } from './config.js';

// --- Identifiant ---------------------------------------------------------------

// « Jeanne Dupont » → « jeanne.dupont » ; « Hélène » → « helene ».
// Même transformation à la création du compte et à la connexion : la personne
// peut taper son identifiant avec majuscules, accents ou espaces.
export function normaliserIdentifiant(texte) {
  return texte
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // retire les accents
    .toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .trim()
    .replace(/\s+/g, '.');
}

export const FORMAT_IDENTIFIANT = /^[a-z0-9._-]{3,30}$/;

export function identifiantVersMail(identifiant) {
  return PREFIXE_MAIL + identifiant + DOMAINE_MAIL;
}

// --- Redirections ----------------------------------------------------------------

// Seules ces pages sont acceptées dans « ?suite=... » : sinon un lien piégé
// pourrait renvoyer vers un faux site après la connexion.
const PAGES_SURES = ['ateliers.html', 'mon-espace.html', 'espace-benevole.html', 'seance.html'];

export function pageSure(nom) {
  return PAGES_SURES.includes(nom) ? nom : null;
}

// Nom de la page courante, ex. « ateliers.html »
export function nomPage() {
  const nom = window.location.pathname.split('/').pop() || 'index.html';
  return nom.includes('.') ? nom : `${nom}.html`;
}

// --- Création d'éléments ---------------------------------------------------------

// Crée un élément HTML. Les textes passent TOUJOURS par textContent (ou par
// append d'une chaîne, qui crée un nœud texte) : un titre d'atelier contenant
// du code HTML s'affiche tel quel, il n'est jamais exécuté (protection XSS).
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

const SVG = 'http://www.w3.org/2000/svg';
const DESSINS = {
  succes: 'M5 12.5l4.5 4.5L19 7.5',
  erreur: 'M12 7v6M12 16.5v.5M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
  info: 'M12 11v6M12 7.5v.5M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z',
};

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

// accord(compte, 'inscrit', 'inscrite') : selon la civilité du compte
export function accord(compte, masculin, feminin) {
  if (compte?.civilite === 'madame') return feminin;
  if (compte?.civilite === 'monsieur') return masculin;
  return `${masculin}(e)`;
}

// --- Messages ------------------------------------------------------------------------

// Affiche un message (succes | erreur | info) dans la zone prévue de la page
// et y place le focus : il est lu par les lecteurs d'écran et visible à l'écran.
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

export function effacerMessage(zone) {
  zone?.replaceChildren();
}

// Message à afficher sur la page suivante (après une redirection)
const CLE_MESSAGE = 'cafe-des-clics-message';

export function preparerMessage(message) {
  sessionStorage.setItem(CLE_MESSAGE, JSON.stringify(message));
}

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
// viennent des fonctions SQL (raise exception 'ATELIER_COMPLET'...).
const ERREURS = {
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

// Affiche (ou efface, si texte est vide) l'erreur sous un champ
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

// Boutons « Afficher » / « Masquer » des mots de passe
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

// Bouton d'envoi : désactivé avec un texte d'attente, puis remis à l'état normal
export function patienter(bouton, texteAttente) {
  const texteNormal = bouton.textContent;
  bouton.disabled = true;
  bouton.textContent = texteAttente;
  return () => {
    bouton.disabled = false;
    bouton.textContent = texteNormal;
  };
}
