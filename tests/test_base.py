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

def verdict(nom, reussi, detail=""):
    """Enregistre le résultat d'un test et l'affiche sur une ligne.

    Entrées :
        nom (str) : ce que le test vérifie, en une phrase.
        reussi (bool) : True si le test a réussi.
        detail (str) : précision affichée entre parenthèses ; vide pour rien.
    Renvoie : rien. Ajoute reussi à la liste globale resultats (pour le bilan)."""
    resultats.append(reussi)
    print(("  OK    " if reussi else "  ECHEC ") + nom + (f"  ({detail})" if detail else ""))


def seances(jeton=None):
    """Lit les séances à venir, comme la page Ateliers du site.

    Entrée : jeton (str | None), jeton de connexion ; None pour lire en
        visiteur (deja_inscrit vaut alors toujours False).
    Renvoie : list de dict, une séance par élément (colonnes de la fonction
        SQL ateliers_a_venir()). En cas d'erreur de l'API, renvoie la
        réponse d'erreur à la place (dict ou str)."""
    return appel("POST", "/rest/v1/rpc/ateliers_a_venir", {}, jeton)[1]


# --- Préparation --------------------------------------------------------------

variables_env = lire_env()
manquants = [nom_variable for nom_variable in COMPTES.values() if nom_variable not in variables_env]
if manquants:
    sys.exit("Variables absentes du .env : " + ", ".join(manquants))
mots_de_passe = {identifiant: variables_env[nom_variable] for identifiant, nom_variable in COMPTES.items()}

jeanne, paul, lucie, marie, tricheur = (
    connexion(identifiant, mots_de_passe[identifiant]) for identifiant in ("jeanne.dupont", "paul.durand", "lucie.bernard", "marie.martin", "tricheur")
)

# Le test travaille sur SA PROPRE séance à 2 places, créée par Marie et
# supprimée à la fin : les essais faits à la main dans le navigateur (comptes
# inscrits sur les séances fictives) ne peuvent pas fausser les résultats.
TITRE_TEST = "Séance du test automatique"
for titre in (TITRE_TEST, "Atelier créé par le test", "Atelier modifié par le test", "Séance déjà commencée"):
    # Restes d'une exécution précédente interrompue
    appel("DELETE", "/rest/v1/ateliers?titre=eq." + urllib.parse.quote(titre), jeton=marie)

dans_un_mois = (datetime.now(timezone.utc) + timedelta(days=30)).replace(microsecond=0).isoformat()
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": TITRE_TEST, "categorie": "smartphone", "niveau": "tous",
                                           "debut": dans_un_mois, "duree_minutes": 60, "places": 2},
             marie, retour=True)
if statut != 201:
    sys.exit(f"Impossible de créer la séance de test (Marie est-elle bénévole ?) : {message(reponse)}")
seance_test = reponse[0]

liste_seances = seances()
autre_seance = next((seance for seance in liste_seances if seance["id"] != seance_test["id"]), None)
if not autre_seance:
    sys.exit("Aucune autre séance à venir : relancer supabase/002_donnees_test.sql "
             "(après avoir vidé la table ateliers).")
id_seance_test, id_autre_seance = seance_test["id"], autre_seance["id"]


# --- 1. Visiteur non connecté -----------------------------------------------

print("=== 1. Visiteur non connecté ===")
verdict("voit les séances à venir", isinstance(liste_seances, list) and len(liste_seances) > 0, f"{len(liste_seances)} séances")
statut, reponse = appel("GET", "/rest/v1/profils?select=*")
verdict("ne lit pas les profils", statut in (401, 403), f"HTTP {statut}")
statut, reponse = appel("GET", "/rest/v1/inscriptions?select=*")
verdict("ne lit pas les inscriptions", statut in (401, 403), f"HTTP {statut}")
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": "Piratage", "categorie": "groupe",
                                           "debut": "2027-03-01T13:00:00Z", "duree_minutes": 60})
verdict("ne crée pas de séance", statut in (401, 403), f"HTTP {statut}")
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test})
verdict("ne s'inscrit pas", statut >= 400, f"HTTP {statut}")


# --- 2. Création de compte --------------------------------------------------

print("\n=== 2. Tentatives de triche à la création de compte ===")
statut, reponse = appel("POST", "/auth/v1/signup", {"email": "pirate.cafe@gmail.com", "password": "MotDePasse2026",
                                         "data": {"civilite": "monsieur", "prenom": "Pi", "nom": "Rate",
                                                  "telephone": "0600000000"}})
verdict("compte hors format refusé", statut >= 400, message(reponse))
statut, reponse = appel("GET", "/rest/v1/profils?select=identifiant,role", jeton=tricheur)
verdict("compte créé en se déclarant bénévole resté participant",
        statut == 200 and reponse and reponse[0]["role"] == "participant", str(reponse))


# --- 3. Participante ----------------------------------------------------------

print("\n=== 3. Participante (Jeanne) : ce qu'elle ne doit pas pouvoir faire ===")
statut, reponse = appel("GET", "/rest/v1/profils?select=identifiant,role", jeton=jeanne)
verdict("ne voit que son propre profil", statut == 200 and len(reponse) == 1 and reponse[0]["identifiant"] == "jeanne.dupont")
statut, reponse = appel("PATCH", "/rest/v1/profils?identifiant=eq.jeanne.dupont", {"role": "benevole"}, jeanne, retour=True)
verdict("ne peut pas se promouvoir bénévole", statut in (401, 403), f"HTTP {statut}")
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": "Piratage", "categorie": "groupe",
                                           "debut": "2027-03-01T13:00:00Z", "duree_minutes": 60}, jeanne)
# Le code 42501 (droits manquants) est celui que seance.js et outils.js
# traduisent en « Votre compte n'a pas le droit… » : on vérifie qu'il arrive bien.
code_erreur = reponse.get("code") if isinstance(reponse, dict) else None
verdict("ne crée pas de séance (erreur 42501 : droits manquants)",
        statut in (401, 403) and code_erreur == "42501", f"HTTP {statut}, code {code_erreur}")
statut, reponse = appel("PATCH", f"/rest/v1/ateliers?id=eq.{id_autre_seance}", {"titre": "Pirate"}, jeanne, retour=True)
verdict("ne modifie pas une séance (0 ligne modifiée, sans erreur)", statut == 200 and reponse == [], f"HTTP {statut}")
statut, reponse = appel("DELETE", f"/rest/v1/ateliers?id=eq.{id_autre_seance}", jeton=jeanne, retour=True)
verdict("ne supprime pas une séance (0 ligne supprimée, sans erreur)", statut == 200 and reponse == [], f"HTTP {statut}")
statut, reponse = appel("POST", "/rest/v1/inscriptions",
             {"atelier_id": id_seance_test, "participant_id": "00000000-0000-0000-0000-000000000000"}, jeanne)
verdict("n'écrit pas directement dans les inscriptions", statut in (401, 403), f"HTTP {statut}")
statut, reponse = appel("POST", "/rest/v1/rpc/inscrits_de", {"p_atelier_id": id_seance_test}, jeanne)
verdict("ne voit pas la liste des inscrits", "ACCES_REFUSE" in message(reponse), message(reponse))


# --- 4. Places limitées ------------------------------------------------------

print(f"\n=== 4. Inscriptions et séance complète (séance de test, {seance_test['places']} places) ===")
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test}, jeanne)
verdict("Jeanne s'inscrit", statut in (200, 204), message(reponse))
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test}, jeanne)
verdict("Jeanne ne peut pas s'inscrire deux fois", "DEJA_INSCRIT" in message(reponse), message(reponse))
seance_vue = next(seance for seance in seances(jeanne) if seance["id"] == id_seance_test)
verdict("Jeanne se voit inscrite", seance_vue["deja_inscrit"] is True and seance_vue["inscrits"] == 1)
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test}, paul)
verdict("Paul s'inscrit (dernière place)", statut in (200, 204), message(reponse))
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test}, lucie)
verdict("Lucie est refusée : séance complète", "ATELIER_COMPLET" in message(reponse), message(reponse))
# Jeanne peut avoir d'autres inscriptions (essais à la main) : on vérifie que
# toutes les lignes sont à son nom, et qu'elle ne voit pas celle de Paul ici.
statut, reponse = appel("GET", "/rest/v1/inscriptions?select=atelier_id,participant_id", jeton=jeanne)
reussi = (statut == 200 and len({inscription["participant_id"] for inscription in reponse}) == 1
          and sum(inscription["atelier_id"] == id_seance_test for inscription in reponse) == 1)
verdict("Jeanne ne voit que ses propres inscriptions", reussi, f"{len(reponse)} ligne(s), toutes à son nom" if reussi else f"HTTP {statut}")
seance_vue = next(seance for seance in seances() if seance["id"] == id_seance_test)
verdict("un visiteur voit le nombre d'inscrits, sans les noms", seance_vue["inscrits"] == 2 and "nom" not in seance_vue)


# --- 5. Désinscription --------------------------------------------------------

print("\n=== 5. Désinscription ===")
statut, reponse = appel("POST", "/rest/v1/rpc/desinscrire", {"p_atelier_id": id_seance_test}, jeanne)
verdict("Jeanne se désinscrit", statut in (200, 204), message(reponse))
statut, reponse = appel("POST", "/rest/v1/rpc/desinscrire", {"p_atelier_id": id_seance_test}, jeanne)
verdict("Jeanne ne peut pas se désinscrire deux fois", "DESINSCRIPTION_IMPOSSIBLE" in message(reponse), message(reponse))
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_test}, lucie)
verdict("Lucie prend la place libérée", statut in (200, 204), message(reponse))


# --- 6. Bénévole --------------------------------------------------------------

print("\n=== 6. Bénévole (Marie) ===")
statut, reponse = appel("POST", "/rest/v1/rpc/inscrits_de", {"p_atelier_id": id_seance_test}, marie)
verdict("voit la liste des inscrits avec les téléphones", statut == 200 and len(reponse) == 2 and all(inscrit["telephone"] for inscrit in reponse),
        ", ".join(f"{inscrit['prenom']} {inscrit['nom']}" for inscrit in reponse) if statut == 200 else message(reponse))
statut, reponse = appel("PATCH", f"/rest/v1/ateliers?id=eq.{id_seance_test}", {"places": 1}, marie, retour=True)
verdict("ne peut pas baisser les places sous les inscrits", "PLACES_INSUFFISANTES" in message(reponse), message(reponse))
statut, reponse = appel("PATCH", f"/rest/v1/ateliers?id=eq.{id_seance_test}", {"places": 3}, marie, retour=True)
verdict("peut augmenter les places", statut == 200 and len(reponse) == 1 and reponse[0]["places"] == 3, f"HTTP {statut}")
appel("PATCH", f"/rest/v1/ateliers?id=eq.{id_seance_test}", {"places": seance_test["places"]}, marie)
statut, reponse = appel("PATCH", "/rest/v1/profils?identifiant=eq.jeanne.dupont", {"role": "benevole"}, marie, retour=True)
verdict("ne peut pas changer le rôle de quelqu'un", statut in (401, 403), f"HTTP {statut}")

debut_futur = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": "Atelier créé par le test", "categorie": "groupe",
                                           "niveau": "tous", "debut": debut_futur, "duree_minutes": 90,
                                           "places": 6}, marie, retour=True)
id_seance_creee = reponse[0]["id"] if statut == 201 else None
verdict("crée une séance", id_seance_creee is not None, f"HTTP {statut} {message(reponse) if id_seance_creee is None else ''}")
statut, reponse = appel("PATCH", f"/rest/v1/ateliers?id=eq.{id_seance_creee}", {"titre": "Atelier modifié par le test"}, marie, retour=True)
verdict("modifie une séance", statut == 200 and len(reponse) == 1 and reponse[0]["titre"].startswith("Atelier modifié"), f"HTTP {statut}")
debut_passe = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": "Séance déjà commencée", "categorie": "groupe",
                                           "debut": debut_passe, "duree_minutes": 60, "places": 6}, marie, retour=True)
id_seance_commencee = reponse[0]["id"] if statut == 201 else None
statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance_commencee}, jeanne)
verdict("inscription refusée à une séance commencée", "ATELIER_COMMENCE" in message(reponse), message(reponse))
statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": "Durée invalide", "categorie": "groupe", "debut": debut_futur,
                                           "duree_minutes": 45, "places": 6}, marie)
verdict("durée de 45 min refusée (pas un multiple de 30)", statut >= 400, f"HTTP {statut}")
supprimees = 0
for id_seance in (id_seance_creee, id_seance_commencee):
    statut, reponse = appel("DELETE", f"/rest/v1/ateliers?id=eq.{id_seance}", jeton=marie, retour=True)
    supprimees += len(reponse) if isinstance(reponse, list) else 0
verdict("supprime une séance", supprimees == 2, f"{supprimees} séance(s) supprimée(s)")


# --- Remise en état -----------------------------------------------------------

# Supprimer la séance de test efface aussi ses inscriptions (cascade).
statut, reponse = appel("DELETE", f"/rest/v1/ateliers?id=eq.{id_seance_test}", jeton=marie, retour=True)
if not (isinstance(reponse, list) and len(reponse) == 1):
    print(f"\nAttention : la séance de test (id {id_seance_test}) n'a pas été supprimée, à effacer à la main.")

print(f"\nBILAN : {sum(resultats)} tests réussis sur {len(resultats)}")
sys.exit(0 if all(resultats) else 1)
