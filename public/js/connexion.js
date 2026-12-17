// Page « Se connecter » (connexion.html) : formulaire identifiant et mot de
// passe. Après la connexion, la personne revient sur la page d'où elle
// venait si c'est une page sûre (?suite=…), sinon sur sa page habituelle
// (voir destinationApresConnexion() dans auth.js).
// Ce fichier n'a pas de fonction nommée : tout se passe au chargement de la
// page et à l'envoi du formulaire.
import { supabase } from './supabase.js';
import {
  demarrerPage, lireCompte, destinationApresConnexion, numeroAtelierDemande,
} from './auth.js';
import {
  normaliserIdentifiant, FORMAT_IDENTIFIANT, identifiantVersMail, accord,
  afficherMessage, effacerMessage, preparerMessage, messageErreur, erreurChamp,
  activerBoutonsAfficher, patienter,
} from './outils.js';

const formulaire = document.getElementById('formulaire');
const zoneMessage = document.getElementById('zone-message');
const champIdentifiant = document.getElementById('identifiant');
const champMotDePasse = document.getElementById('mot-de-passe');

// Déjà connecté : inutile de rester ici
const compteActuel = await demarrerPage();
if (compteActuel) window.location.replace(destinationApresConnexion(compteActuel.role));

// « Créer mon compte » garde la page de retour (?suite=...&atelier=...)
document.getElementById('lien-creer-compte').href = `creer-compte.html${window.location.search}`;

activerBoutonsAfficher();

// Envoi du formulaire : vérifications simples, connexion à Supabase, puis
// redirection avec un message de bienvenue. Un refus d'identifiants donne
// toujours le même message vague (« Identifiant ou mot de passe incorrect »,
// comme Supabase), que l'identifiant existe ou non. Les autres échecs
// (trop de tentatives, réseau coupé) ont leur propre message.
// Attention : ce flou ne cache pas qu'un identifiant existe. La page
// « Créer mon compte » répond « Cet identifiant est déjà pris » : c'est un
// choix d'ergonomie pour un public senior, qui doit savoir quoi corriger.
formulaire.addEventListener('submit', async (evenement) => {
  evenement.preventDefault();
  effacerMessage(zoneMessage);
  erreurChamp('identifiant');
  erreurChamp('mot-de-passe');

  const identifiant = normaliserIdentifiant(champIdentifiant.value);
  const motDePasse = champMotDePasse.value;

  // Vérifications simples avant d'interroger la base
  let premierChampEnErreur = null;
  if (!identifiant) {
    erreurChamp('identifiant', 'Entrez votre identifiant.');
    premierChampEnErreur ??= champIdentifiant;
  }
  if (!motDePasse) {
    erreurChamp('mot-de-passe', 'Entrez votre mot de passe.');
    premierChampEnErreur ??= champMotDePasse;
  }
  if (premierChampEnErreur) {
    premierChampEnErreur.focus();
    return;
  }
  // Un identifiant impossible ne peut correspondre à aucun compte
  if (!FORMAT_IDENTIFIANT.test(identifiant)) {
    afficherMessage(zoneMessage, { type: 'erreur', titre: 'Connexion impossible', texte: 'Identifiant ou mot de passe incorrect.' });
    return;
  }

  const finAttente = patienter(formulaire.querySelector('[type="submit"]'), 'Connexion en cours…');
  const { error } = await supabase.auth.signInWithPassword({
    email: identifiantVersMail(identifiant),
    password: motDePasse,
  });
  if (error) {
    finAttente();
    afficherMessage(zoneMessage, { type: 'erreur', titre: 'Connexion impossible', texte: messageErreur(error) });
    return;
  }

  // compte peut valoir null si la lecture du profil échoue (réseau coupé
  // juste après la connexion) : le message reste correct, sans prénom.
  const compte = await lireCompte();
  const bonjour = compte?.prenom ? `Bonjour ${compte.prenom}` : 'Bonjour';
  preparerMessage({
    type: 'succes',
    titre: `${bonjour}, vous êtes ${accord(compte, 'connecté', 'connectée')}.`,
    texte: numeroAtelierDemande()
      ? 'Appuyez sur « M’inscrire » sous l’atelier choisi pour réserver votre place.'
      : '',
  });
  // replace : le bouton « Retour » ne ramène pas sur le formulaire
  window.location.replace(destinationApresConnexion(compte?.role));
});
