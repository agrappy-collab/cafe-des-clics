// Affichage des séances (cartes groupées par jour) et désinscription.
// Partagé par la page Ateliers et par « Mon espace ».
import { supabase } from './supabase.js';
import { creer, icone, accord } from './outils.js';
import { cleJour, titreJour, horaire, moment, duree } from './format.js';
import { confirmer } from './dialogue.js';

export const CATEGORIES = {
  groupe: 'Atelier en groupe',
  demarches: 'Démarches',
  smartphone: 'Smartphone',
};

export const NIVEAUX = {
  debutant: 'Débutant',
  intermediaire: 'Un peu à l’aise',
  tous: 'Tous niveaux',
};

export function placesRestantes(atelier) {
  return Math.max(atelier.places - atelier.inscrits, 0);
}

function textePlaces(atelier, pourBenevole) {
  const restantes = placesRestantes(atelier);
  if (pourBenevole) {
    const s = atelier.inscrits > 1 ? 's' : '';
    const complet = restantes === 0 ? ' : complet' : '';
    return `${atelier.inscrits} inscrit${s} sur ${atelier.places} place${atelier.places > 1 ? 's' : ''}${complet}`;
  }
  if (restantes === 0) return `Complet : les ${atelier.places} places sont prises`;
  return `Il reste ${restantes} place${restantes > 1 ? 's' : ''} sur ${atelier.places}`;
}

// « Premiers pas sur l’ordinateur », mardi 12 janvier à 14 h
export function rappelSeance(atelier) {
  return `« ${atelier.titre} », ${moment(new Date(atelier.debut))}`;
}

export function idTitre(atelier) {
  return `seance-${atelier.id}-titre`;
}

// Une carte de séance. « actions » : boutons ou états à placer en bas.
export function carteSeance(atelier, actions = [], { pourBenevole = false } = {}) {
  const debut = new Date(atelier.debut);
  const plein = placesRestantes(atelier) === 0;
  return creer('article', {
    classe: `seance${atelier.deja_inscrit ? ' est-inscrit' : ''}`,
    id: `seance-${atelier.id}`,
    tabindex: '-1',
    'aria-labelledby': idTitre(atelier),
  },
  creer('span', { classe: `categorie ${atelier.categorie}`, texte: CATEGORIES[atelier.categorie] ?? atelier.categorie }),
  creer('h3', { id: idTitre(atelier), texte: atelier.titre }),
  creer('p', { classe: 'seance-moment', texte: `${horaire(debut, atelier.duree_minutes)} (${duree(atelier.duree_minutes)})` }),
  creer('p', { classe: 'seance-niveau' }, 'Niveau : ', creer('strong', { texte: NIVEAUX[atelier.niveau] ?? atelier.niveau })),
  atelier.description ? creer('p', { classe: 'seance-description', texte: atelier.description }) : null,
  creer('p', { classe: `seance-places${plein && !pourBenevole ? ' plein' : ''}`, texte: textePlaces(atelier, pourBenevole) }),
  ...actions);
}

// Remplit « conteneur » avec les séances groupées par jour (titre h2 par jour).
// fabriquerActions(atelier) renvoie la liste des boutons de chaque carte.
export function afficherParJour(conteneur, ateliers, fabriquerActions, options = {}) {
  const jours = new Map();
  for (const atelier of ateliers) {
    const cle = cleJour(new Date(atelier.debut));
    if (!jours.has(cle)) jours.set(cle, []);
    jours.get(cle).push(atelier);
  }
  const sections = [];
  for (const [cle, liste] of jours) {
    const idJour = `jour-${cle}`;
    sections.push(creer('section', { classe: 'jour-seances', 'aria-labelledby': idJour },
      creer('h2', { id: idJour, texte: titreJour(new Date(liste[0].debut)) }),
      creer('div', { classe: 'grille-seances' },
        ...liste.map((atelier) => carteSeance(atelier, fabriquerActions(atelier), options)))));
  }
  conteneur.replaceChildren(...sections);
}

// Pastille « Vous êtes inscrite »
export function etatInscrit(compte) {
  return creer('p', { classe: 'etat-inscrit' },
    icone('succes'),
    accord(compte, 'Vous êtes inscrit', 'Vous êtes inscrite'));
}

// Bouton « Me désinscrire » : demande confirmation, appelle la base, puis
// apres({ error }) pour que la page affiche le résultat.
export function boutonDesinscrire(atelier, apres) {
  const bouton = creer('button', {
    type: 'button',
    classe: 'bouton-lien',
    'aria-describedby': idTitre(atelier),
    texte: 'Me désinscrire',
  });
  bouton.addEventListener('click', async () => {
    const ok = await confirmer({
      titre: 'Vous désinscrire de cet atelier ?',
      rappel: { titre: atelier.titre, texte: moment(new Date(atelier.debut)) },
      texte: 'Votre place sera libérée pour quelqu’un d’autre.',
      oui: 'Oui, me désinscrire',
      non: 'Non, garder ma place',
      danger: true,
    });
    if (!ok) return;
    bouton.disabled = true;
    const { error } = await supabase.rpc('desinscrire', { p_atelier_id: atelier.id });
    apres({ error });
  });
  return bouton;
}

// Bloc « rien à afficher », avec un lien éventuel
export function etatVide(titre, texte, lien = null) {
  return creer('div', { classe: 'vide' },
    creer('p', { classe: 'vide-titre', texte: titre }),
    texte ? creer('p', { texte }) : null,
    lien ? creer('a', { classe: 'bouton bouton-principal', href: lien.href, texte: lien.texte }) : null);
}
