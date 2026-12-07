# Maquettes de l'application d'inscription · Le Café des Clics

Créées le 7 décembre 2026 avec Claude (canevas Design).
Canevas en ligne : https://claude.ai/artifact/PRsBMTRMiZUx52Hi7NYeLh

## Contenu

- `index.html` : sommaire, à ouvrir en premier (double-clic, s'ouvre dans le navigateur).
- `ecrans/` : 20 écrans en HTML/CSS autonome, sans JavaScript.
  - 10 en mobile (390 px) : Ateliers, En-têtes, Connexion, CreerCompte, MonEspace, MonEspaceVide, Desinscription, Benevole, SeanceForm, AlerteSuppression.
  - 10 en ordinateur (1280 px) : les mêmes avec le suffixe `Ordi`.
  - Les boutons qui mènent à un autre écran sont de vrais liens entre les fichiers.
- `source-canevas/` : les fichiers d'origine du canevas (`.dc.html` + `canvas.json`), pour les réimporter ou les modifier dans Claude.

## Style

- Polices : Atkinson Hyperlegible (texte), Fraunces (titres), chargées depuis Google Fonts (connexion Internet nécessaire, sinon repli sur Arial / Georgia).
- Couleurs : crème #FBF5EC, brun #33261D, terracotta #B4532F, sauge #3E5B42, bleu ardoise #2F5F82 (catégorie Smartphone), rouge #9B2C1F (erreurs et suppression).
- Catégories : Atelier en groupe (rond terracotta), Démarches (triangle sauge), Smartphone (carré bleu), toujours avec le nom écrit.
- Boutons en pilule de 64 px, texte de 19 à 23 px, champs de 64 px avec étiquette visible au-dessus.

## Limites

- Ce sont des maquettes figées : les largeurs sont fixes (390 ou 1280 px), les styles sont écrits directement dans chaque élément. Pour le vrai site, il faudra regrouper ces styles dans une feuille CSS commune et rendre la mise en page fluide.
- Données fictives (Jeanne Dupont, Marc Leroy, horaires, adresse, téléphone).
