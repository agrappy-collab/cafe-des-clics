// Fenêtre de confirmation (élément <dialog> natif du navigateur : il gère
// le focus, la touche Échap et le fond assombri).
//
// const confirme = await confirmer({ titre, rappel: { titre, texte }, texte, oui, non, danger });
// confirme vaut true si la personne a choisi « oui », false sinon (Non, Échap).
import { creer } from './outils.js';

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
