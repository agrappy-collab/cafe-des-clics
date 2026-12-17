-- =============================================================================
-- Le Café des Clics : suppression de son propre compte
-- =============================================================================
-- À exécuter UNE fois dans l'éditeur SQL de Supabase, après 001_schema.sql.
--
-- Pourquoi cette fonction ?
--   1. Tests automatiques : tests/test_site.py crée un vrai compte pour tester
--      la page « Créer mon compte », puis l'efface avec cette fonction. Sans
--      elle, chaque lancement des tests laisserait un compte de plus en base.
--   2. RGPD (prévu pour la V2) : une personne doit pouvoir faire effacer ses
--      données. Cette fonction en est la première brique, pour les
--      participants ; aucun bouton du site ne l'appelle encore. Le cas des
--      bénévoles (refusés ici, voir plus bas) reste à traiter dans la V2.
--
-- Ce qu'elle efface, en cascade (voir les « on delete cascade » de 001) :
--   le compte (auth.users) → son profil (profils) → ses inscriptions.
--
-- Garde-fous :
--   - on ne peut effacer QUE son propre compte (auth.uid()), jamais celui
--     d'un autre : la fonction ne prend aucun paramètre ;
--   - un visiteur non connecté ne peut pas l'appeler (droits en bas du fichier) ;
--   - un compte bénévole ne peut pas s'effacer lui-même, pour ne pas laisser
--     le café sans bénévole par erreur. Aujourd'hui, un bénévole qui s'en va
--     est retiré à la main dans le tableau de bord de Supabase
--     (Authentication > Users) : le site n'a pas de fonction pour cela.
-- =============================================================================

-- supprimer_mon_compte() : efface le compte de la personne connectée.
--   Entrée  : aucun paramètre (le compte visé est toujours auth.uid()).
--   Renvoie : void (rien). Appelée par l'API, la réponse est un code 204.
--   Erreurs : 'CONNEXION_REQUISE' si personne n'est connecté,
--             'COMPTE_BENEVOLE' si le compte est celui d'un bénévole.
--             Ces deux textes sont des codes que le site devra reconnaître
--             le jour où un bouton appellera cette fonction.
create function public.supprimer_mon_compte()
returns void
language plpgsql
-- « security definer » : la fonction s'exécute avec les droits de son
-- propriétaire, seul autorisé à écrire dans auth.users (le schéma de Supabase).
security definer
-- « search_path = '' » : chaque objet est écrit avec son schéma (auth.users,
-- public.profils), pour qu'on ne puisse pas glisser une fausse table du même nom.
set search_path = ''
as $$
begin
  -- 1. Il faut être connecté : auth.uid() est vide pour un visiteur.
  if auth.uid() is null then
    raise exception 'CONNEXION_REQUISE';
  end if;

  -- 2. Un bénévole ne s'efface pas lui-même (voir les garde-fous ci-dessus).
  if public.est_benevole() then
    raise exception 'COMPTE_BENEVOLE';
  end if;

  -- 3. Effacement du compte ; le profil et les inscriptions suivent en cascade.
  delete from auth.users where id = auth.uid();
end;
$$;

-- Droits : par défaut, Supabase laisse tout le monde appeler une fonction.
-- On retire ce droit à tous, puis on le rend aux seuls comptes connectés.
revoke execute on function public.supprimer_mon_compte() from public, anon, authenticated;
grant execute on function public.supprimer_mon_compte() to authenticated;
