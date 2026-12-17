# Le Café des Clics

Site **d'exercice** d'un café-atelier associatif **fictif** à Limoges, où l'on aide les personnes peu à l'aise avec le numérique (ateliers débutants, démarches en ligne, permanence smartphone).

Réalisé en suivant la vidéo « Deviens un expert IA avec Claude en 6h » : maquette avec Claude Design, puis développement avec Claude Code.

Sur la branche `mvp-inscriptions`, le site devient une **application d'inscription aux ateliers** : les participants créent un compte, s'inscrivent aux séances et se désinscrivent ; les bénévoles créent, modifient et suppriment les séances et consultent la liste des inscrits. La base ne contient que des **données fictives**.

## Organisation

```
netlify.toml        publish = "public" : seul le dossier public/ est mis en ligne
public/             le site (HTML, CSS, JavaScript), sans étape de build
  index.html          accueil
  ateliers.html       séances à venir, places restantes, inscription
  connexion.html      connexion par identifiant (sans adresse mail)
  creer-compte.html   création d'un compte participant
  mon-espace.html     mes ateliers, désinscription
  espace-benevole.html  séances à venir, liste des inscrits, suppression (bénévoles)
  seance.html         créer ou modifier une séance (bénévoles)
  style.css           mise en forme commune, responsive (règles mobiles sous 760 px)
  js/                 un module par rôle :
    config.js           adresse du projet Supabase et clé publique
    supabase.js         client Supabase (bibliothèque en version figée)
    auth.js             compte connecté, en-tête, redirections
    outils.js           identifiant, messages, erreurs traduites, formulaires
    format.js           dates à l'heure de Paris (« mardi 12 janvier, 14 h »)
    seances.js          cartes des séances, désinscription
    dialogue.js         fenêtre de confirmation
    menu.js             menu dépliable sur téléphone
    ateliers.js, connexion.js, creer-compte.js, mon-espace.js,
    espace-benevole.js, seance.js, entete.js : une par page
supabase/           base de données (à exécuter dans l'éditeur SQL de Supabase)
  001_schema.sql      tables, règles de sécurité (RLS), fonctions
  002_donnees_test.sql  séances fictives des 3 prochaines semaines
  003_supprimer_compte.sql  fonction supprimer_mon_compte() (tests, futur RGPD)
tests/              tests automatiques de la base et du site (voir tests/README.md)
```

## Sécurité, en bref

- **Les droits sont dans la base**, pas dans les pages : règles RLS sur toutes les tables, inscription et désinscription uniquement par des fonctions SQL qui vérifient tout (places, doublons, séance commencée). Une séance pleine refuse toute inscription, même en contournant la page.
- La clé `sb_publishable_...` de `public/js/config.js` est **faite pour être publique**. La clé secrète (`sb_secret_...`) ne doit **jamais** entrer dans ce dépôt.
- Les textes venant de la base sont affichés avec `textContent`, jamais `innerHTML` (protection contre les failles XSS).
- Après la connexion, seules quelques pages du site sont acceptées comme destination.
- En-têtes de sécurité envoyés par Netlify (`netlify.toml`) : politique de sécurité du contenu (CSP) qui n'autorise que nos fichiers (bibliothèque Supabase comprise), Google Fonts et notre base ; affichage dans le cadre d'un autre site interdit.
- **Bibliothèque Supabase hébergée sur le site**, pas sur un CDN : `public/js/vendor/supabase-js-2.120.0.js` (supabase-js 2.120.0 et ses dépendances réunies par esbuild, recette dans `public/js/supabase.js`). Empreinte SHA-256 attendue :
  `FB24A394EC4BD0F0146236E91AE695B074831D6EC2221AD28BD76F6E9CB8F2BD`
  Vérification (PowerShell) : `(Get-FileHash public/js/vendor/supabase-js-2.120.0.js).Hash`. Une empreinte différente signale une retouche du fichier : le reconstruire avec la recette. `.gitattributes` empêche Git de modifier ses fins de ligne. À chaque mise à jour de version, noter la nouvelle empreinte ici.

## Accessibilité

Pensée pour un public senior : police Atkinson Hyperlegible, texte de 19 à 23 px, boutons de 64 px de haut, fort contraste, catégories reconnaissables par une forme et un texte (pas seulement la couleur), lien d'évitement, focus clavier visible, messages lus par les lecteurs d'écran.

## Lancer en local

Les pages utilisent des modules JavaScript : il faut un petit serveur local (ouvrir le fichier directement ne suffit plus).

```
cd public
python -m http.server 8000
```

Puis ouvrir http://localhost:8000 dans le navigateur.

## Premier bénévole

Créer le compte depuis la page « Créer mon compte », puis dans l'éditeur SQL de Supabase :

```sql
update public.profils set role = 'benevole' where identifiant = 'marie.martin';
```

## À compléter

Adresse, téléphone, photo d'ambiance, pages « Mentions légales » et « Accessibilité » (repérer `[ADRESSE]` et `[À COMPLÉTER]` dans le code).
