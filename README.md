# Le Café des Clics

Site vitrine **d'exercice** d'un café-atelier associatif **fictif** à Limoges, où l'on aide les personnes peu à l'aise avec le numérique (ateliers débutants, démarches en ligne, permanence smartphone).

Réalisé en suivant la vidéo « Deviens un expert IA avec Claude en 6h » : maquette avec Claude Design, puis développement avec Claude Code.

## Technique

Site statique, sans framework ni étape de build :

- `index.html` : page d'accueil
- `ateliers.html` : calendrier de la semaine, liste des ateliers, inscription
- `style.css` : mise en forme commune, responsive (une règle de mise en page sous 760 px)
- `menu.js` : menu repliable sur mobile (le menu reste affiché si JavaScript est désactivé)

Accessibilité pensée pour un public senior : police Atkinson Hyperlegible, texte de 19 à 23 px, boutons de 64 px de haut, fort contraste, lien d'évitement, focus clavier visible.

## Lancer en local

Ouvrir `index.html` dans un navigateur. Rien à installer.

## À compléter

Adresse, téléphone, photo d'ambiance, pages « Mentions légales » et « Accessibilité » (repérer `[ADRESSE]` et `[À COMPLÉTER]` dans le code).
