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

Le parcours « Création de compte » crée aussi un vrai compte participant
(identifiant « test.auto.<date et heure> »), puis l'efface avec la fonction
SQL supprimer_mon_compte() (supabase/003_supprimer_compte.sql, à exécuter
une fois dans Supabase). Là encore, l'effacement est refait à la fin si le
script s'est arrêté en route.
"""

import os
import secrets
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta

from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait

from outils_test import PREFIXE_MAIL, appel, connexion, lire_env

# --- Réglages -------------------------------------------------------------------

SITE = "https://cafe-des-clics.netlify.app"

TITRE = "Séance du test navigateur"
TITRE_MODIFIE = "Séance du test navigateur (modifiée)"
ATTENTE = 20  # secondes maximum pour qu'une page réagisse

COMPTES = {
    "marie.martin": "CDC_BENEVOLE_MARIE_MARTIN",
    "jeanne.dupont": "CDC_PARTICIPANT_JEANNE_DUPONT",
}

# Compte créé par le parcours « Création de compte ». Il est rempli au moment
# de la création, pour que le nettoyage final sache quoi effacer si le script
# s'arrête avant d'avoir supprimé le compte lui-même.
compte_de_test = {}

PAGES = ["", "ateliers.html", "connexion.html", "creer-compte.html",
         "mon-espace.html", "espace-benevole.html", "seance.html", "style.css", "js/config.js"]
PRIVES = ["supabase/001_schema.sql", "tests/test_base.py", "README.md", "netlify.toml"]

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

resultats = []


# --- Outils généraux --------------------------------------------------------------

def verdict(nom, reussi, detail=""):
    """Enregistre le résultat d'un test et l'affiche sur une ligne.

    Entrées :
        nom (str) : ce que le test vérifie, en une phrase.
        reussi (bool) : True si le test a réussi.
        detail (str) : précision affichée entre parenthèses ; vide pour rien.
    Renvoie : rien. Ajoute reussi à la liste globale resultats (pour le bilan)."""
    resultats.append(reussi)
    print(("  OK    " if reussi else "  ECHEC ") + nom + (f"  ({detail})" if detail else ""))


def statut_http(url):
    """Demande une adresse et renvoie le code HTTP de la réponse.

    Entrée : url (str), l'adresse complète, ex. "https://…/ateliers.html".
    Renvoie : int, le code HTTP (200 si la page existe, 404 sinon…).
    Erreurs : une coupure de réseau lève urllib.error.URLError."""
    try:
        with urllib.request.urlopen(url) as reponse_http:
            return reponse_http.status
    except urllib.error.HTTPError as e:
        return e.code


def nettoyer_par_api(mot_de_passe_marie):
    """Supprime les séances du test (et leurs inscriptions) via l'API.

    Entrée : mot_de_passe_marie (str), mot de passe du compte bénévole de
        Marie, seul autorisé à supprimer des séances.
    Renvoie : rien. Les séances titrées TITRE ou TITRE_MODIFIE sont effacées
        (aucune erreur s'il n'y en a pas).
    Erreurs : arrête TOUT le script (sys.exit, via connexion()) si Marie ne
        peut pas se connecter."""
    marie = connexion("marie.martin", mot_de_passe_marie)
    for titre in (TITRE, TITRE_MODIFIE):
        appel("DELETE", "/rest/v1/ateliers?titre=eq." + urllib.parse.quote(titre), jeton=marie)


# Code renvoyé par Supabase quand l'identifiant ou le mot de passe est faux
# (réponse « invalid_credentials »). Pour le compte de test, dont on connaît le
# mot de passe, ce code veut dire : le compte n'existe pas (ou plus).
CONNEXION_REFUSEE = 400


def jeton_de(identifiant, mot_de_passe):
    """Se connecte par l'API avec un compte.

    Variante de connexion() (outils_test.py) qui, elle, arrête tout le script
    en cas de refus. Ici, un refus est parfois le résultat attendu : après la
    suppression du compte de test, la connexion DOIT échouer.

    Entrées : identifiant (str), par exemple « jeanne.dupont » ;
              mot_de_passe (str).
    Renvoie : un tuple (jeton, statut). jeton (str) est le jeton de connexion,
    ou None si la connexion n'a pas abouti ; statut (int) est le code HTTP de
    la réponse. Il permet de distinguer un vrai refus (CONNEXION_REFUSEE) d'un
    incident passager de Supabase (429 = trop de demandes, 5xx = panne)."""
    statut, corps = appel("POST", "/auth/v1/token?grant_type=password",
                          {"email": PREFIXE_MAIL + identifiant + "@gmail.com",
                           "password": mot_de_passe})
    return (corps["access_token"] if statut == 200 else None), statut


def supprimer_compte_de_test():
    """Efface le compte créé par le test, s'il existe encore.

    On se connecte avec ce compte, puis on appelle la fonction SQL
    supprimer_mon_compte() : un compte ne peut effacer que lui-même.

    Entrée : aucun paramètre. La fonction lit la variable globale
    compte_de_test (dict : « identifiant » et « mot_de_passe », en str).
    Renvoie : None si le compte n'existe pas (ou plus), c'est-à-dire si
    compte_de_test est vide ou si la connexion est refusée (CONNEXION_REFUSEE).
    Sinon, un code HTTP (int) : 204 = compte effacé ; tout autre code est un
    échec, y compris celui d'une connexion qui n'a pas abouti pour une autre
    raison (429, 5xx), car le compte est alors peut-être encore en base."""
    if not compte_de_test:
        return None
    jeton, statut_connexion = jeton_de(compte_de_test["identifiant"], compte_de_test["mot_de_passe"])
    if statut_connexion == CONNEXION_REFUSEE:
        return None
    if not jeton:
        return statut_connexion
    statut, _ = appel("POST", "/rest/v1/rpc/supprimer_mon_compte", {}, jeton=jeton)
    return statut


def nettoyer_compte_de_test():
    """Nettoyage final : efface le compte de test s'il est resté en base.

    En temps normal, le parcours « Création de compte » l'a déjà effacé et
    compte_de_test est vide : il n'y a rien à faire. Sinon (script arrêté en
    route), on tente l'effacement. S'il échoue, on ne se tait pas : le test
    est compté en échec et l'identifiant à effacer à la main est affiché.

    Entrée : aucun paramètre. La fonction lit la variable globale
    compte_de_test (dict : « identifiant » et « mot_de_passe », en str).
    Renvoie : rien.
    Effets de bord : vide compte_de_test après un effacement réussi (204)
    ou si le compte est introuvable (connexion refusée : rien à effacer) ;
    dans les autres cas, garde compte_de_test et ajoute un verdict en échec
    au bilan (liste resultats)."""
    if not compte_de_test:
        return
    identifiant = compte_de_test["identifiant"]
    statut = supprimer_compte_de_test()
    if statut == 204:
        print(f"        Compte de test effacé au nettoyage : {identifiant}")
        compte_de_test.clear()
    elif statut is None:
        # Supabase refuse la connexion (CONNEXION_REFUSEE) alors que le mot de
        # passe est le bon : le compte n'existe pas. Le cas
        # habituel est une création qui a échoué avant d'aboutir (compte_de_test
        # est rempli juste AVANT l'envoi du formulaire). Rien n'est resté en
        # base, ce n'est donc pas un échec du nettoyage.
        print(f"        Compte de test introuvable, rien à effacer : {identifiant} "
              "(la création a sans doute échoué)")
        compte_de_test.clear()
    else:
        verdict("nettoyage du compte de test", False,
                f"« {identifiant} » est peut-être resté en base (code {statut}) : "
                "l'effacer dans Supabase, Authentication > Users")


# --- Outils du navigateur ---------------------------------------------------------

class Etape(Exception):
    """Une étape n'a pas donné le résultat attendu : on arrête le parcours.

    Levée par les outils ci-dessous (attendre, confirmer_dialogue) et
    attrapée dans main(), qui compte un échec et prend une capture d'écran.
    Son texte (str) dit ce qui était attendu."""


def ouvrir_navigateur(visible):
    """Ouvre Chrome, piloté par Selenium.

    Entrée : visible (bool), True pour voir la fenêtre (option --voir),
        False pour un navigateur caché (headless).
    Renvoie : webdriver.Chrome, le navigateur piloté, en français, fenêtre
        de 1280 × 900, avec la lecture de la console activée.
    Effet de bord : retire du PATH de ce script les dossiers qui contiennent
        un vieux chromedriver (voir le commentaire ci-dessous).
    Erreurs : lève WebDriverException si Chrome ne peut pas démarrer."""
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
        dossier for dossier in os.environ.get("PATH", "").split(os.pathsep)
        if not (dossier and (os.path.isfile(os.path.join(dossier, "chromedriver.exe"))
                             or os.path.isfile(os.path.join(dossier, "chromedriver")))))
    return webdriver.Chrome(options=options)


# Messages de la console où la CSP a bloqué quelque chose (str), remplis par
# relever_console() et vérifiés à la fin des parcours.
blocages_csp = []


def relever_console(navigateur):
    """Garde les messages de la console où la politique de sécurité (CSP,
    netlify.toml) a bloqué quelque chose : signe d'une règle trop stricte.

    Exception voulue : en ligne, Netlify ajoute son badge « Powered by Netlify »
    dans un cadre « about:srcdoc » rempli de code écrit dans la page, que notre
    CSP bloque (choix d'Arnaud : la sécurité avant le badge). Notre code ne
    crée jamais ce genre de cadre, on ignore donc ces messages-là.

    Entrée : navigateur (webdriver.Chrome), le navigateur piloté.
    Renvoie : rien. Ajoute les messages trouvés à la liste globale
        blocages_csp. La console est vidée à chaque lecture : chaque message
        n'est donc relevé qu'une fois."""
    for entree in navigateur.get_log("browser"):
        message = entree["message"]
        if "Content Security Policy" in message and not message.startswith("about:srcdoc"):
            blocages_csp.append(message)


def page(navigateur, chemin):
    """Ouvre une page du site testé, après avoir relevé la console de la
    page précédente (sinon ses messages seraient perdus).

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        chemin (str) : page à ouvrir, ex. "ateliers.html" ; "" pour l'accueil.
    Renvoie : rien."""
    relever_console(navigateur)
    navigateur.get(f"{SITE}/{chemin}")


def attendre(navigateur, condition, quoi):
    """Attend, au plus ATTENTE secondes, qu'une condition soit remplie.

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        condition (fonction) : reçoit le navigateur et renvoie une valeur
            « vraie » quand c'est prêt (ex. l'élément cherché). Elle est
            réessayée tant qu'elle renvoie une valeur fausse OU qu'elle lève
            NoSuchElementException (élément pas encore dans la page) :
            c'est ce qui permet d'y écrire find_element sans précaution.
        quoi (str) : ce qu'on attend, pour le message d'erreur.
    Renvoie : la première valeur « vraie » renvoyée par condition (souvent
        un élément de la page).
    Erreurs : lève Etape si le délai est dépassé. Toute autre exception de
        condition (ex. StaleElementReferenceException, si la page a
        redessiné l'élément) ressort telle quelle, sans réessai."""
    try:
        return WebDriverWait(navigateur, ATTENTE).until(lambda n: condition(n))
    except TimeoutException:
        raise Etape(f"délai dépassé en attendant : {quoi}")


def texte_page(navigateur):
    """Renvoie le texte visible de toute la page affichée.

    Entrée : navigateur (webdriver.Chrome), le navigateur piloté.
    Renvoie : str, le texte de la balise body (sans le code HTML)."""
    return navigateur.find_element(By.TAG_NAME, "body").text


def attendre_texte(navigateur, texte):
    """Attend qu'un texte apparaisse dans la page.

    Entrées : navigateur (webdriver.Chrome) ; texte (str), le texte attendu
        (il suffit qu'il soit contenu dans la page).
    Renvoie : rien.
    Erreurs : lève Etape si le texte n'apparaît pas à temps."""
    attendre(navigateur, lambda n: texte in texte_page(n), f"le texte « {texte} »")


def nom_page(url):
    """Nom de la page, comme nomPage() du site. En ligne, Netlify retire le
    « .html » des adresses (/seance au lieu de /seance.html) : on le remet.

    Entrée : url (str), adresse complète de la page.
    Renvoie : str, le nom de la page, ex. "seance.html" ("index.html" pour
        l'accueil)."""
    chemin = urllib.parse.urlsplit(url).path
    nom = chemin.rsplit("/", 1)[-1] or "index.html"
    return nom if "." in nom else nom + ".html"


def sur_la_page(url, attendu):
    """Dit si une adresse correspond à la page attendue, avec ou sans le
    « .html » que Netlify retire.

    Entrées :
        url (str) : adresse actuelle du navigateur.
        attendu (str) : page attendue, éventuellement suivie de « ?… » ou
            « #… », ex. « seance.html », « seance.html?id=12 »,
            « espace-benevole.html#seance-12 ». La suite doit figurer dans
            l'adresse (« #seance- » accepte n'importe quel numéro après).
    Renvoie : bool, True si c'est la bonne page."""
    page_attendue = attendu.split("?")[0].split("#")[0]
    suite = attendu[len(page_attendue):]
    return nom_page(url) == page_attendue and suite in url


def attendre_url(navigateur, attendu):
    """Attend que le navigateur arrive sur la page attendue.

    Entrées : navigateur (webdriver.Chrome) ; attendu (str), la page, sous la
        même forme que pour sur_la_page().
    Renvoie : rien.
    Erreurs : lève Etape si la page n'est pas atteinte à temps."""
    attendre(navigateur, lambda n: sur_la_page(n.current_url, attendu), f"la page « {attendu} »")


def attendre_liste(navigateur):
    """Attend que la liste des séances soit chargée depuis la base (la page
    met aria-busy="false" sur #liste-seances quand c'est fini).

    Entrée : navigateur (webdriver.Chrome), le navigateur piloté.
    Renvoie : rien.
    Erreurs : lève Etape si la liste n'est pas chargée à temps."""
    attendre(navigateur,
             lambda n: n.find_element(By.ID, "liste-seances").get_attribute("aria-busy") == "false",
             "le chargement des séances")


def carte(navigateur, id_seance):
    """Trouve la carte d'une séance (cherchée à nouveau à chaque appel : la
    page la redessine souvent, une ancienne référence ne marcherait plus).

    Entrées : navigateur (webdriver.Chrome) ; id_seance (int), le numéro de
        la séance.
    Renvoie : WebElement, la carte (balise article « seance-<id> »).
    Erreurs : lève Etape si la carte n'apparaît pas à temps."""
    return attendre(navigateur, lambda n: n.find_element(By.ID, f"seance-{id_seance}"),
                    f"la carte de la séance {id_seance}")


def carte_absente(navigateur, id_seance):
    """Attend que la liste soit chargée et que la carte d'une séance n'y
    soit plus (après une désinscription ou une suppression).

    Entrées : navigateur (webdriver.Chrome) ; id_seance (int), le numéro de
        la séance.
    Renvoie : rien.
    Erreurs : lève Etape si la carte est encore là après le délai."""
    attendre_liste(navigateur)
    attendre(navigateur, lambda n: not n.find_elements(By.ID, f"seance-{id_seance}"),
             f"la disparition de la séance {id_seance}")


def cliquer_js(navigateur, element):
    """Clic par JavaScript : pour les boutons radio cachés derrière leur
    étiquette, que Selenium refuse de cliquer directement.

    Entrées : navigateur (webdriver.Chrome) ; element (WebElement), l'élément
        à cliquer.
    Renvoie : rien."""
    navigateur.execute_script("arguments[0].click();", element)


def confirmer_dialogue(navigateur, texte_attendu, bouton_oui):
    """Vérifie le texte de la fenêtre de confirmation ouverte, puis clique
    sur son bouton d'accord.

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        texte_attendu (str) : texte que la fenêtre doit contenir.
        bouton_oui (str) : texte exact du bouton à cliquer, ex.
            "Oui, me désinscrire".
    Renvoie : rien.
    Erreurs : lève Etape si la fenêtre n'apparaît pas à temps ou si elle ne
        contient pas texte_attendu ; Selenium lève NoSuchElementException si
        le bouton n'existe pas."""
    dialogue = attendre(navigateur, lambda n: n.find_element(By.CSS_SELECTOR, "dialog[open]"),
                        "la fenêtre de confirmation")
    contenu = dialogue.text
    if texte_attendu not in contenu:
        raise Etape(f"la confirmation ne dit pas « {texte_attendu} » : {contenu!r}")
    dialogue.find_element(By.XPATH, f".//button[normalize-space()='{bouton_oui}']").click()


def se_connecter(navigateur, identifiant, mot_de_passe):
    """Remplit et envoie le formulaire de connexion, puis attend d'avoir
    quitté la page de connexion (on doit déjà être sur connexion.html).

    Entrées : navigateur (webdriver.Chrome) ; identifiant (str), ex.
        "marie.martin" ; mot_de_passe (str).
    Renvoie : rien.
    Erreurs : lève Etape si on n'est pas sur connexion.html, ou si la
        connexion n'aboutit pas à temps (mauvais mot de passe, par exemple)."""
    attendre_url(navigateur, "connexion.html")
    navigateur.find_element(By.ID, "identifiant").send_keys(identifiant)
    navigateur.find_element(By.ID, "mot-de-passe").send_keys(mot_de_passe)
    navigateur.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre(navigateur, lambda n: nom_page(n.current_url) != "connexion.html", "la sortie de la page de connexion")


def se_deconnecter(navigateur, accord):
    """Clique sur « Se déconnecter » et vérifie le retour à l'accueil avec
    le message de confirmation.

    Entrées : navigateur (webdriver.Chrome) ; accord (str), la fin du
        message attendu selon la civilité, ex. "déconnectée".
    Renvoie : rien.
    Erreurs : lève Etape si l'accueil ou le message n'apparaît pas à temps."""
    navigateur.find_element(By.ID, "bouton-deconnexion").click()
    attendre_url(navigateur, "index.html")
    attendre_texte(navigateur, f"Vous êtes bien {accord}.")


# --- Les parcours -------------------------------------------------------------------
# Valable pour tous les parcours : chaque contrôle ajoute son verdict au bilan
# (verdict()). Un parcours s'arrête sur Etape (délai dépassé) ou, quand il
# cherche directement un élément absent (find_element sans attendre), sur
# NoSuchElementException de Selenium. main() attrape les deux (c'est une
# WebDriverException).

def visiteur(navigateur, mots_de_passe):
    """Parcours 1 : ce que voit et ne peut pas faire une personne sans compte
    (liste des séances, « Mon espace » refusé, mauvais mot de passe).

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        mots_de_passe (dict str → str) : non utilisé par ce parcours (gardé
            pour que tous les parcours se lancent de la même façon).
    Renvoie : rien. Chaque contrôle ajoute son verdict au bilan.
    Erreurs : lève Etape si une page ne réagit pas à temps."""
    print("=== 1. Visiteur (sans compte) ===")
    page(navigateur, "ateliers.html")
    attendre_liste(navigateur)
    cartes = navigateur.find_elements(By.CSS_SELECTOR, "#liste-seances article.seance")
    verdict("la page Ateliers affiche des séances par jour", len(cartes) > 0
            and len(navigateur.find_elements(By.CSS_SELECTOR, ".jour-seances h2")) > 0, f"{len(cartes)} séances")
    verdict("chaque séance indique ses places", all(carte_affichee.find_elements(By.CLASS_NAME, "seance-places") for carte_affichee in cartes))
    verdict("l'en-tête propose « Se connecter »", navigateur.find_element(By.ID, "bouton-connexion").is_displayed())

    page(navigateur, "mon-espace.html")
    attendre_url(navigateur, "index.html")
    attendre_texte(navigateur, "Connectez-vous pour accéder à cette page.")
    verdict("« Mon espace » sans connexion renvoie à l'accueil avec un message", True)

    page(navigateur, "connexion.html")
    navigateur.find_element(By.ID, "identifiant").send_keys("jeanne.dupont")
    navigateur.find_element(By.ID, "mot-de-passe").send_keys("pas-le-bon-mot-de-passe")
    navigateur.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre_texte(navigateur, "Identifiant ou mot de passe incorrect.")
    verdict("un mauvais mot de passe est refusé avec un message clair", nom_page(navigateur.current_url) == "connexion.html")


def benevole_cree_et_modifie(navigateur, mots_de_passe):
    """Parcours 2 : Marie (bénévole) se connecte, crée la séance du test
    dans 30 jours (2 places), vérifie son affichage, la modifie (1 place),
    puis se déconnecte.

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        mots_de_passe (dict str → str) : identifiant → mot de passe ; seul
            « marie.martin » est utilisé.
    Renvoie : int, le numéro de la séance créée (utilisé par les parcours 3 et 4).
    Erreurs : lève Etape si une page ne réagit pas à temps."""
    print("\n=== 2. Bénévole (Marie) : créer et modifier une séance ===")
    page(navigateur, "connexion.html")
    se_connecter(navigateur, "marie.martin", mots_de_passe["marie.martin"])
    attendre_url(navigateur, "espace-benevole.html")
    attendre_texte(navigateur, "Bonjour Marie")
    verdict("Marie arrive dans l'espace bénévole", True)

    navigateur.find_element(By.XPATH, "//a[contains(., 'Créer une séance')]").click()
    attendre_url(navigateur, "seance.html")
    attendre(navigateur, lambda n: n.find_element(By.ID, "formulaire").is_displayed(), "le formulaire de séance")
    heures = [option.text for option in Select(navigateur.find_element(By.ID, "heure-h")).options if option.get_attribute("value")]
    verdict("les heures sont au format 24 h (08 à 20)", heures[0] == "08" and heures[-1] == "20", f"{heures[0]} … {heures[-1]}")

    jour = (date.today() + timedelta(days=30)).isoformat()
    navigateur.find_element(By.ID, "titre").send_keys(TITRE)
    cliquer_js(navigateur, navigateur.find_element(By.CSS_SELECTOR, "input[name=categorie][value=smartphone]"))
    # Le champ date natif dépend de la langue du navigateur : on donne sa valeur directement
    navigateur.execute_script("arguments[0].value = arguments[1];", navigateur.find_element(By.ID, "date"), jour)
    Select(navigateur.find_element(By.ID, "heure-h")).select_by_value("14")
    Select(navigateur.find_element(By.ID, "heure-m")).select_by_value("30")
    Select(navigateur.find_element(By.ID, "duree")).select_by_value("60")
    places = navigateur.find_element(By.ID, "places")
    places.clear()
    places.send_keys("2")
    navigateur.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()

    attendre_url(navigateur, "espace-benevole.html#seance-")
    id_seance = int(navigateur.current_url.rsplit("#seance-", 1)[1])
    attendre_texte(navigateur, "La séance est créée.")
    texte = carte(navigateur, id_seance).text
    verdict("la séance est créée et affichée", TITRE in texte, f"séance {id_seance}")
    verdict("l'heure saisie est l'heure affichée (pas de décalage)", "De 14 h 30 à 15 h 30" in texte)
    verdict("le nombre d'inscrits est affiché", "0 inscrit sur 2 places" in texte)

    carte(navigateur, id_seance).find_element(By.XPATH, ".//a[normalize-space()='Modifier']").click()
    attendre_url(navigateur, f"seance.html?id={id_seance}")
    attendre(navigateur, lambda n: n.find_element(By.ID, "formulaire").is_displayed(), "le formulaire rempli")
    heure_affichee = Select(navigateur.find_element(By.ID, "heure-h")).first_selected_option.text
    minute_affichee = Select(navigateur.find_element(By.ID, "heure-m")).first_selected_option.text
    date_affichee = navigateur.find_element(By.ID, "date").get_attribute("value")
    verdict("le formulaire de modification reprend la date et l'heure",
            (date_affichee, heure_affichee, minute_affichee) == (jour, "14", "30"),
            f"{date_affichee} {heure_affichee}:{minute_affichee}")

    titre = navigateur.find_element(By.ID, "titre")
    titre.clear()
    titre.send_keys(TITRE_MODIFIE)
    places = navigateur.find_element(By.ID, "places")
    places.clear()
    places.send_keys("1")
    navigateur.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]").click()
    attendre_url(navigateur, f"espace-benevole.html#seance-{id_seance}")
    attendre_texte(navigateur, "La séance est modifiée.")
    texte = carte(navigateur, id_seance).text
    verdict("la modification est enregistrée (titre, 1 place)", TITRE_MODIFIE in texte and "sur 1 place" in texte)

    se_deconnecter(navigateur, "déconnectée")
    verdict("Marie se déconnecte", True)
    return id_seance


def participante(navigateur, mots_de_passe, id_seance):
    """Parcours 3 : Jeanne s'inscrit à la séance du test (depuis un lien
    visiteur), s'en désinscrit, s'y réinscrit, se voit refuser l'espace
    bénévole, puis un visiteur voit la séance complète.

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        mots_de_passe (dict str → str) : identifiant → mot de passe ; seul
            « jeanne.dupont » est utilisé.
        id_seance (int) : la séance créée par le parcours 2.
    Renvoie : rien. Jeanne reste inscrite à la fin (le parcours 4 en a besoin).
    Erreurs : lève Etape si une page ne réagit pas à temps."""
    print("\n=== 3. Participante (Jeanne) : inscription et désinscription ===")
    page(navigateur, "ateliers.html")
    lien = carte(navigateur, id_seance).find_element(By.CSS_SELECTOR, "a.bouton-principal")
    verdict("un visiteur voit « M’inscrire », qui mène à la connexion",
            f"atelier={id_seance}" in lien.get_attribute("href"))
    lien.click()
    se_connecter(navigateur, "jeanne.dupont", mots_de_passe["jeanne.dupont"])
    attendre_url(navigateur, f"ateliers.html#seance-{id_seance}")
    verdict("après la connexion, Jeanne revient sur la séance choisie", True)

    carte(navigateur, id_seance).find_element(By.CSS_SELECTOR, "button.bouton-principal").click()
    attendre_texte(navigateur, "C’est noté, vous êtes inscrite !")
    verdict("Jeanne s'inscrit", "Vous êtes inscrite" in carte(navigateur, id_seance).text)

    page(navigateur, "mon-espace.html")
    attendre_liste(navigateur)
    carte(navigateur, id_seance).find_element(By.XPATH, ".//button[normalize-space()='Me désinscrire']").click()
    confirmer_dialogue(navigateur, "Votre place sera libérée", "Oui, me désinscrire")
    attendre_texte(navigateur, "C’est fait, vous êtes désinscrite.")
    carte_absente(navigateur, id_seance)
    verdict("la séance était dans « Mon espace » ; Jeanne s'en désinscrit", True)

    page(navigateur, "ateliers.html")
    carte(navigateur, id_seance).find_element(By.CSS_SELECTOR, "button.bouton-principal").click()
    attendre_texte(navigateur, "C’est noté, vous êtes inscrite !")
    verdict("Jeanne se réinscrit (la place était bien libérée)", True)

    page(navigateur, "espace-benevole.html")
    attendre_url(navigateur, "mon-espace.html")
    attendre_texte(navigateur, "Cette page est réservée aux bénévoles.")
    verdict("l'espace bénévole lui est refusé (retour à « Mon espace »)", True)

    se_deconnecter(navigateur, "déconnectée")
    page(navigateur, "ateliers.html")
    texte = carte(navigateur, id_seance).text
    verdict("un visiteur voit la séance « Complet »", "Complet" in texte, texte.splitlines()[-1])


def benevole_inscrits_et_suppression(navigateur, mots_de_passe, id_seance):
    """Parcours 4 : Marie voit la séance complète et la liste des inscrits
    (Jeanne, avec son téléphone), puis supprime la séance après une alerte
    qui annonce 1 inscrite.

    Entrées :
        navigateur (webdriver.Chrome) : le navigateur piloté.
        mots_de_passe (dict str → str) : identifiant → mot de passe ; seul
            « marie.martin » est utilisé.
        id_seance (int) : la séance créée par le parcours 2.
    Renvoie : rien. La séance n'existe plus à la fin.
    Erreurs : lève Etape si une page ne réagit pas à temps."""
    print("\n=== 4. Bénévole (Marie) : liste des inscrits et suppression ===")
    page(navigateur, "connexion.html")
    se_connecter(navigateur, "marie.martin", mots_de_passe["marie.martin"])
    attendre_url(navigateur, "espace-benevole.html")
    attendre_liste(navigateur)
    verdict("la séance affiche « 1 inscrit sur 1 place : complet »",
            "1 inscrit sur 1 place : complet" in carte(navigateur, id_seance).text)

    carte(navigateur, id_seance).find_element(By.TAG_NAME, "summary").click()
    attendre(navigateur, lambda n: "Mme Jeanne Dupont" in carte(n, id_seance).text, "la liste des inscrits")
    liens_telephone = carte(navigateur, id_seance).find_elements(By.CSS_SELECTOR, ".liste-inscrits a[href^='tel:']")
    verdict("la liste des inscrits montre Jeanne et son téléphone cliquable", len(liens_telephone) == 1)

    carte(navigateur, id_seance).find_element(By.XPATH, ".//button[normalize-space()='Supprimer']").click()
    confirmer_dialogue(navigateur, "1 personne est inscrite", "Oui, supprimer la séance")
    attendre_texte(navigateur, "La séance est supprimée.")
    carte_absente(navigateur, id_seance)
    verdict("l'alerte annonce 1 inscrite ; la séance est supprimée", True)

    se_deconnecter(navigateur, "déconnectée")


def telephone(navigateur):
    """Parcours 5 : affichage sur un écran de téléphone (400 × 850). Le menu
    doit être replié derrière un bouton « Menu », puis se déplier.

    Entrée : navigateur (webdriver.Chrome), le navigateur piloté.
    Renvoie : rien. La fenêtre reprend sa taille normale (1280 × 900) à la fin.
    Erreurs : lève Etape si une page ne réagit pas à temps."""
    print("\n=== 5. Affichage sur téléphone ===")
    navigateur.set_window_size(400, 850)
    page(navigateur, "index.html")
    bouton = attendre(navigateur, lambda n: n.find_element(By.CLASS_NAME, "bouton-menu"), "le bouton Menu")
    deroulant = navigateur.find_element(By.ID, "menu-deroulant")
    verdict("le bouton « Menu » est affiché et le menu est replié",
            bouton.is_displayed() and not deroulant.is_displayed())
    bouton.click()
    attendre(navigateur, lambda n: deroulant.is_displayed(), "l'ouverture du menu")
    verdict("le menu se déplie, avec « Se connecter » dedans",
            bouton.get_attribute("aria-expanded") == "true"
            and navigateur.find_element(By.ID, "bouton-connexion").is_displayed())
    navigateur.set_window_size(1280, 900)


def message_sous_le_champ(navigateur, id_champ):
    """Texte du message d'erreur affiché sous un champ (vide s'il est caché).

    Chaque champ du formulaire a sa zone d'erreur « <id>-erreur » (voir
    creer-compte.html), remplie par erreurChamp() dans outils.js.

    Entrées : navigateur (webdriver.Chrome) ; id_champ (str), l'id du
        champ, ex. "telephone".
    Renvoie : str, le texte du message, ou "" si la zone est cachée."""
    zone = navigateur.find_element(By.ID, f"{id_champ}-erreur")
    return zone.text if zone.is_displayed() else ""


def coller(navigateur, element, texte):
    """Simule un copier-coller : tout le texte arrive d'un coup dans le champ.

    send_keys() tape caractère par caractère. Pour le téléphone, ce n'est pas
    pareil : la page reformate le champ à chaque caractère, donc « +33 » tapé
    à la main ne passe pas par le même chemin que « +33 6 12… » collé depuis
    un répertoire. On insère donc tout le texte d'un coup avec
    execCommand('insertText'), qui passe par l'édition du navigateur comme un
    vrai collage : maxlength est respecté et l'événement « input » est émis.
    (Affecter .value en JavaScript contournerait maxlength et cacherait un
    numéro coupé par le navigateur.)

    Entrées : navigateur (webdriver.Chrome) ; element (WebElement), le champ ;
        texte (str), le texte « collé » (il remplace le contenu du champ).
    Renvoie : rien."""
    navigateur.execute_script(
        "arguments[0].focus(); arguments[0].select();"
        "document.execCommand('insertText', false, arguments[1]);",
        element, texte)


def remplir_formulaire_compte(navigateur, identifiant, mot_de_passe):
    """Remplit tout le formulaire « Créer mon compte » avec des valeurs valides,
    sauf l'identifiant et le mot de passe, choisis par l'appelant.
    Valeurs fixes : Madame, « Test Automatique », téléphone tapé 0600000000
    (la page le met en forme : 06 00 00 00 00).

    Entrées : navigateur (webdriver.Chrome), sur la page creer-compte.html ;
        identifiant (str) ; mot_de_passe (str).
    Renvoie : rien. Le formulaire n'est pas envoyé (c'est à l'appelant de
        cliquer sur le bouton)."""
    cliquer_js(navigateur, navigateur.find_element(By.CSS_SELECTOR, "input[name=civilite][value=madame]"))
    for id_champ, valeur in (("prenom", "Test"), ("nom", "Automatique"),
                             ("telephone", "0600000000"),
                             ("identifiant", identifiant), ("mot-de-passe", mot_de_passe)):
        champ = navigateur.find_element(By.ID, id_champ)
        champ.clear()
        champ.send_keys(valeur)


def creation_de_compte(navigateur):
    """Parcours 6 : teste la page « Créer mon compte » de bout en bout.

    Vérifie les messages d'erreur du formulaire, la mise en forme du
    téléphone, l'aperçu de l'identifiant, le refus d'un identifiant déjà pris,
    puis crée un vrai compte participant et l'efface avec la fonction SQL
    supprimer_mon_compte().

    Entrée : navigateur (webdriver.Chrome), le navigateur piloté par le script.
    Renvoie : rien. Chaque contrôle ajoute son verdict au bilan.
    Effets de bord : remplit la variable globale compte_de_test pendant la
    création, puis la vide une fois le compte effacé.
    Erreurs : lève Etape si une page ne réagit pas à temps (via attendre).
    Si la fonction SQL est absente de la base (réponse 404), le parcours
    s'arrête sans lever d'erreur, après un verdict en échec, pour ne pas
    créer un compte qu'il ne saurait pas effacer."""
    print("\n=== 6. Création de compte ===")

    # --- a) Formulaire envoyé vide : un message sous chaque champ ------------------
    # Ces contrôles sont faits par la page (creer-compte.js) AVANT tout appel à
    # la base : la personne sait tout de suite quoi corriger.
    page(navigateur, "creer-compte.html")
    bouton_creer = attendre(navigateur, lambda n: n.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]"),
                            "le formulaire de création de compte")
    bouton_creer.click()
    attendus = {
        "civilite": "Choisissez Madame ou Monsieur.",
        "prenom": "Entrez votre prénom.",
        "nom": "Entrez votre nom.",
        "telephone": "Il manque des chiffres",
        "identifiant": "au moins 3 caractères",
        "mot-de-passe": "au moins 8 caractères",
    }
    attendre(navigateur, lambda n: message_sous_le_champ(n, "civilite"), "les messages d'erreur")
    manquants = [id_champ for id_champ, texte in attendus.items()
                 if texte not in message_sous_le_champ(navigateur, id_champ)]
    verdict("formulaire vide : un message clair sous chacun des 6 champs", not manquants,
            "sans le bon message : " + ", ".join(manquants) if manquants else "")

    # --- b) Le téléphone est mis en forme pendant la saisie ------------------------
    # (« champ_telephone » et non « telephone » : ce nom est déjà celui du
    # parcours telephone(navigateur) plus haut dans ce fichier.)
    champ_telephone = navigateur.find_element(By.ID, "telephone")
    numeros_colles = ("+33 6 12 34 56 78", "+33 (0)6 12 34 56 78", "0033 6 12 34 56 78")
    mal_convertis = []
    for numero in numeros_colles:
        coller(navigateur, champ_telephone, numero)
        valeur = champ_telephone.get_attribute("value")
        if valeur != "06 12 34 56 78":
            mal_convertis.append(f"{numero} → {valeur}")
    verdict("« +33 6… », « +33 (0)6… » et « 0033 6… » collés deviennent « 06 12 34 56 78 »",
            not mal_convertis, " ; ".join(mal_convertis))

    # Les chiffres en trop (ici 12 tapés) sont ignorés : le champ ne garde
    # que les 10 premiers.
    champ_telephone.clear()
    champ_telephone.send_keys("061234567899")
    verdict("au-delà de 10 chiffres, la saisie est coupée",
            champ_telephone.get_attribute("value") == "06 12 34 56 78", champ_telephone.get_attribute("value"))

    # --- c) Aperçu de l'identifiant ------------------------------------------------
    # La personne peut taper son nom comme elle veut : la page lui montre
    # l'identifiant qui sera vraiment enregistré (minuscules, sans accent).
    identifiant = navigateur.find_element(By.ID, "identifiant")
    identifiant.send_keys("Hélène Dupont")
    # On attend que l'aperçu soit rempli, puis on compare son texte exact.
    apercu = attendre(navigateur, lambda n: n.find_element(By.ID, "identifiant-apercu").text,
                      "l'aperçu de l'identifiant")
    verdict("l'aperçu montre l'identifiant enregistré (« helene.dupont »)",
            apercu == "Votre identifiant sera : helene.dupont", apercu)

    # --- d) Mot de passe trop court, puis identifiant déjà pris --------------------
    remplir_formulaire_compte(navigateur, "jeanne.dupont", "court")
    bouton_creer.click()
    attendre(navigateur, lambda n: message_sous_le_champ(n, "mot-de-passe"), "le message sur le mot de passe")
    verdict("un mot de passe de moins de 8 caractères est refusé",
            "au moins 8 caractères" in message_sous_le_champ(navigateur, "mot-de-passe"))

    # Cette fois, le formulaire est valide : la demande part vers la base, qui
    # refuse car « jeanne.dupont » existe déjà. Aucun compte n'est créé.
    champ_mot_de_passe = navigateur.find_element(By.ID, "mot-de-passe")
    champ_mot_de_passe.clear()
    champ_mot_de_passe.send_keys("un-mot-de-passe-assez-long")
    bouton_creer.click()
    attendre(navigateur, lambda n: message_sous_le_champ(n, "identifiant"), "la réponse de la base")
    verdict("un identifiant déjà pris est refusé avec un message clair",
            "déjà pris" in message_sous_le_champ(navigateur, "identifiant")
            and nom_page(navigateur.current_url) == "creer-compte.html",
            message_sous_le_champ(navigateur, "identifiant")[:60])

    # --- e) Création réussie d'un vrai compte ---------------------------------------
    # Garde-fou : sans la fonction supprimer_mon_compte() dans la base, le
    # compte créé ne pourrait plus être effacé par le test. On vérifie donc
    # d'abord qu'elle existe (un 404 = fonction introuvable), sinon on s'arrête.
    statut_fonction, _ = appel("POST", "/rest/v1/rpc/supprimer_mon_compte", {})
    if statut_fonction == 404:
        verdict("création réelle d'un compte", False,
                "fonction supprimer_mon_compte() absente : exécuter supabase/003_supprimer_compte.sql")
        return

    # Identifiant unique à chaque lancement (date et heure), mot de passe tiré
    # au hasard : il ne sert que pendant ce test et n'est écrit nulle part.
    compte_de_test["identifiant"] = "test.auto." + datetime.now().strftime("%m%d%H%M%S")
    compte_de_test["mot_de_passe"] = secrets.token_urlsafe(16)
    page(navigateur, "creer-compte.html")
    bouton_creer = attendre(navigateur, lambda n: n.find_element(By.CSS_SELECTOR, "#formulaire button[type=submit]"),
                            "le formulaire de création de compte")
    remplir_formulaire_compte(navigateur, compte_de_test["identifiant"], compte_de_test["mot_de_passe"])
    bouton_creer.click()

    # Après la création, la personne est connectée et envoyée vers les ateliers.
    attendre_url(navigateur, "ateliers.html")
    attendre_texte(navigateur, "Bienvenue Test ! Votre compte est créé.")
    verdict("le compte est créé : bienvenue, connectée, page Ateliers",
            navigateur.find_element(By.ID, "bouton-deconnexion").is_displayed(), compte_de_test["identifiant"])

    # Vérification côté base : le profil existe, avec le rôle « participant »
    # (jamais bénévole, quoi qu'envoie la page) et le téléphone mis en forme.
    # Les règles RLS ne laissent un compte lire que son propre profil.
    jeton, _ = jeton_de(compte_de_test["identifiant"], compte_de_test["mot_de_passe"])
    _, profils = appel("GET", "/rest/v1/profils?select=identifiant,role,telephone", jeton=jeton)
    profil = profils[0] if isinstance(profils, list) and profils else {}
    verdict("en base : profil participant, téléphone « 06 00 00 00 00 »",
            profil.get("role") == "participant" and profil.get("telephone") == "06 00 00 00 00",
            str(profil))

    se_deconnecter(navigateur, "déconnectée")

    # --- f) Suppression du compte de test ---------------------------------------------
    # Un visiteur (sans jeton) ne doit pas pouvoir appeler la fonction : la base
    # répond « permission refusée » (401 ou 403). Un 404 voudrait dire que la
    # fonction n'est pas installée (003_supprimer_compte.sql pas exécuté) : ce
    # n'est pas une réussite, le test échoue donc aussi dans ce cas.
    statut_visiteur, _ = appel("POST", "/rest/v1/rpc/supprimer_mon_compte", {})
    verdict("un visiteur ne peut pas appeler supprimer_mon_compte()",
            statut_visiteur in (401, 403), f"code {statut_visiteur}")

    # Le compte de test s'efface lui-même ; ensuite, il ne peut plus se connecter.
    # On exige un vrai refus (CONNEXION_REFUSEE) : une panne passagère de
    # Supabase empêcherait aussi la connexion, sans prouver que le compte est
    # effacé. Dans ce cas, le compte reste à nettoyer à la fin du script.
    statut = supprimer_compte_de_test()
    _, statut_connexion = jeton_de(compte_de_test["identifiant"], compte_de_test["mot_de_passe"])
    supprime = statut_connexion == CONNEXION_REFUSEE
    verdict("le compte de test est supprimé (la connexion est ensuite refusée)",
            statut == 204 and supprime, f"code {statut}, puis connexion {statut_connexion}")
    if supprime:
        compte_de_test.clear()  # plus rien à nettoyer à la fin


# --- Programme principal ------------------------------------------------------------

def main():
    """Lance tous les parcours, nettoie la base et affiche le bilan.

    Entrée : aucun paramètre. La fonction lit la ligne de commande (sys.argv) :
    une adresse de site facultative (sinon le site en ligne) et l'option
    --voir pour afficher le navigateur.
    Renvoie : rien. Termine le script par sys.exit(0) si tous les tests
    réussissent, sys.exit(1) sinon (utile pour un lancement automatique).
    Le bloc « finally » ferme le navigateur et efface ce que le test a créé
    (compte de test, puis séances), même si un parcours s'est arrêté en route.

    Arrêts anticipés (sys.exit avec un message, sans bilan) : pas de .env,
    variable absente du .env, ou Marie qui ne peut pas se connecter
    (nettoyer_par_api, au début comme dans le « finally »).
    Effets de bord : remplace la globale SITE si une adresse est donnée ;
    remplit les globales resultats et blocages_csp.
    Erreurs : Etape et WebDriverException sont attrapées (un verdict en
    échec et une capture d'écran). Toute autre exception (ex. coupure de
    réseau, URLError) traverse main() après le nettoyage, sans bilan."""
    global SITE
    arguments = [argument for argument in sys.argv[1:] if not argument.startswith("--")]
    if arguments:
        SITE = arguments[0].rstrip("/")
    visible = "--voir" in sys.argv

    variables_env = lire_env()
    manquants = [nom_variable for nom_variable in COMPTES.values() if nom_variable not in variables_env]
    if manquants:
        sys.exit("Variables absentes du .env : " + ", ".join(manquants))
    mots_de_passe = {identifiant: variables_env[nom_variable] for identifiant, nom_variable in COMPTES.items()}

    print(f"Site testé : {SITE}\n")
    nettoyer_par_api(mots_de_passe["marie.martin"])  # restes d'une exécution interrompue

    print("=== 0. Pages en ligne ===")
    absentes = [chemin_page or "/" for chemin_page in PAGES if statut_http(f"{SITE}/{chemin_page}") != 200]
    verdict("les pages et fichiers du site répondent", not absentes, ", ".join(absentes))
    if SITE.startswith("https://"):
        publics = [chemin_page for chemin_page in PRIVES if statut_http(f"{SITE}/{chemin_page}") == 200]
        verdict("la base, les tests et la config ne sont pas en ligne", not publics, ", ".join(publics))
    print()

    navigateur = None
    try:
        navigateur = ouvrir_navigateur(visible)
        visiteur(navigateur, mots_de_passe)
        id_seance = benevole_cree_et_modifie(navigateur, mots_de_passe)
        participante(navigateur, mots_de_passe, id_seance)
        benevole_inscrits_et_suppression(navigateur, mots_de_passe, id_seance)
        telephone(navigateur)
        creation_de_compte(navigateur)
        relever_console(navigateur)
        print("\n=== 7. Sécurité du navigateur ===")
        verdict("aucune ressource bloquée par la politique de sécurité (CSP)",
                not blocages_csp, blocages_csp[0][:150] if blocages_csp else "")
    except (Etape, WebDriverException) as e:
        detail = str(e).splitlines()[0] if str(e) else type(e).__name__
        verdict("parcours interrompu", False, detail)
        if navigateur:
            capture = os.path.join(tempfile.gettempdir(), "cafe-des-clics-echec.png")
            navigateur.save_screenshot(capture)
            print(f"        Page au moment de l'échec : {navigateur.current_url}")
            print(f"        Capture d'écran : {capture}")
    finally:
        if navigateur:
            navigateur.quit()
        # Le compte de test passe EN PREMIER : le nettoyage des séances
        # (nettoyer_par_api) arrête tout le script si Marie ne peut pas se
        # connecter, et le compte ne serait alors jamais effacé.
        nettoyer_compte_de_test()
        nettoyer_par_api(mots_de_passe["marie.martin"])

    print(f"\nBILAN : {sum(resultats)} tests réussis sur {len(resultats)}")
    sys.exit(0 if all(resultats) else 1)


if __name__ == "__main__":
    main()
