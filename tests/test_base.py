"""Tests de la base de données du Café des Clics (Supabase).

Vérifie, en passant par l'API exactement comme le fera le site, que les règles
du cadrage sont respectées : droits des visiteurs, des participants et des
bénévoles, places limitées, désinscription.

Lancement (Python 3, aucune bibliothèque à installer) :
    python tests/test_base.py

Les mots de passe des comptes fictifs sont lus dans un fichier .env, cherché
dans le dossier courant puis dans les dossiers parents. Ils ne sont jamais
écrits dans ce dépôt. Variables attendues : CDC_BENEVOLE_MARIE_MARTIN,
CDC_PARTICIPANT_JEANNE_DUPONT, CDC_PARTICIPANT_PAUL_DURAND,
CDC_PARTICIPANT_LUCIE_BERNARD, CDC_PARTICIPANT_TRICHEUR.

Le script travaille sur une séance à 2 places qu'il crée lui-même (compte
bénévole de Marie) et qu'il supprime à la fin, avec ses inscriptions : les
essais faits à la main dans le navigateur ne faussent pas les résultats.
Il faut seulement au moins une autre séance à venir (002_donnees_test.sql).
"""

import sys
import urllib.parse
from datetime import datetime, timedelta, timezone

from outils_test import appel, connexion, lire_env, message

# Ce script n'a pas de fonction main() : il s'exécute de haut en bas, section
# par section. Seuls verdict() et seances() sont des fonctions.

# Comptes fictifs utilisés, avec la variable du .env qui contient leur mot de passe.
COMPTES = {
    "marie.martin": "CDC_BENEVOLE_MARIE_MARTIN",
    "jeanne.dupont": "CDC_PARTICIPANT_JEANNE_DUPONT",
    "paul.durand": "CDC_PARTICIPANT_PAUL_DURAND",
    "lucie.bernard": "CDC_PARTICIPANT_LUCIE_BERNARD",
    "tricheur": "CDC_PARTICIPANT_TRICHEUR",
}

# Un booléen par test (True = réussi), rempli par verdict() pour le bilan final.
resultats = []

# Affiche correctement les accents dans le terminal Windows.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


# --- Outils -----------------------------------------------------------------

def verdict(nom, ok, detail=""):
    """Enregistre le résultat d'un test et l'affiche sur une ligne.

    Entrées :
        nom (str) : ce que le test vérifie, en une phrase.
        ok (bool) : True si le test a réussi.
        detail (str) : précision affichée entre parenthèses ; vide pour rien.
    Renvoie : rien. Ajoute ok à la liste globale resultats (pour le bilan)."""
    resultats.append(ok)
    print(("  OK    " if ok else "  ECHEC ") + nom + (f"  ({detail})" if detail else ""))


def seances(jeton=None):
    """Lit les séances à venir, comme la page Ateliers du site.

    Entrée : jeton (str | None), jeton de connexion ; None pour lire en
        visiteur (deja_inscrit vaut alors toujours False).
    Renvoie : list de dict, une séance par élément (colonnes de la fonction
        SQL ateliers_a_venir()). En cas d'erreur de l'API, renvoie la
        réponse d'erreur à la place (dict ou str)."""
    return appel("POST", "/rest/v1/rpc/ateliers_a_venir", {}, jeton)[1]


# --- Préparation --------------------------------------------------------------

env = lire_env()
manquants = [v for v in COMPTES.values() if v not in env]
if manquants:
    sys.exit("Variables absentes du .env : " + ", ".join(manquants))
mdp = {ident: env[var] for ident, var in COMPTES.items()}

jeanne, paul, lucie, marie, tricheur = (
    connexion(i, mdp[i]) for i in ("jeanne.dupont", "paul.durand", "lucie.bernard", "marie.martin", "tricheur")
)

# Le test travaille sur SA PROPRE séance à 2 places, créée par Marie et
# supprimée à la fin : les essais faits à la main dans le navigateur (comptes
# inscrits sur les séances fictives) ne peuvent pas fausser les résultats.
TITRE_TEST = "Séance du test automatique"
for titre in (TITRE_TEST, "Atelier créé par le test", "Atelier modifié par le test", "Séance déjà commencée"):
    # Restes d'une exécution précédente interrompue
    appel("DELETE", "/rest/v1/ateliers?titre=eq." + urllib.parse.quote(titre), jeton=marie)

dans_un_mois = (datetime.now(timezone.utc) + timedelta(days=30)).replace(microsecond=0).isoformat()
s, c = appel("POST", "/rest/v1/ateliers", {"titre": TITRE_TEST, "categorie": "smartphone", "niveau": "tous",
                                           "debut": dans_un_mois, "duree_minutes": 60, "places": 2},
             marie, retour=True)
if s != 201:
    sys.exit(f"Impossible de créer la séance de test (Marie est-elle bénévole ?) : {message(c)}")
test = c[0]

liste = seances()
autre = next((a for a in liste if a["id"] != test["id"]), None)
if not autre:
    sys.exit("Aucune autre séance à venir : relancer supabase/002_donnees_test.sql "
             "(après avoir vidé la table ateliers).")
T, A = test["id"], autre["id"]


# --- 1. Visiteur non connecté -----------------------------------------------

print("=== 1. Visiteur non connecté ===")
verdict("voit les séances à venir", isinstance(liste, list) and len(liste) > 0, f"{len(liste)} séances")
s, c = appel("GET", "/rest/v1/profils?select=*")
verdict("ne lit pas les profils", s in (401, 403), f"HTTP {s}")
s, c = appel("GET", "/rest/v1/inscriptions?select=*")
verdict("ne lit pas les inscriptions", s in (401, 403), f"HTTP {s}")
s, c = appel("POST", "/rest/v1/ateliers", {"titre": "Piratage", "categorie": "groupe",
                                           "debut": "2027-03-01T13:00:00Z", "duree_minutes": 60})
verdict("ne crée pas de séance", s in (401, 403), f"HTTP {s}")
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T})
verdict("ne s'inscrit pas", s >= 400, f"HTTP {s}")


# --- 2. Création de compte --------------------------------------------------

print("\n=== 2. Tentatives de triche à la création de compte ===")
s, c = appel("POST", "/auth/v1/signup", {"email": "pirate.cafe@gmail.com", "password": "MotDePasse2026",
                                         "data": {"civilite": "monsieur", "prenom": "Pi", "nom": "Rate",
                                                  "telephone": "0600000000"}})
verdict("compte hors format refusé", s >= 400, message(c))
s, c = appel("GET", "/rest/v1/profils?select=identifiant,role", jeton=tricheur)
verdict("compte créé en se déclarant bénévole resté participant",
        s == 200 and c and c[0]["role"] == "participant", str(c))


# --- 3. Participante ----------------------------------------------------------

print("\n=== 3. Participante (Jeanne) : ce qu'elle ne doit pas pouvoir faire ===")
s, c = appel("GET", "/rest/v1/profils?select=identifiant,role", jeton=jeanne)
verdict("ne voit que son propre profil", s == 200 and len(c) == 1 and c[0]["identifiant"] == "jeanne.dupont")
s, c = appel("PATCH", "/rest/v1/profils?identifiant=eq.jeanne.dupont", {"role": "benevole"}, jeanne, retour=True)
verdict("ne peut pas se promouvoir bénévole", s in (401, 403), f"HTTP {s}")
s, c = appel("POST", "/rest/v1/ateliers", {"titre": "Piratage", "categorie": "groupe",
                                           "debut": "2027-03-01T13:00:00Z", "duree_minutes": 60}, jeanne)
verdict("ne crée pas de séance", s in (401, 403), f"HTTP {s}")
s, c = appel("PATCH", f"/rest/v1/ateliers?id=eq.{A}", {"titre": "Pirate"}, jeanne, retour=True)
verdict("ne modifie pas une séance (0 ligne modifiée, sans erreur)", s == 200 and c == [], f"HTTP {s}")
s, c = appel("DELETE", f"/rest/v1/ateliers?id=eq.{A}", jeton=jeanne, retour=True)
verdict("ne supprime pas une séance (0 ligne supprimée, sans erreur)", s == 200 and c == [], f"HTTP {s}")
s, c = appel("POST", "/rest/v1/inscriptions",
             {"atelier_id": T, "participant_id": "00000000-0000-0000-0000-000000000000"}, jeanne)
verdict("n'écrit pas directement dans les inscriptions", s in (401, 403), f"HTTP {s}")
s, c = appel("POST", "/rest/v1/rpc/inscrits_de", {"p_atelier_id": T}, jeanne)
verdict("ne voit pas la liste des inscrits", "ACCES_REFUSE" in message(c), message(c))


# --- 4. Places limitées ------------------------------------------------------

print(f"\n=== 4. Inscriptions et séance complète (séance de test, {test['places']} places) ===")
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T}, jeanne)
verdict("Jeanne s'inscrit", s in (200, 204), message(c))
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T}, jeanne)
verdict("Jeanne ne peut pas s'inscrire deux fois", "DEJA_INSCRIT" in message(c), message(c))
vu = next(a for a in seances(jeanne) if a["id"] == T)
verdict("Jeanne se voit inscrite", vu["deja_inscrit"] is True and vu["inscrits"] == 1)
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T}, paul)
verdict("Paul s'inscrit (dernière place)", s in (200, 204), message(c))
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T}, lucie)
verdict("Lucie est refusée : séance complète", "ATELIER_COMPLET" in message(c), message(c))
# Jeanne peut avoir d'autres inscriptions (essais à la main) : on vérifie que
# toutes les lignes sont à son nom, et qu'elle ne voit pas celle de Paul ici.
s, c = appel("GET", "/rest/v1/inscriptions?select=atelier_id,participant_id", jeton=jeanne)
ok = (s == 200 and len({x["participant_id"] for x in c}) == 1
      and sum(x["atelier_id"] == T for x in c) == 1)
verdict("Jeanne ne voit que ses propres inscriptions", ok, f"{len(c)} ligne(s), toutes à son nom" if ok else f"HTTP {s}")
vu = next(a for a in seances() if a["id"] == T)
verdict("un visiteur voit le nombre d'inscrits, sans les noms", vu["inscrits"] == 2 and "nom" not in vu)


# --- 5. Désinscription --------------------------------------------------------

print("\n=== 5. Désinscription ===")
s, c = appel("POST", "/rest/v1/rpc/desinscrire", {"p_atelier_id": T}, jeanne)
verdict("Jeanne se désinscrit", s in (200, 204), message(c))
s, c = appel("POST", "/rest/v1/rpc/desinscrire", {"p_atelier_id": T}, jeanne)
verdict("Jeanne ne peut pas se désinscrire deux fois", "DESINSCRIPTION_IMPOSSIBLE" in message(c), message(c))
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": T}, lucie)
verdict("Lucie prend la place libérée", s in (200, 204), message(c))


# --- 6. Bénévole --------------------------------------------------------------

print("\n=== 6. Bénévole (Marie) ===")
s, c = appel("POST", "/rest/v1/rpc/inscrits_de", {"p_atelier_id": T}, marie)
verdict("voit la liste des inscrits avec les téléphones", s == 200 and len(c) == 2 and all(x["telephone"] for x in c),
        ", ".join(f"{x['prenom']} {x['nom']}" for x in c) if s == 200 else message(c))
s, c = appel("PATCH", f"/rest/v1/ateliers?id=eq.{T}", {"places": 1}, marie, retour=True)
verdict("ne peut pas baisser les places sous les inscrits", "PLACES_INSUFFISANTES" in message(c), message(c))
s, c = appel("PATCH", f"/rest/v1/ateliers?id=eq.{T}", {"places": 3}, marie, retour=True)
verdict("peut augmenter les places", s == 200 and len(c) == 1 and c[0]["places"] == 3, f"HTTP {s}")
appel("PATCH", f"/rest/v1/ateliers?id=eq.{T}", {"places": test["places"]}, marie)
s, c = appel("PATCH", "/rest/v1/profils?identifiant=eq.jeanne.dupont", {"role": "benevole"}, marie, retour=True)
verdict("ne peut pas changer le rôle de quelqu'un", s in (401, 403), f"HTTP {s}")

futur = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
s, c = appel("POST", "/rest/v1/ateliers", {"titre": "Atelier créé par le test", "categorie": "groupe",
                                           "niveau": "tous", "debut": futur, "duree_minutes": 90,
                                           "places": 6}, marie, retour=True)
N = c[0]["id"] if s == 201 else None
verdict("crée une séance", N is not None, f"HTTP {s} {message(c) if N is None else ''}")
s, c = appel("PATCH", f"/rest/v1/ateliers?id=eq.{N}", {"titre": "Atelier modifié par le test"}, marie, retour=True)
verdict("modifie une séance", s == 200 and len(c) == 1 and c[0]["titre"].startswith("Atelier modifié"), f"HTTP {s}")
passe = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
s, c = appel("POST", "/rest/v1/ateliers", {"titre": "Séance déjà commencée", "categorie": "groupe",
                                           "debut": passe, "duree_minutes": 60, "places": 6}, marie, retour=True)
P = c[0]["id"] if s == 201 else None
s, c = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": P}, jeanne)
verdict("inscription refusée à une séance commencée", "ATELIER_COMMENCE" in message(c), message(c))
s, c = appel("POST", "/rest/v1/ateliers", {"titre": "Durée invalide", "categorie": "groupe", "debut": futur,
                                           "duree_minutes": 45, "places": 6}, marie)
verdict("durée de 45 min refusée (pas un multiple de 30)", s >= 400, f"HTTP {s}")
supprimees = 0
for x in (N, P):
    s, c = appel("DELETE", f"/rest/v1/ateliers?id=eq.{x}", jeton=marie, retour=True)
    supprimees += len(c) if isinstance(c, list) else 0
verdict("supprime une séance", supprimees == 2, f"{supprimees} séance(s) supprimée(s)")


# --- Remise en état -----------------------------------------------------------

# Supprimer la séance de test efface aussi ses inscriptions (cascade).
s, c = appel("DELETE", f"/rest/v1/ateliers?id=eq.{T}", jeton=marie, retour=True)
if not (isinstance(c, list) and len(c) == 1):
    print(f"\nAttention : la séance de test (id {T}) n'a pas été supprimée, à effacer à la main.")

print(f"\nBILAN : {sum(resultats)} tests réussis sur {len(resultats)}")
sys.exit(0 if all(resultats) else 1)
