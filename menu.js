// Ouvre et ferme le menu sur mobile.
// Sans JavaScript, le menu reste simplement affiché en entier (voir style.css, classe .js).
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', function () {
  var bouton = document.querySelector('.bouton-menu');
  var menu = document.getElementById('menu-principal');
  if (!bouton || !menu) return;

  bouton.addEventListener('click', function () {
    var ouvert = menu.classList.toggle('ouvert');
    // aria-expanded indique aux lecteurs d'écran si le menu est ouvert
    bouton.setAttribute('aria-expanded', ouvert ? 'true' : 'false');
  });
});
