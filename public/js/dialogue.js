// Fenêtre de confirmation (élément <dialog> natif du navigateur : il gère
// le focus, la touche Échap et le fond assombri).
//
// const confirme = await confirmer({ titre, rappel: { titre, texte }, texte, oui, non, danger });
// confirme vaut true si la personne a choisi « oui », false sinon (Non, Échap).
import { creer } from './outils.js';

/**
 * Ouvre une fenêtre de confirmation et attend la réponse de la personne.
 * Le bouton « Non » reçoit le focus en premier, par prudence. La fenêtre
 * est retirée de la page une fois fermée.
 *
 * @param {Object} options
 * @param {string} options.titre  la question, ex. « Supprimer cette séance ? »
 * @param {{titre: string, texte: string}|null} [options.rappel=null]  encadré
 *   qui rappelle de quoi il s'agit (ex. titre et date de la séance)
 * @param {string} [options.texte='']  explication sous la question
 * @param {string} options.oui  texte du bouton d'accord, ex. « Oui, supprimer la séance »
 * @param {string} options.non  texte du bouton de refus, ex. « Non, garder la séance »
 * @param {boolean} [options.danger=false]  true pour une action risquée
 *   (bouton d'accord en rouge)
 * @returns {Promise<boolean>} true si la personne a choisi « oui » ; false
 *   pour « non » ou la touche Échap
 */
export function confirmer({ titre, rappel = null, texte = '', oui, non, danger = false }) {
  return new Promise((resolve) => {
    const dialogue = creer('dialog', {
      classe: `dialogue${danger ? ' danger' : ''}`,
      role: 'alertdialog',
      'aria-labelledby': 'dialogue-titre',
      'aria-describedby': texte ? 'dialogue-texte' : null,
    });
    const boutonOui = creer('button', {
      type: 'button',
      classe: `bouton bouton-large ${danger ? 'bouton-danger' : 'bouton-principal'}`,
      texte: oui,
    });
    const boutonNon = creer('button', { type: 'button', classe: 'bouton bouton-large bouton-neutre', texte: non });

    dialogue.append(creer('div', { classe: 'dialogue-contenu' },
      creer('h2', { id: 'dialogue-titre', texte: titre }),
      rappel ? creer('div', { classe: 'dialogue-rappel' },
        creer('strong', { texte: rappel.titre }),
        creer('span', { texte: rappel.texte })) : null,
      texte ? creer('p', { id: 'dialogue-texte', texte }) : null,
      creer('div', { classe: 'dialogue-boutons' }, boutonOui, boutonNon)));

    let reponse = false;
    boutonOui.addEventListener('click', () => { reponse = true; dialogue.close(); });
    boutonNon.addEventListener('click', () => dialogue.close());
    dialogue.addEventListener('close', () => { dialogue.remove(); resolve(reponse); });

    document.body.append(dialogue);
    dialogue.showModal();
    boutonNon.focus(); // par prudence, le choix proposé d'abord est « Non »
  });
}
