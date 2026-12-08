// Page « Créer mon compte »
//
// Les vérifications ci-dessous reprennent celles de la base (table profils) :
// elles servent à donner un message clair tout de suite. Si quelqu'un les
// contourne, la base refuse quand même le compte.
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

// Lit et vérifie le formulaire. Renvoie les valeurs, ou null s'il y a une erreur.
function lireFormulaire() {
  const civilite = formulaire.querySelector('input[name="civilite"]:checked')?.value ?? '';
  const prenom = document.getElementById('prenom').value.trim().replace(/\s+/g, ' ');
  const nom = document.getElementById('nom').value.trim().replace(/\s+/g, ' ');
  const telephone = document.getElementById('telephone').value.trim().replace(/[-\s]+/g, ' ');
  const identifiant = normaliserIdentifiant(champIdentifiant.value);
  const motDePasse = document.getElementById('mot-de-passe').value;

  const erreurs = [];
  const verifier = (id, condition, texte) => {
    if (condition) return;
    erreurChamp(id, texte);
    erreurs.push(id);
  };

  verifier('civilite', civilite === 'madame' || civilite === 'monsieur', 'Choisissez Madame ou Monsieur.');
  verifier('prenom', prenom.length >= 1 && prenom.length <= 50, 'Entrez votre prénom.');
  verifier('nom', nom.length >= 1 && nom.length <= 50, 'Entrez votre nom.');
  const chiffres = telephone.replace(/\D/g, '').length;
  verifier('telephone', /^[0-9 +.]{10,20}$/.test(telephone) && chiffres >= 10,
    'Ce numéro ne semble pas complet. Exemple : 06 12 34 56 78');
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
