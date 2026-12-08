"""Tests de non-régression du site du Café des Clics, dans un vrai navigateur.

Le script pilote Chrome avec Selenium et refait les parcours de la recette,
comme le ferait une personne : clics, formulaires, fenêtres de confirmation,
affichage sur téléphone. Il complète test_base.py, qui teste la base de
données directement par l'API.

Lancement :
    pip install selenium                        (une seule fois)
    python tests/test_site.py                   site en ligne, navigateur caché
    python tests/test_site.py --voir            idem, en regardant le navigateur
    python tests/test_site.py http://localhost:8000    version locale

Les mots de passe des comptes fictifs sont lus dans un fichier .env, cherché
dans le dossier courant puis dans les dossiers parents (mêmes variables que
test_base.py). Ils ne sont jamais écrits dans ce dépôt.

Le script crée sa propre séance (« Séance du test navigateur », compte de
Marie), y inscrit Jeanne, puis la supprime. Même s'il s'arrête en cours de
route, la séance est effacée à la fin (par l'API), ainsi que les restes
d'une exécution précédente.
"""

import json
import os
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, timedelta

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

# --- Réglages -------------------------------------------------------------------

SITE = "https://cafe-des-clics.netlify.app"
URL_BASE = "https://yokrflggreymbvpxhjxf.supabase.co"
CLE_PUBLIQUE = "sb_publishable_vCd7qYdnsFFBO3ppacVPbA_Vm558JSw"
PREFIXE_MAIL = "arnaud2cafedesclics+"

TITRE = "Séance du test navigateur"
TITRE_MODIFIE = "Séance du test navigateur (modifiée)"
ATTENTE = 20  # secondes maximum pour qu'une page réagisse

COMPTES = {
    "marie.martin": "CDC_BENEVOLE_MARIE_MARTIN",
    "jeanne.dupont": "CDC_PARTICIPANT_JEANNE_DUPONT",
}

PAGES = ["", "ateliers.html", "connexion.html", "creer-compte.html",
         "mon-espace.html", "espace-benevole.html", "seance.html", "style.css", "js/config.js"]
PRIVES = ["supabase/001_schema.sql", "tests/test_base.py", "README.md", "netlify.toml"]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

resultats = []


# --- Outils généraux --------------------------------------------------------------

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


def verdict(nom, ok, detail=""):
    resultats.append(ok)
    print(("  OK    " if ok else "  ECHEC ") + nom + (f"  ({detail})" if detail else ""))


def statut_http(url):
    try:
        with urllib.request.urlopen(url) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code


def nettoyer_par_api(mot_de_passe_marie):
    """Supprime les séances du test (et leurs inscriptions) via l'API."""
    entetes = {"apikey": CLE_PUBLIQUE, "Content-Type": "application/json"}
    corps = json.dumps({"email": PREFIXE_MAIL + "marie.martin@gmail.com",
                        "password": mot_de_passe_marie}).encode()
    req = urllib.request.Request(URL_BASE + "/auth/v1/token?grant_type=password",
                                 data=corps, headers=entetes, method="POST")
    with urllib.request.urlopen(req) as r:
        jeton = json.loads(r.read())["access_token"]
    entetes["Authorization"] = "Bearer " + jeton
    for titre in (TITRE, TITRE_MODIFIE):
        req = urllib.request.Request(
            URL_BASE + "/rest/v1/ateliers?titre=eq." + urllib.parse.quote(titre),
            headers=entetes, method="DELETE")
        urllib.request.urlopen(req).close()


# --- Outils du navigateur ---------------------------------------------------------

class Etape(Exception):
    """Une étape n'a pas donné le résultat attendu : on arrête le parcours."""


def ouvrir_navigateur(visible):
    options = webdriver.ChromeOptions()
    if not visible:
        options.add_argument("--headless=new")
    options.add_argument("--window-size=1280,900")
    options.add_argument("--lang=fr-FR")
    options.set_capability("goog:loggingPrefs", {"browser": "ALL"})  # lire la console
    # Selenium Manager télécharge tout seul le pilote adapté à la version de
    # Chrome. Un vieux chromedriver trouvé dans le PATH passerait avant lui et
    # refuserait un Chrome plus récent : on l'écarte, pour ce script seulement.
    os.environ["PATH"] = os.pathsep.join(
        d for d in os.environ.get("PATH", "").split(os.pathsep)
        if not (d and (os.path.isfile(os.path.join(d, "chromedriver.exe"))
                       or os.path.isfile(os.path.join(d, "chromedriver")))))
    return webdriver.Chrome(options=options)


blocages_csp = []


def relever_console(navigateur):
    """Garde les messages de la console où la politique de sécurité (CSP,
    netlify.toml) a bloqué quelque chose : signe d'une règle trop stricte.

    Exception voulue : en ligne, Netlify ajoute son badge « Powered by Netlify »
    dans un cadre « about:srcdoc » rempli de code écrit dans la page, que notre
    CSP bloque (choix d'Arnaud : la sécurité avant le badge). Notre code ne
    crée jamais ce genre de cadre, on ignore donc ces messages-là."""
    for entree in navigateur.get_log("browser"):
        message = entree["message"]
        if "Content Security Policy" in message and not message.startswith("about:srcdoc"):
            blocages_csp.append(message)


def page(navigateur, chemin):
    relever_console(navigateur)
    navigateur.get(f"{SITE}/{chemin}")


def attendre(navigateur, condition, quoi):
    try:
        return WebDriverWait(navigateur, ATTENTE).until(lambda n: condition(n))
    except TimeoutException:
        raise Etape(f"délai dépassé en attendant : {quoi}")


def texte_page(navigateur):
    return navigateur.find_element(By.TAG_NAME, "body").text


def attendre_texte(navigateur, texte):
    attendre(navigateur, lambda n: texte in texte_page(n), f"le texte « {texte} »")


def nom_page(url):
    """Nom de la page, comme nomPage() du site. En ligne, Netlify retire le
    « .html » des adresses (/seance au lieu de /seance.html) : on le remet."""
    chemin = urllib.parse.urlsplit(url).path
    nom = chemin.rsplit("/", 1)[-1] or "index.html"
    return nom if "." in nom else nom + ".html"


def sur_la_page(url, attendu):
    """attendu : « seance.html », « seance.html?id=12 », « espace-benevole.html#seance-12 »…"""
    page_attendue = attendu.split("?")[0].split("#")[0]
    suite = attendu[len(page_attendue):]
    return nom_page(url) == page_attendue and suite in url


def attendre_url(navigateur, attendu):
    attendre(navigateur, lambda n: sur_la_page(n.current_url, attendu), f"la page « {attendu} »")


def attendre_liste(navigateur):
    """Attend que la liste des séances soit chargée depuis la base."""
    attendre(navigateur,
             lambda n: n.find_element(By.ID, "liste-seances").get_attribute("aria-busy") == "false",
             "le chargement des séances")


def carte(navigateur, id_seance):
    """La carte de la séance (cherchée à nouveau : la page la redessine souvent)."""
    return attendre(navigateur, lambda n: n.find_element(By.ID, f"seance-{id_seance}"),
                    f"la carte de la séance {id_seance}")


def carte_absente(navigateur, id_seance):
    attendre_liste(navigateur)
    attendre(navigateur, lambda n: not n.find_elements(By.ID, f"seance-{id_seance}"),
             f"la disparition de la séance {id_seance}")


def cliquer_js(navigateur, element):
    """Clic par JavaScript : pour les boutons radio cachés derrière leur étiquette."""
    navigateur.execute_script("arguments[0].click();", element)


def confirmer_dialogue(navigateur, texte_attendu, bouton_oui):
    dialogue = attendre(navigateur, lambda n: n.find_element(By.CSS_SELECTOR, "dialog[open]"),
                        "la fenêtre de confirmation")
    contenu = dialogue.text
    if texte_attendu not in contenu:
        raise Etape(f"la confirmation ne dit pas « {texte_attendu} » : {contenu!r}")
    dialogue.find_element(By.XPATH, f".//button[normalize-space()='{bouton_oui}']").click()


def se_connecter(navigateur, identifiant, mot_de_passe):
    """Remplit le formulaire de connexion (on doit déjà être sur connexion.html)."""
    attendre_url(navigateur, "connexion.html")
    navigateur.find_element(By.ID, "identifiant").send_keys(identifiant)
    navigateur.find_element(By.ID, "mot-de-passe").send_keys(mot_de_passe)
    navigateur.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre(navigateur, lambda n: nom_page(n.current_url) != "connexion.html", "la sortie de la page de connexion")


def se_deconnecter(navigateur, accord):
    navigateur.find_element(By.ID, "bouton-deconnexion").click()
    attendre_url(navigateur, "index.html")
    attendre_texte(navigateur, f"Vous êtes bien {accord}.")


# --- Les parcours -------------------------------------------------------------------

def visiteur(nav, mdp):
    print("=== 1. Visiteur (sans compte) ===")
    page(nav, "ateliers.html")
    attendre_liste(nav)
    cartes = nav.find_elements(By.CSS_SELECTOR, "#liste-seances article.seance")
    verdict("la page Ateliers affiche des séances par jour", len(cartes) > 0
            and len(nav.find_elements(By.CSS_SELECTOR, ".jour-seances h2")) > 0, f"{len(cartes)} séances")
    verdict("chaque séance indique ses places", all(c.find_elements(By.CLASS_NAME, "seance-places") for c in cartes))
    verdict("l'en-tête propose « Se connecter »", nav.find_element(By.ID, "bouton-connexion").is_displayed())

    page(nav, "mon-espace.html")
    attendre_url(nav, "index.html")
    attendre_texte(nav, "Connectez-vous pour accéder à cette page.")
    verdict("« Mon espace » sans connexion renvoie à l'accueil avec un message", True)

    page(nav, "connexion.html")
    nav.find_element(By.ID, "identifiant").send_keys("jeanne.dupont")
    nav.find_element(By.ID, "mot-de-passe").send_keys("pas-le-bon-mot-de-passe")
    nav.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre_texte(nav, "Identifiant ou mot de passe incorrect.")
    verdict("un mauvais mot de passe est refusé avec un message clair", nom_page(nav.current_url) == "connexion.html")


def benevole_cree_et_modifie(nav, mdp):
    print("\n=== 2. Bénévole (Marie) : créer et modifier une séance ===")
    page(nav, "connexion.html")
    se_connecter(nav, "marie.martin", mdp["marie.martin"])
    attendre_url(nav, "espace-benevole.html")
    attendre_texte(nav, "Bonjour Marie")
    verdict("Marie arrive dans l'espace bénévole", True)

    nav.find_element(By.XPATH, "//a[contains(., 'Créer une séance')]").click()
    attendre_url(nav, "seance.html")
    attendre(nav, lambda n: n.find_element(By.ID, "formulaire").is_displayed(), "le formulaire de séance")
    heures = [o.text for o in Select(nav.find_element(By.ID, "heure-h")).options if o.get_attribute("value")]
    verdict("les heures sont au format 24 h (08 à 20)", heures[0] == "08" and heures[-1] == "20", f"{heures[0]} … {heures[-1]}")

    jour = (date.today() + timedelta(days=30)).isoformat()
    nav.find_element(By.ID, "titre").send_keys(TITRE)
    cliquer_js(nav, nav.find_element(By.CSS_SELECTOR, "input[name=categorie][value=smartphone]"))
    # Le champ date natif dépend de la langue du navigateur : on donne sa valeur directement
    nav.execute_script("arguments[0].value = arguments[1];", nav.find_element(By.ID, "date"), jour)
    Select(nav.find_element(By.ID, "heure-h")).select_by_value("14")
    Select(nav.find_element(By.ID, "heure-m")).select_by_value("30")
    Select(nav.find_element(By.ID, "duree")).select_by_value("60")
    places = nav.find_element(By.ID, "places")
    places.clear()
    places.send_keys("2")
    nav.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()

    attendre_url(nav, "espace-benevole.html#seance-")
    id_seance = int(nav.current_url.rsplit("#seance-", 1)[1])
    attendre_texte(nav, "La séance est créée.")
    texte = carte(nav, id_seance).text
    verdict("la séance est créée et affichée", TITRE in texte, f"séance {id_seance}")
    verdict("l'heure saisie est l'heure affichée (pas de décalage)", "De 14 h 30 à 15 h 30" in texte)
    verdict("le nombre d'inscrits est affiché", "0 inscrit sur 2 places" in texte)

    carte(nav, id_seance).find_element(By.XPATH, ".//a[normalize-space()='Modifier']").click()
    attendre_url(nav, f"seance.html?id={id_seance}")
    attendre(nav, lambda n: n.find_element(By.ID, "formulaire").is_displayed(), "le formulaire rempli")
    h = Select(nav.find_element(By.ID, "heure-h")).first_selected_option.text
    m = Select(nav.find_element(By.ID, "heure-m")).first_selected_option.text
    d = nav.find_element(By.ID, "date").get_attribute("value")
    verdict("le formulaire de modification reprend la date et l'heure", (d, h, m) == (jour, "14", "30"), f"{d} {h}:{m}")

    titre = nav.find_element(By.ID, "titre")
    titre.clear()
    titre.send_keys(TITRE_MODIFIE)
    places = nav.find_element(By.ID, "places")
    places.clear()
    places.send_keys("1")
    nav.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre_url(nav, f"espace-benevole.html#seance-{id_seance}")
    attendre_texte(nav, "La séance est modifiée.")
    texte = carte(nav, id_seance).text
    verdict("la modification est enregistrée (titre, 1 place)", TITRE_MODIFIE in texte and "sur 1 place" in texte)

    se_deconnecter(nav, "déconnectée")
    verdict("Marie se déconnecte", True)
    return id_seance


def participante(nav, mdp, id_seance):
    print("\n=== 3. Participante (Jeanne) : inscription et désinscription ===")
    page(nav, "ateliers.html")
    lien = carte(nav, id_seance).find_element(By.CSS_SELECTOR, "a.bouton-principal")
    verdict("un visiteur voit « M’inscrire », qui mène à la connexion",
            f"atelier={id_seance}" in lien.get_attribute("href"))
    lien.click()
    se_connecter(nav, "jeanne.dupont", mdp["jeanne.dupont"])
    attendre_url(nav, f"ateliers.html#seance-{id_seance}")
    verdict("après la connexion, Jeanne revient sur la séance choisie", True)

    carte(nav, id_seance).find_element(By.CSS_SELECTOR, "button.bouton-principal").click()
    attendre_texte(nav, "C’est noté, vous êtes inscrite !")
    verdict("Jeanne s'inscrit", "Vous êtes inscrite" in carte(nav, id_seance).text)

    page(nav, "mon-espace.html")
    attendre_liste(nav)
    carte(nav, id_seance).find_element(By.XPATH, ".//button[normalize-space()='Me désinscrire']").click()
    confirmer_dialogue(nav, "Votre place sera libérée", "Oui, me désinscrire")
    attendre_texte(nav, "C’est fait, vous êtes désinscrite.")
    carte_absente(nav, id_seance)
    verdict("la séance était dans « Mon espace » ; Jeanne s'en désinscrit", True)

    page(nav, "ateliers.html")
    carte(nav, id_seance).find_element(By.CSS_SELECTOR, "button.bouton-principal").click()
    attendre_texte(nav, "C’est noté, vous êtes inscrite !")
    verdict("Jeanne se réinscrit (la place était bien libérée)", True)

    page(nav, "espace-benevole.html")
    attendre_url(nav, "mon-espace.html")
    attendre_texte(nav, "Cette page est réservée aux bénévoles.")
    verdict("l'espace bénévole lui est refusé (retour à « Mon espace »)", True)

    se_deconnecter(nav, "déconnectée")
    page(nav, "ateliers.html")
    texte = carte(nav, id_seance).text
    verdict("un visiteur voit la séance « Complet »", "Complet" in texte, texte.splitlines()[-1])


def benevole_inscrits_et_suppression(nav, mdp, id_seance):
    print("\n=== 4. Bénévole (Marie) : liste des inscrits et suppression ===")
    page(nav, "connexion.html")
    se_connecter(nav, "marie.martin", mdp["marie.martin"])
    attendre_url(nav, "espace-benevole.html")
    attendre_liste(nav)
    verdict("la séance affiche « 1 inscrit sur 1 place : complet »",
            "1 inscrit sur 1 place : complet" in carte(nav, id_seance).text)

    carte(nav, id_seance).find_element(By.TAG_NAME, "summary").click()
    attendre(nav, lambda n: "Mme Jeanne Dupont" in carte(n, id_seance).text, "la liste des inscrits")
    tel = carte(nav, id_seance).find_elements(By.CSS_SELECTOR, ".liste-inscrits a[href^='tel:']")
    verdict("la liste des inscrits montre Jeanne et son téléphone cliquable", len(tel) == 1)

    carte(nav, id_seance).find_element(By.XPATH, ".//button[normalize-space()='Supprimer']").click()
    confirmer_dialogue(nav, "1 personne est inscrite", "Oui, supprimer la séance")
    attendre_texte(nav, "La séance est supprimée.")
    carte_absente(nav, id_seance)
    verdict("l'alerte annonce 1 inscrite ; la séance est supprimée", True)

    se_deconnecter(nav, "déconnectée")


def telephone(nav):
    print("\n=== 5. Affichage sur téléphone ===")
    nav.set_window_size(400, 850)
    page(nav, "index.html")
    bouton = attendre(nav, lambda n: n.find_element(By.CLASS_NAME, "bouton-menu"), "le bouton Menu")
    deroulant = nav.find_element(By.ID, "menu-deroulant")
    verdict("le bouton « Menu » est affiché et le menu est replié",
            bouton.is_displayed() and not deroulant.is_displayed())
    bouton.click()
    attendre(nav, lambda n: deroulant.is_displayed(), "l'ouverture du menu")
    verdict("le menu se déplie, avec « Se connecter » dedans",
            bouton.get_attribute("aria-expanded") == "true"
            and nav.find_element(By.ID, "bouton-connexion").is_displayed())
    nav.set_window_size(1280, 900)


# --- Programme principal ------------------------------------------------------------

def main():
    global SITE
    arguments = [a for a in sys.argv[1:] if not a.startswith("--")]
    if arguments:
        SITE = arguments[0].rstrip("/")
    visible = "--voir" in sys.argv

    env = lire_env()
    manquants = [v for v in COMPTES.values() if v not in env]
    if manquants:
        sys.exit("Variables absentes du .env : " + ", ".join(manquants))
    mdp = {ident: env[var] for ident, var in COMPTES.items()}

    print(f"Site testé : {SITE}\n")
    nettoyer_par_api(mdp["marie.martin"])  # restes d'une exécution interrompue

    print("=== 0. Pages en ligne ===")
    absentes = [p or "/" for p in PAGES if statut_http(f"{SITE}/{p}") != 200]
    verdict("les pages et fichiers du site répondent", not absentes, ", ".join(absentes))
    if SITE.startswith("https://"):
        publics = [p for p in PRIVES if statut_http(f"{SITE}/{p}") == 200]
        verdict("la base, les tests et la config ne sont pas en ligne", not publics, ", ".join(publics))
    print()

    nav = None
    try:
        nav = ouvrir_navigateur(visible)
        visiteur(nav, mdp)
        id_seance = benevole_cree_et_modifie(nav, mdp)
        participante(nav, mdp, id_seance)
        benevole_inscrits_et_suppression(nav, mdp, id_seance)
        telephone(nav)
        relever_console(nav)
        print("\n=== 6. Sécurité du navigateur ===")
        verdict("aucune ressource bloquée par la politique de sécurité (CSP)",
                not blocages_csp, blocages_csp[0][:150] if blocages_csp else "")
    except (Etape, WebDriverException) as e:
        detail = str(e).splitlines()[0] if str(e) else type(e).__name__
        verdict("parcours interrompu", False, detail)
        if nav:
            capture = os.path.join(tempfile.gettempdir(), "cafe-des-clics-echec.png")
            nav.save_screenshot(capture)
            print(f"        Page au moment de l'échec : {nav.current_url}")
            print(f"        Capture d'écran : {capture}")
    finally:
        if nav:
            nav.quit()
        nettoyer_par_api(mdp["marie.martin"])

    print(f"\nBILAN : {sum(resultats)} tests réussis sur {len(resultats)}")
    sys.exit(0 if all(resultats) else 1)


if __name__ == "__main__":
    main()
