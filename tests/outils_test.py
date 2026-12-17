"""Outils communs aux scripts de test : lecture du .env, appels à l'API Supabase.

Utilisé par test_base.py, test_concurrence.py et test_site.py. Rien à lancer
ici : ce fichier ne fait que fournir des fonctions aux autres.

Chaque fonction indique ses entrées (avec leur type), ce qu'elle renvoie et
ses erreurs, sur le même modèle que test_site.py.
"""

import json
import os
import sys
import urllib.error
import urllib.request

# Informations publiques du projet (les mêmes que dans le code du site).
ADRESSE_PROJET = "https://yokrflggreymbvpxhjxf.supabase.co"
CLE_PUBLIQUE = "sb_publishable_vCd7qYdnsFFBO3ppacVPbA_Vm558JSw"
PREFIXE_MAIL = "arnaud2cafedesclics+"


def lire_env():
    """Cherche un fichier .env en remontant les dossiers et renvoie ses variables.

    La recherche part du dossier courant, puis remonte de parent en parent
    jusqu'à la racine du disque. Seul le premier .env trouvé est lu. Les
    lignes vides, les commentaires (#) et les lignes sans « = » sont
    ignorés ; les guillemets autour des valeurs sont retirés.

    Entrée : aucun paramètre.
    Renvoie : dict (str → str), le nom de chaque variable et sa valeur.
    Erreurs : arrête le script (sys.exit) si aucun .env n'est trouvé."""
    dossier = os.path.abspath(os.getcwd())
    while True:
        chemin = os.path.join(dossier, ".env")
        if os.path.isfile(chemin):
            variables = {}
            with open(chemin, encoding="utf-8") as fichier:
                for ligne in fichier:
                    ligne = ligne.strip()
                    if ligne and not ligne.startswith("#") and "=" in ligne:
                        cle, valeur = ligne.split("=", 1)
                        variables[cle.strip()] = valeur.strip().strip('"').strip("'")
            return variables
        parent = os.path.dirname(dossier)
        if parent == dossier:
            sys.exit("Aucun fichier .env trouvé (dossier courant ou parents).")
        dossier = parent


def appel(methode, chemin, corps=None, jeton=None, retour=False):
    """Appelle l'API Supabase, comme le fait le site.

    Entrées :
        methode (str) : méthode HTTP, ex. "GET", "POST", "DELETE".
        chemin (str) : chemin après l'adresse du projet, ex.
            "/rest/v1/rpc/inscrire".
        corps (dict | list | None) : données envoyées en JSON ; None pour
            ne rien envoyer.
        jeton (str | None) : jeton de connexion (voir connexion()) ; None
            pour appeler en visiteur.
        retour (bool) : True pour demander à l'API de renvoyer les lignes
            créées ou modifiées (en-tête « Prefer: return=representation »).
    Renvoie : tuple (code, reponse). code (int) est le code HTTP (200, 204,
        401…) ; reponse est le JSON décodé (dict ou list), None si la
        réponse est vide, ou le texte brut (str) d'une erreur qui n'est pas
        du JSON.
    Erreurs : une erreur HTTP (4xx, 5xx) ne lève PAS d'exception, elle est
        renvoyée avec son code. Les problèmes de réseau, eux, lèvent une
        exception : urllib.error.URLError (serveur injoignable), ou
        TimeoutError / ConnectionError (coupure pendant la lecture). Une
        réponse réussie (2xx) qui ne serait pas du JSON lèverait ValueError
        (Supabase répond toujours en JSON)."""
    entetes = {"apikey": CLE_PUBLIQUE, "Content-Type": "application/json"}
    if jeton:
        entetes["Authorization"] = "Bearer " + jeton
    if retour:
        entetes["Prefer"] = "return=representation"
    donnees = json.dumps(corps).encode() if corps is not None else None
    requete = urllib.request.Request(ADRESSE_PROJET + chemin, data=donnees, headers=entetes, method=methode)
    try:
        with urllib.request.urlopen(requete) as reponse_http:
            texte = reponse_http.read().decode()
            return reponse_http.status, (json.loads(texte) if texte else None)
    except urllib.error.HTTPError as e:
        texte = e.read().decode()
        try:
            return e.code, json.loads(texte)
        except ValueError:
            return e.code, texte


def message(corps):
    """Extrait le message d'erreur d'une réponse de l'API, pour l'afficher.

    Entrée : corps (dict | list | str | None), la réponse renvoyée par appel().
    Renvoie : str. Pour un dict, le premier champ présent parmi « message »,
        « msg » et « error_code » ; pour un autre type, son texte coupé à 100
        caractères ; une chaîne vide si corps vaut None ou si le dict n'a
        aucun de ces champs."""
    if corps is None:
        return ""
    if isinstance(corps, dict):
        return corps.get("message") or corps.get("msg") or corps.get("error_code") or ""
    return str(corps)[:100]


def connexion(identifiant, mot_de_passe):
    """Se connecte comme le site : l'identifiant devient l'adresse mail
    technique du compte (voir identifiantVersMail() dans public/js/outils.js).

    Entrées :
        identifiant (str) : ex. "jeanne.dupont".
        mot_de_passe (str) : le mot de passe du compte, lu dans le .env.
    Renvoie : str, le jeton de connexion à passer à appel(jeton=...).
    Erreurs : arrête TOUT le script (sys.exit) si la connexion est refusée.
        Quand un refus est un résultat attendu, utiliser plutôt jeton_de()
        de test_site.py, qui renvoie le jeton (ou None) et le code HTTP
        au lieu d'arrêter."""
    statut, reponse = appel("POST", "/auth/v1/token?grant_type=password",
                 {"email": PREFIXE_MAIL + identifiant + "@gmail.com", "password": mot_de_passe})
    if statut != 200:
        sys.exit(f"Connexion impossible pour {identifiant} : {message(reponse)}")
    return reponse["access_token"]
