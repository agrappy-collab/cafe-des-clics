# Tests de la base de données

`test_base.py` vérifie, en passant par l'API comme le site, que la base Supabase respecte les règles du cadrage : droits des visiteurs, des participants et des bénévoles, places limitées, désinscription. 33 tests.

## Lancer les tests

Depuis la racine du dépôt (Python 3, rien à installer) :

```
python tests/test_base.py
```

Le script affiche chaque test, un bilan, et renvoie le code 0 si tout réussit.

Il travaille sur **sa propre séance à 2 places** (« Séance du test automatique »), créée avec le compte de Marie puis supprimée à la fin avec ses inscriptions. Les essais faits à la main dans le navigateur ne faussent donc pas les résultats, et le script ne laisse rien derrière lui.

## Prérequis

- Les comptes fictifs (`marie.martin` bénévole, `jeanne.dupont`, `paul.durand`, `lucie.bernard`, `tricheur`) existent dans le projet Supabase.
- Leurs mots de passe sont dans un fichier `.env` **hors de ce dépôt**, cherché dans le dossier courant puis dans les dossiers parents (variables `CDC_BENEVOLE_MARIE_MARTIN`, `CDC_PARTICIPANT_JEANNE_DUPONT`, `CDC_PARTICIPANT_PAUL_DURAND`, `CDC_PARTICIPANT_LUCIE_BERNARD`, `CDC_PARTICIPANT_TRICHEUR`). Ne jamais les écrire dans le dépôt : il est public.
- `marie.martin` a le rôle bénévole (elle crée la séance du test).
- Au moins une autre séance à venir existe. Les données de `supabase/002_donnees_test.sql` couvrent 3 semaines à partir de leur création : une fois passées, vider la table `ateliers` et relancer ce fichier dans l'éditeur SQL de Supabase.
