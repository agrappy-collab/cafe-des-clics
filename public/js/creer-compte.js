// Page « Créer mon compte » (creer-compte.html) : formulaire de création d'un
// compte participant. Une personne déjà connectée est renvoyée ailleurs.
//
// Les vérifications ci-dessous reprennent celles de la base (table profils) :
// elles servent à donner un message clair tout de suite. Si quelqu'un les
// contourne, la base refuse quand même le compte.
//
// Les commentaires des fonctions suivent le format JSDoc (@param, @returns).
import { supabase } from './supabase.js';
import { demarrerPage, destinationApresConnexion } from './auth.js';
import {
  normaliserIdentifiant, FORMAT_IDENTIFIANT, identifiantVersMail, accord,
  afficherMessage, effacerMessage, preparerMessage, messageErreur, erreurChamp,
  activerBoutonsAfficher, patienter,
} from './outils.js';

const formulaire = document.getElementById('formulaire');
const zoneMessage = document.getElementById('zone-message');
const champIdentifiant = document.getElementById('identifiant');
const apercu = document.getElementById('identifiant-apercu');

const compteActuel = await demarrerPage();
if (compteActuel) window.location.replace(destinationApresConnexion(compteActuel.role));

document.getElementById('lien-connexion').href = `connexion.html${window.location.search}`;
activerBoutonsAfficher();

// Montre l'identifiant tel qu'il sera enregistré (« Jeanne Dupont » → « jeanne.dupont »)
champIdentifiant.addEventListener('input', () => {
  const identifiant = normaliserIdentifiant(champIdentifiant.value);
  apercu.textContent = identifiant && identifiant !== champIdentifiant.value
    ? `Votre identifiant sera : ${identifiant}`
    : '';
});

// Téléphone : seulement des chiffres, 10 au maximum, rangés par paires
// (« 06 12 34 56 78 »). « +33 6 12... » collé depuis un répertoire devient « 06 12... ».
const champTelephone = document.getElementById('telephone');

/**
 * Garde seulement les chiffres d'un numéro de téléphone, 10 au plus. Un
 * indicatif « +33 » ou « 0033 » au début devient « 0 ».
 * Limite connue : un indicatif tapé caractère par caractère n'est pas
 * converti (« + » seul est effacé, « 0033 » devient « 00 33 », que le
 * motif ne reconnaît plus) ; seul un numéro collé d'un coup est converti.
 *
 * @param {string} texte  le numéro tel qu'il est dans le champ
 * @returns {string} les chiffres seuls, ex. « 0612345678 » (peut faire
 *   moins de 10 chiffres)
 */
function chiffresTelephone(texte) {
  const nettoye = texte.trim().replace(/^(\+|00)33\s*\(?0?\)?/, '0');
  return nettoye.replace(/\D/g, '').slice(0, 10);
}

/**
 * Range les chiffres d'un numéro par paires.
 *
 * @param {string} chiffres  chiffres seuls, ex. « 0612345678 »
 * @returns {string} ex. « 06 12 34 56 78 » (une paire incomplète reste à la fin)
 */
function formaterTelephone(chiffres) {
  return chiffres.replace(/(\d{2})(?=\d)/g, '$1 ');
}

// À chaque saisie, le numéro est remis en forme ; le curseur est replacé
// après le même nombre de chiffres, pour que la personne puisse continuer
// à taper là où elle était.
champTelephone.addEventListener('input', () => {
  const avant = champTelephone.value;
  // Position du curseur exprimée en nombre de chiffres, pour la retrouver après
  const position = champTelephone.selectionStart ?? avant.length;
  const chiffresAvantCurseur = chiffresTelephone(avant.slice(0, position)).length;
  const formate = formaterTelephone(chiffresTelephone(avant));
  if (formate === avant) return;
  champTelephone.value = formate;
  let curseur = 0;
  for (let vus = 0; curseur < formate.length && vus < chiffresAvantCurseur; curseur += 1) {
    if (/\d/.test(formate[curseur])) vus += 1;
  }
  champTelephone.setSelectionRange(curseur, curseur);
});

/**
 * Lit et vérifie le formulaire. Chaque champ incorrect reçoit son message
 * d'erreur (erreurChamp) et le focus va sur le premier à corriger.
 *
 * @returns {{civilite: string, prenom: string, nom: string, telephone: string,
 *   identifiant: string, motDePasse: string}|null} les valeurs nettoyées
 *   (espaces en trop retirés, téléphone mis en forme, identifiant
 *   normalisé), ou null s'il y a au moins une erreur (aucun paramètre)
 */
function lireFormulaire() {
  const civilite = formulaire.querySelector('input[name="civilite"]:checked')?.value ?? '';
  const prenom = document.getElementById('prenom').value.trim().replace(/\s+/g, ' ');
  const nom = document.getElementById('nom').value.trim().replace(/\s+/g, ' ');
  const chiffres = chiffresTelephone(champTelephone.value);
  const telephone = formaterTelephone(chiffres);
  const identifiant = normaliserIdentifiant(champIdentifiant.value);
  const motDePasse = document.getElementById('mot-de-passe').value;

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

  verifier('civilite', civilite === 'madame' || civilite === 'monsieur', 'Choisissez Madame ou Monsieur.');
  verifier('prenom', prenom.length >= 1 && prenom.length <= 50, 'Entrez votre prénom.');
  verifier('nom', nom.length >= 1 && nom.length <= 50, 'Entrez votre nom.');
  verifier('telephone', /^0\d{9}$/.test(chiffres),
    chiffres.length < 10
      ? `Il manque des chiffres : un numéro compte 10 chiffres (vous en avez tapé ${chiffres.length}). Exemple : 06 12 34 56 78`
      : 'Un numéro français commence par 0. Exemple : 06 12 34 56 78');
  verifier('identifiant', FORMAT_IDENTIFIANT.test(identifiant),
    identifiant.length < 3
      ? 'Choisissez un identifiant d’au moins 3 caractères.'
      : 'Utilisez seulement des lettres, des chiffres, des points ou des tirets (30 caractères au plus).');
  verifier('mot-de-passe', motDePasse.length >= 8, 'Le mot de passe doit faire au moins 8 caractères.');

  if (erreurs.length) {
    // Focus sur le premier champ à corriger (premier bouton radio pour la civilité)
    const premier = erreurs[0] === 'civilite'
      ? formulaire.querySelector('input[name="civilite"]')
      : document.getElementById(erreurs[0]);
    premier.focus();
    return null;
  }
  return { civilite, prenom, nom, telephone, identifiant, motDePasse };
}

// Envoi du formulaire : vérification, création du compte dans Supabase,
// puis redirection (connectée) vers la page prévue, avec un message
// d'accueil. Cas qui ne devrait pas arriver : sans session ouverte après la
// création, la personne est envoyée vers la page de connexion. Les erreurs
// connues (identifiant pris, mot de passe trop faible) s'affichent sous le
// champ concerné, les autres en haut de page.
formulaire.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  effacerMessage(zoneMessage);
  ['civilite', 'prenom', 'nom', 'telephone', 'identifiant', 'mot-de-passe'].forEach((id) => erreurChamp(id));

  const valeurs = lireFormulaire();
  if (!valeurs) return;

  const finAttente = patienter(formulaire.querySelector('[type="submit"]'), 'Création en cours…');
  // Les informations du profil voyagent dans les « métadonnées » du compte ;
  // la base les recopie dans la table profils (trigger creer_profil), avec
  // TOUJOURS le rôle participant, quoi qu'on envoie.
  const { data, error } = await supabase.auth.signUp({
    email: identifiantVersMail(valeurs.identifiant),
    password: valeurs.motDePasse,
    options: {
      data: {
        civilite: valeurs.civilite,
        prenom: valeurs.prenom,
        nom: valeurs.nom,
        telephone: valeurs.telephone,
      },
    },
  });

  if (error) {
    finAttente();
    if (error.code === 'user_already_exists') {
      erreurChamp('identifiant', messageErreur(error));
      champIdentifiant.focus();
    } else if (error.code === 'weak_password') {
      erreurChamp('mot-de-passe', messageErreur(error));
      document.getElementById('mot-de-passe').focus();
    } else {
      afficherMessage(zoneMessage, { type: 'erreur', titre: 'Le compte n’a pas pu être créé.', texte: messageErreur(error) });
    }
    return;
  }

  const compte = { civilite: valeurs.civilite };
  if (!data.session) {
    // Ne devrait pas arriver (confirmation par mail désactivée) : on envoie
    // vers la connexion plutôt que de laisser la personne bloquée.
    preparerMessage({ type: 'succes', titre: 'Votre compte est créé.', texte: `Connectez-vous avec votre identifiant : ${valeurs.identifiant}` });
    window.location.replace(`connexion.html${window.location.search}`);
    return;
  }

  preparerMessage({
    type: 'succes',
    titre: `Bienvenue ${valeurs.prenom} ! Votre compte est créé.`,
    texte: `Retenez bien votre identifiant : ${valeurs.identifiant}. Vous êtes ${accord(compte, 'connecté', 'connectée')}, vous pouvez vous inscrire aux ateliers.`,
  });
  window.location.replace(destinationApresConnexion('participant'));
});
