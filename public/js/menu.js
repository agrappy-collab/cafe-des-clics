// Menu dépliable sur téléphone (écrans de moins de 760 px), chargé par
// toutes les pages.
//
// Script classique (pas un module), chargé dans <head> : la classe « js » est
// posée avant l'affichage de la page, donc le menu n'apparaît pas une fraction
// de seconde avant de se replier. Sans JavaScript, la classe n'est pas posée
// et le menu reste affiché en entier : personne n'est bloqué.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const bouton = document.querySelector('.bouton-menu');
  const menu = document.getElementById('menu-deroulant');
  if (!bouton || !menu) return;

  /**
   * Ouvre ou ferme le menu, et l'annonce aux lecteurs d'écran (aria-expanded).
   * @param {boolean} ouvert  true pour ouvrir, false pour fermer
   * @returns {void} rien
   */
  const ouvrir = (ouvert) => {
    menu.classList.toggle('ouvert', ouvert);
    bouton.setAttribute('aria-expanded', String(ouvert));
  };

  bouton.addEventListener('click', () => ouvrir(!menu.classList.contains('ouvert')));

  // Échap referme le menu et remet le focus sur le bouton
  document.addEventListener('keydown', (evenement) => {
    if (evenement.key === 'Escape' && menu.classList.contains('ouvert')) {
      ouvrir(false);
      bouton.focus();
    }
  });
});
