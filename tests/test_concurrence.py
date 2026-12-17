"""Test de concurrence : des clics simultanés sur les dernières places.

Situation réelle visée : plusieurs personnes cliquent « M'inscrire » à la même
seconde sur une séance presque pleine. Sans précaution, chaque demande compte
les inscrits avant que les autres aient écrit, et toutes réussissent : la
séance déborde. La fonction SQL inscrire() verrouille la séance (FOR UPDATE)
pour que les demandes passent l'une après l'autre.

Le script crée une séance à 2 places (compte de Marie), puis 4 participants
envoient chacun 3 demandes d'inscription, les 12 partant au même instant.
Attendu : exactement 2 inscriptions réussies, 2 personnes différentes, les
autres refusées (« complet » ou « déjà inscrit »). La séance est supprimée à la
fin. Le test est répété plusieurs fois, car un problème de concurrence peut
n'apparaître qu'une fois sur dix.

Lancement : python tests/test_concurrence.py   (mots de passe dans le .env,
comme test_base.py)
"""

import sys
import threading
import urllib.parse
from collections import Counter
from datetime import datetime, timedelta, timezone

from outils_test import appel, connexion, lire_env, message

# Comptes qui envoient les demandes, avec la variable du .env qui contient
# leur mot de passe.
PARTICIPANTS = {
    "jeanne.dupont": "CDC_PARTICIPANT_JEANNE_DUPONT",
    "paul.durand": "CDC_PARTICIPANT_PAUL_DURAND",
    "lucie.bernard": "CDC_PARTICIPANT_LUCIE_BERNARD",
    "tricheur": "CDC_PARTICIPANT_TRICHEUR",
}
DEMANDES_PAR_PERSONNE = 3   # chaque compte clique 3 fois en même temps
PLACES = 2                  # places de la séance créée pour le test
TOURS = 5                   # nombre de répétitions du test complet
TITRE = "Séance du test de concurrence"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def un_tour(numero, marie, jetons):
    """Fait un tour du test : crée une séance, envoie toutes les demandes
    d'inscription au même instant, compte les résultats, puis supprime la
    séance. Affiche une ligne OK ou ECHEC avec le détail.

    Entrées :
        numero (int) : numéro du tour, pour l'affichage.
        marie (str) : jeton de connexion de Marie (bénévole), qui crée et
            supprime la séance et lit la liste des inscrits.
        jetons (dict str → str) : identifiant de chaque participant et son
            jeton de connexion.
    Renvoie : bool, True si le tour est réussi : exactement PLACES
        inscriptions, de personnes différentes, autant d'inscrits en base,
        et seulement des refus « complet » ou « déjà inscrit ».
    Erreurs : arrête le script (sys.exit) si la séance ne peut pas être créée."""
    debut = (datetime.now(timezone.utc) + timedelta(days=30)).replace(microsecond=0).isoformat()
    statut, reponse = appel("POST", "/rest/v1/ateliers", {"titre": TITRE, "categorie": "groupe", "niveau": "tous",
                                               "debut": debut, "duree_minutes": 60, "places": PLACES},
                 marie, retour=True)
    if statut != 201:
        sys.exit(f"Impossible de créer la séance : {message(reponse)}")
    id_seance = reponse[0]["id"]

    demandes = [(nom, jeton) for nom, jeton in jetons.items() for _ in range(DEMANDES_PAR_PERSONNE)]
    depart = threading.Barrier(len(demandes))  # tout le monde attend, puis part ensemble
    reponses = []
    verrou = threading.Lock()

    def inscrire(nom, jeton):
        """Envoie UNE demande d'inscription ; tourne dans son propre fil.

        Entrées : nom (str), l'identifiant du participant ; jeton (str), son
            jeton de connexion.
        Renvoie : rien. Ajoute (nom, code HTTP, message d'erreur) à la liste
            reponses, protégée par verrou car tous les fils y écrivent."""
        depart.wait()
        statut, reponse = appel("POST", "/rest/v1/rpc/inscrire", {"p_atelier_id": id_seance}, jeton)
        with verrou:
            reponses.append((nom, statut, message(reponse)))

    fils = [threading.Thread(target=inscrire, args=demande) for demande in demandes]
    for fil in fils:
        fil.start()
    for fil in fils:
        fil.join()

    reussies = [nom for nom, statut, _ in reponses if statut in (200, 204)]
    refus = Counter(next((code for code in ("ATELIER_COMPLET", "DEJA_INSCRIT") if code in texte_erreur), texte_erreur or f"HTTP {statut}")
                    for _, statut, texte_erreur in reponses if statut not in (200, 204))
    statut, reponse = appel("POST", "/rest/v1/rpc/inscrits_de", {"p_atelier_id": id_seance}, marie)
    en_base = len(reponse) if statut == 200 else -1

    appel("DELETE", f"/rest/v1/ateliers?id=eq.{id_seance}", jeton=marie)

    reussi = (len(reussies) == PLACES and len(set(reussies)) == PLACES and en_base == PLACES
          and set(refus) <= {"ATELIER_COMPLET", "DEJA_INSCRIT"})
    detail = (f"{len(reponses)} demandes, {len(reussies)} réussies ({', '.join(sorted(reussies))}), "
              f"{en_base} inscrits en base, refus : {dict(refus)}")
    print(("  OK    " if reussi else "  ECHEC ") + f"tour {numero} : {detail}")
    return reussi


def main():
    """Connecte les comptes, efface les restes d'un lancement précédent,
    lance les TOURS tours et affiche le bilan.

    Entrée : aucun paramètre (mots de passe lus dans le .env).
    Renvoie : rien. Termine le script par sys.exit(0) si tous les tours
        réussissent, sys.exit(1) sinon.
    Erreurs : arrête le script (sys.exit) si une variable manque dans le
        .env ou si une connexion est refusée."""
    variables_env = lire_env()
    manquants = [nom_variable for nom_variable in [*PARTICIPANTS.values(), "CDC_BENEVOLE_MARIE_MARTIN"] if nom_variable not in variables_env]
    if manquants:
        sys.exit("Variables absentes du .env : " + ", ".join(manquants))

    marie = connexion("marie.martin", variables_env["CDC_BENEVOLE_MARIE_MARTIN"])
    jetons = {nom: connexion(nom, variables_env[nom_variable]) for nom, nom_variable in PARTICIPANTS.items()}
    # Restes d'une exécution interrompue
    appel("DELETE", "/rest/v1/ateliers?titre=eq." + urllib.parse.quote(TITRE), jeton=marie)

    total = len(jetons) * DEMANDES_PAR_PERSONNE
    print(f"=== {total} demandes simultanées sur une séance à {PLACES} places, {TOURS} tours ===")
    resultats = [un_tour(numero_tour, marie, jetons) for numero_tour in range(1, TOURS + 1)]
    print(f"\nBILAN : {sum(resultats)} tours réussis sur {TOURS}")
    sys.exit(0 if all(resultats) else 1)


if __name__ == "__main__":
    main()
