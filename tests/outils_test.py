"""Outils communs aux scripts de test : lecture du .env, appels à l'API Supabase."""

import json
import os
import sys
import urllib.error
import urllib.request

# Informations publiques du projet (les mêmes que dans le code du site).
URL = "https://yokrflggreymbvpxhjxf.supabase.co"
CLE_PUBLIQUE = "sb_publishable_vCd7qYdnsFFBO3ppacVPbA_Vm558JSw"
PREFIXE_MAIL = "arnaud2cafedesclics+"


def lire_env():
    """Cherche un .env en remontant les dossiers et renvoie ses variables."""
    dossier = os.path.abspath(os.getcwd())
    while True:
        chemin = os.path.join(dossier, ".env")
        if os.path.isfile(chemin):
            variables = {}
            with open(chemin, encoding="utf-8") as f:
                for ligne in f:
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
    """Appelle l'API Supabase ; renvoie (code HTTP, réponse décodée)."""
    entetes = {"apikey": CLE_PUBLIQUE, "Content-Type": "application/json"}
    if jeton:
        entetes["Authorization"] = "Bearer " + jeton
    if retour:
        entetes["Prefer"] = "return=representation"
    donnees = json.dumps(corps).encode() if corps is not None else None
    req = urllib.request.Request(URL + chemin, data=donnees, headers=entetes, method=methode)
    try:
        with urllib.request.urlopen(req) as r:
            texte = r.read().decode()
            return r.status, (json.loads(texte) if texte else None)
    except urllib.error.HTTPError as e:
        texte = e.read().decode()
        try:
            return e.code, json.loads(texte)
        except ValueError:
            return e.code, texte


def message(corps):
    """Le message d'erreur d'une réponse de l'API (ou une chaîne vide)."""
    if corps is None:
        return ""
    if isinstance(corps, dict):
        return corps.get("message") or corps.get("msg") or corps.get("error_code") or ""
    return str(corps)[:100]


def connexion(identifiant, mot_de_passe):
    """Se connecte comme le site (identifiant → adresse du café) ; renvoie le jeton."""
    s, c = appel("POST", "/auth/v1/token?grant_type=password",
                 {"email": PREFIXE_MAIL + identifiant + "@gmail.com", "password": mot_de_passe})
    if s != 200:
        sys.exit(f"Connexion impossible pour {identifiant} : {message(c)}")
    return c["access_token"]
