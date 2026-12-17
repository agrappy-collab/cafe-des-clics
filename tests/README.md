# Tests automatiques

Trois scripts complémentaires, à relancer après chaque modification (tests de non-régression) :

| Script | Ce qu'il teste | Comment | Tests |
|---|---|---|---|
| `test_base.py` | les règles de la base Supabase : droits des visiteurs, des participants et des bénévoles, places limitées, désinscription | par l'API, comme le site, sans navigateur | 33 |
| `test_site.py` | le site lui-même, parcours de la recette : pages en ligne, connexion, inscription, « Mon espace », désinscription, espace bénévole, création, modification et suppression d'une séance, menu sur téléphone, création de compte (messages d'erreur, mise en forme du téléphone, identifiant déjà pris, création réelle puis suppression du compte), aucune ressource bloquée par la politique de sécurité (CSP, `netlify.toml`) | dans un vrai navigateur (Chrome piloté par Selenium) | 38 (37 en local) |
| `test_concurrence.py` | les clics simultanés : 4 participants envoient 12 demandes d'inscription au même instant sur une séance à 2 places. Exactement 2 doivent réussir, pour 2 personnes différentes | par l'API, 12 demandes parallèles, répété 5 fois | 5 tours |

`outils_test.py` regroupe ce que les scripts partagent : lecture du `.env`, appels à l'API Supabase, connexion.

## Lancer les tests

Depuis la racine du dépôt :

```
python tests/test_base.py
python tests/test_concurrence.py

pip install selenium                          (une seule fois)
python tests/test_site.py                     site en ligne, navigateur caché
python tests/test_site.py --voir              idem, en regardant le navigateur travailler
python tests/test_site.py http://localhost:8000    version locale (serveur lancé dans public/)
```

Chaque script affiche ses tests, un bilan, et renvoie le code 0 si tout réussit. En cas d'échec, `test_site.py` indique la page en cours et enregistre une capture d'écran.

Chaque script travaille sur **sa propre séance** (« Séance du test automatique », « Séance du test navigateur », « Séance du test de concurrence »), créée avec le compte de Marie puis supprimée à la fin avec ses inscriptions. Les essais faits à la main ne faussent donc pas les résultats.

Si un script s'arrête en route (erreur, Ctrl+C) :

- `test_site.py` nettoie quand même tout de suite (bloc `finally`) : ses séances, et le compte de test qu'il a créé ;
- `test_base.py` et `test_concurrence.py` laissent leurs séances en base jusqu'au lancement suivant, qui les supprime avant de commencer.

## Prérequis

- Les comptes fictifs (`marie.martin` bénévole, `jeanne.dupont`, `paul.durand`, `lucie.bernard`, `tricheur`) existent dans le projet Supabase. `marie.martin` a le rôle bénévole.
- Leurs mots de passe sont dans un fichier `.env` **hors de ce dépôt**, cherché dans le dossier courant puis dans les dossiers parents (variables `CDC_BENEVOLE_MARIE_MARTIN`, `CDC_PARTICIPANT_JEANNE_DUPONT`, `CDC_PARTICIPANT_PAUL_DURAND`, `CDC_PARTICIPANT_LUCIE_BERNARD`, `CDC_PARTICIPANT_TRICHEUR`). Ne jamais les écrire dans le dépôt : il est public.
- La fonction `supprimer_mon_compte()` existe dans la base : exécuter une fois `supabase/003_supprimer_compte.sql` dans l'éditeur SQL de Supabase. `test_site.py` crée un vrai compte participant (`test.auto.<date et heure>`, mot de passe tiré au hasard) et l'efface avec cette fonction, même si le script s'arrête en route. Si l'effacement échoue, le script le signale en échec avec l'identifiant à effacer à la main (Supabase, Authentication > Users). Ce parcours suppose que la confirmation par mail est désactivée dans Supabase : si elle est activée un jour, chaque lancement enverra un vrai mail et le compte créé ne pourra pas se connecter.
- Au moins une autre séance à venir existe. Les données de `supabase/002_donnees_test.sql` couvrent 3 semaines à partir de leur création : une fois passées, vider la table `ateliers` et relancer ce fichier dans l'éditeur SQL de Supabase.
- Pour `test_site.py` : Google Chrome installé. Selenium télécharge lui-même le pilote adapté à la version de Chrome (un ancien `chromedriver` présent dans le PATH est ignoré).

## Bon à savoir

En ligne, Netlify retire le `.html` des adresses (`/seance` au lieu de `/seance.html`). Le site et les tests en tiennent compte.

Netlify ajoute aussi à chaque page un badge « Powered by Netlify », dans un cadre `about:srcdoc` qui contient du code écrit directement dans la page. La politique de sécurité (CSP) le bloque : c'est voulu, on garde la protection plutôt que le badge. `test_site.py` ignore donc ces blocages-là, et seulement ceux-là.
