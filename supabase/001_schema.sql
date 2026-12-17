-- =============================================================================
-- Le Café des Clics : schéma de la base de données (MVP)
-- =============================================================================
-- À exécuter UNE SEULE FOIS, en entier, dans l'éditeur SQL de Supabase
-- (SQL Editor > New query > coller > Run).
--
-- Principe de sécurité : la clé « publishable » utilisée par le site est
-- publique. Ce ne sont donc PAS les pages qui protègent les données, mais
-- les règles écrites ici (RLS = Row Level Security, sécurité ligne par ligne).
--
-- Contenu :
--   1. Tables : profils, ateliers (séances), inscriptions
--   2. Création automatique du profil à la création d'un compte
--   3. Fonction « est_benevole() » utilisée par les règles
--   4. Règles RLS et droits
--   5. Contrôle des places quand un bénévole modifie une séance
--   6. Fonctions appelées par le site : ateliers_a_venir, inscrire,
--      desinscrire, inscrits_de
--   7. Qui peut appeler quelles fonctions
--
-- Chaque fonction est précédée d'un bloc qui indique ses entrées, ce qu'elle
-- renvoie et ses erreurs (même modèle que 003_supprimer_compte.sql).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

-- Un profil par compte. Le compte lui-même (mail, mot de passe chiffré) est
-- géré par Supabase dans auth.users ; ici, on garde ce qui concerne le café.
create table public.profils (
  id          uuid primary key references auth.users (id) on delete cascade,
  identifiant text not null unique
              check (identifiant ~ '^[a-z0-9._-]{3,30}$'),
  civilite    text not null check (civilite in ('madame', 'monsieur')),
  prenom      text not null check (char_length(trim(prenom)) between 1 and 50),
  nom         text not null check (char_length(trim(nom)) between 1 and 50),
  telephone   text not null check (telephone ~ '^[0-9 +.]{10,20}$'),
  role        text not null default 'participant'
              check (role in ('participant', 'benevole')),
  cree_le     timestamptz not null default now()
);

-- Une ligne = une séance datée (ex. « Premiers pas », mardi 12 janvier à 14 h).
create table public.ateliers (
  id            bigint generated always as identity primary key,
  titre         text not null check (char_length(trim(titre)) between 3 and 120),
  description   text check (char_length(description) <= 600),
  categorie     text not null check (categorie in ('groupe', 'demarches', 'smartphone')),
  niveau        text not null default 'tous'
                check (niveau in ('debutant', 'intermediaire', 'tous')),
  debut         timestamptz not null,   -- stocké en UTC, affiché à l'heure de Paris
  duree_minutes integer not null
                check (duree_minutes between 30 and 180 and duree_minutes % 30 = 0),
  places        integer not null default 6 check (places between 1 and 30),
  cree_par      uuid default auth.uid() references public.profils (id) on delete set null,
  cree_le       timestamptz not null default now()
);

-- Une ligne = un participant inscrit à une séance.
-- « unique » : impossible d'être inscrit deux fois à la même séance.
-- « on delete cascade » : supprimer une séance (ou un compte) supprime ses inscriptions.
create table public.inscriptions (
  id             bigint generated always as identity primary key,
  atelier_id     bigint not null references public.ateliers (id) on delete cascade,
  participant_id uuid not null references public.profils (id) on delete cascade,
  cree_le        timestamptz not null default now(),
  unique (atelier_id, participant_id)
);

-- Accélère « Mon espace » (les inscriptions d'un participant).
create index inscriptions_participant_idx on public.inscriptions (participant_id);


-- -----------------------------------------------------------------------------
-- 2. CRÉATION AUTOMATIQUE DU PROFIL
-- -----------------------------------------------------------------------------
-- Déclenchée à chaque nouveau compte. Le site envoie l'identifiant sous forme
-- de mail (arnaud2cafedesclics+jeanne.dupont@gmail.com) et les autres
-- informations dans les « métadonnées » du compte.
--
-- SÉCURITÉ : le rôle n'est JAMAIS lu dans les métadonnées, car l'utilisateur
-- les écrit lui-même. Tout nouveau compte est « participant ».
-- « security definer » : la fonction s'exécute avec les droits de son
-- propriétaire, ce qui lui permet d'écrire dans profils.
-- « set search_path = '' » : protège contre le détournement de noms d'objets.

-- creer_profil() : crée le profil d'un nouveau compte (fonction de trigger).
--   Entrée  : aucun paramètre. Comme toute fonction de trigger, elle reçoit
--             la ligne insérée dans auth.users sous le nom « new » : elle en
--             lit email (text), id (uuid) et raw_user_meta_data (jsonb :
--             civilite, prenom, nom, telephone).
--   Renvoie : trigger, c'est-à-dire la ligne « new » inchangée (le compte
--             est bien créé).
--   Erreurs : 'FORMAT_COMPTE_INVALIDE' si le mail n'est pas de la forme
--             arnaud2cafedesclics+<identifiant>@gmail.com. Une donnée
--             manquante ou hors des règles de la table profils (civilité,
--             longueur du nom, téléphone, identifiant déjà pris) fait aussi
--             échouer la création. Dans tous les cas, le compte n'est pas créé.
create function public.creer_profil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_identifiant text;
begin
  -- Refuse tout compte qui ne suit pas le format du café.
  v_identifiant := substring(new.email from '^arnaud2cafedesclics\+([a-z0-9._-]{3,30})@gmail\.com$');
  if v_identifiant is null then
    raise exception 'FORMAT_COMPTE_INVALIDE';
  end if;

  insert into public.profils (id, identifiant, civilite, prenom, nom, telephone)
  values (
    new.id,
    v_identifiant,
    new.raw_user_meta_data ->> 'civilite',
    trim(new.raw_user_meta_data ->> 'prenom'),
    trim(new.raw_user_meta_data ->> 'nom'),
    trim(new.raw_user_meta_data ->> 'telephone')
  );
  return new;
end;
$$;

create trigger apres_creation_compte
  after insert on auth.users
  for each row execute function public.creer_profil();


-- -----------------------------------------------------------------------------
-- 3. « EST-CE UN BÉNÉVOLE ? »
-- -----------------------------------------------------------------------------
-- auth.uid() = l'identifiant du compte connecté qui fait la requête.
-- « security definer » évite une boucle : les règles de profils ne sont pas
-- réévaluées quand cette fonction lit profils.

-- est_benevole() : dit si le compte connecté est un bénévole.
--   Entrée  : aucun paramètre (le compte est celui de la requête, auth.uid()).
--   Renvoie : boolean. true pour un bénévole ; false pour un participant
--             ou un visiteur non connecté.
--   Erreurs : aucune.
create function public.est_benevole()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profils
    where id = (select auth.uid()) and role = 'benevole'
  );
$$;


-- -----------------------------------------------------------------------------
-- 4. RÈGLES RLS ET DROITS
-- -----------------------------------------------------------------------------
-- Rôles Supabase : « anon » = visiteur non connecté, « authenticated » =
-- personne connectée (participant ou bénévole).

alter table public.profils      enable row level security;
alter table public.ateliers     enable row level security;
alter table public.inscriptions enable row level security;

-- On retire tous les droits accordés par défaut, puis on donne le strict nécessaire.
revoke all on public.profils, public.ateliers, public.inscriptions from anon, authenticated;

-- Profils : chacun lit le sien. Aucune écriture depuis le site
-- (donc personne ne peut changer son rôle).
grant select on public.profils to authenticated;
create policy "Lire son propre profil"
  on public.profils for select to authenticated
  using (id = (select auth.uid()));

-- Ateliers : tout le monde les lit ; seuls les bénévoles les créent,
-- modifient et suppriment. Les colonnes autorisées sont listées : impossible
-- de modifier « cree_par » ou « id » depuis le site.
grant select on public.ateliers to anon, authenticated;
grant insert (titre, description, categorie, niveau, debut, duree_minutes, places),
      update (titre, description, categorie, niveau, debut, duree_minutes, places),
      delete
  on public.ateliers to authenticated;

create policy "Tout le monde lit les ateliers"
  on public.ateliers for select to anon, authenticated
  using (true);
create policy "Les bénévoles créent des ateliers"
  on public.ateliers for insert to authenticated
  with check ((select public.est_benevole()));
create policy "Les bénévoles modifient des ateliers"
  on public.ateliers for update to authenticated
  using ((select public.est_benevole()))
  with check ((select public.est_benevole()));
create policy "Les bénévoles suppriment des ateliers"
  on public.ateliers for delete to authenticated
  using ((select public.est_benevole()));

-- Inscriptions : un participant lit les siennes, un bénévole les lit toutes.
-- Aucune écriture directe : on passe obligatoirement par inscrire() et
-- desinscrire(), qui vérifient les règles du café.
grant select on public.inscriptions to authenticated;
create policy "Lire ses inscriptions, ou toutes pour un bénévole"
  on public.inscriptions for select to authenticated
  using (participant_id = (select auth.uid()) or (select public.est_benevole()));


-- -----------------------------------------------------------------------------
-- 5. CONTRÔLE DES PLACES À LA MODIFICATION D'UNE SÉANCE
-- -----------------------------------------------------------------------------
-- Règle 6 du cadrage : on ne peut pas baisser les places sous le nombre d'inscrits.

-- verifier_places() : refuse une modification qui mettrait moins de places
-- que d'inscrits (fonction de trigger, avant la modification de « places »).
--   Entrée  : aucun paramètre. Elle reçoit la séance modifiée sous le nom
--             « new » et en lit id (bigint) et places (integer).
--   Renvoie : trigger, c'est-à-dire la ligne « new » inchangée (la
--             modification est acceptée).
--   Erreurs : 'PLACES_INSUFFISANTES' si le nouveau nombre de places est
--             inférieur au nombre d'inscrits ; la modification est annulée.
create function public.verifier_places()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.places < (select count(*) from public.inscriptions where atelier_id = new.id) then
    raise exception 'PLACES_INSUFFISANTES';
  end if;
  return new;
end;
$$;

create trigger avant_modification_places
  before update of places on public.ateliers
  for each row execute function public.verifier_places();


-- -----------------------------------------------------------------------------
-- 6. FONCTIONS APPELÉES PAR LE SITE
-- -----------------------------------------------------------------------------
-- Les erreurs sont des codes en MAJUSCULES : le site les traduit en phrases
-- claires en français.
--
-- Visiteur non connecté : sauf ateliers_a_venir(), ces fonctions lui sont
-- fermées (section 7). L'API refuse alors l'appel AVANT d'exécuter la
-- fonction (code 401, « permission denied ») : il ne reçoit donc pas les codes
-- comme 'CONNEXION_REQUISE' ou 'ACCES_REFUSE'. Ces tests dans les fonctions
-- restent une seconde sécurité.

-- ateliers_a_venir() : séances à venir, avec le nombre d'inscrits et
-- « suis-je inscrit ? ». Lisible sans compte : un visiteur voit les places
-- restantes, mais jamais qui est inscrit.
--   Entrée  : aucun paramètre.
--   Renvoie : une table, une ligne par séance qui n'a pas encore commencé,
--             de la plus proche à la plus lointaine. Colonnes : celles de la
--             séance (id bigint, titre, description, categorie, niveau en
--             text, debut timestamptz, duree_minutes et places en integer),
--             plus inscrits (integer, nombre d'inscrits) et deja_inscrit
--             (boolean, true si le compte connecté y est inscrit ; toujours
--             false pour un visiteur).
--   Erreurs : aucune.
create function public.ateliers_a_venir()
returns table (
  id bigint, titre text, description text, categorie text, niveau text,
  debut timestamptz, duree_minutes integer, places integer,
  inscrits integer, deja_inscrit boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.titre, a.description, a.categorie, a.niveau,
         a.debut, a.duree_minutes, a.places,
         count(i.id)::integer,
         coalesce(bool_or(i.participant_id = (select auth.uid())), false)
  from public.ateliers a
  left join public.inscriptions i on i.atelier_id = a.id
  where a.debut > now()
  group by a.id
  order by a.debut;
$$;

-- inscrire(p_atelier_id) : inscrit le compte connecté à une séance.
-- « for update » verrouille la séance le temps de l'inscription : si deux
-- personnes cliquent en même temps sur la dernière place, la seconde attend
-- la première, puis voit la séance complète.
--   Entrée  : p_atelier_id (bigint), le numéro de la séance. Le compte
--             inscrit est toujours celui qui appelle (auth.uid()), jamais
--             un autre.
--   Renvoie : void (rien). Appelée par l'API, la réponse est un code 204.
--   Erreurs : 'CONNEXION_REQUISE' (personne n'est connecté),
--             'ATELIER_INTROUVABLE' (la séance n'existe pas),
--             'ATELIER_COMMENCE' (elle a déjà commencé),
--             'DEJA_INSCRIT' (le compte y est déjà inscrit),
--             'ATELIER_COMPLET' (plus de place).
--             Le site les traduit en phrases dans outils.js (messageErreur).
create function public.inscrire(p_atelier_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_participant uuid := auth.uid();
  v_places      integer;
  v_debut       timestamptz;
begin
  if v_participant is null then
    raise exception 'CONNEXION_REQUISE';
  end if;

  select a.places, a.debut into v_places, v_debut
  from public.ateliers a
  where a.id = p_atelier_id
  for update;

  if not found then
    raise exception 'ATELIER_INTROUVABLE';
  end if;
  if v_debut <= now() then
    raise exception 'ATELIER_COMMENCE';
  end if;
  if exists (select 1 from public.inscriptions
             where atelier_id = p_atelier_id and participant_id = v_participant) then
    raise exception 'DEJA_INSCRIT';
  end if;
  if (select count(*) from public.inscriptions where atelier_id = p_atelier_id) >= v_places then
    raise exception 'ATELIER_COMPLET';
  end if;

  insert into public.inscriptions (atelier_id, participant_id)
  values (p_atelier_id, v_participant);
end;
$$;

-- desinscrire(p_atelier_id) : désinscrit le compte connecté d'une séance,
-- possible jusqu'au début de la séance (règle 4 du cadrage).
--   Entrée  : p_atelier_id (bigint), le numéro de la séance. Seule
--             l'inscription du compte qui appelle (auth.uid()) est effacée.
--   Renvoie : void (rien). Appelée par l'API, la réponse est un code 204.
--   Erreurs : 'CONNEXION_REQUISE' (personne n'est connecté),
--             'DESINSCRIPTION_IMPOSSIBLE' (le compte n'était pas inscrit,
--             la séance n'existe pas ou elle a déjà commencé).
create function public.desinscrire(p_atelier_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'CONNEXION_REQUISE';
  end if;

  delete from public.inscriptions i
  using public.ateliers a
  where i.atelier_id = p_atelier_id
    and i.participant_id = auth.uid()
    and a.id = i.atelier_id
    and a.debut > now();

  if not found then
    raise exception 'DESINSCRIPTION_IMPOSSIBLE';
  end if;
end;
$$;

-- inscrits_de(p_atelier_id) : liste des inscrits d'une séance, réservée aux
-- bénévoles (règle 9 du cadrage).
--   Entrée  : p_atelier_id (bigint), le numéro de la séance.
--   Renvoie : une table, une ligne par inscrit, triée par nom puis prénom.
--             Colonnes : civilite, prenom, nom, telephone (text) et
--             inscrit_le (timestamptz, date de l'inscription). Table vide si
--             personne n'est inscrit ou si la séance n'existe pas.
--   Erreurs : 'ACCES_REFUSE' si le compte qui appelle n'est pas bénévole
--             (ou si personne n'est connecté).
create function public.inscrits_de(p_atelier_id bigint)
returns table (civilite text, prenom text, nom text, telephone text, inscrit_le timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.est_benevole() then
    raise exception 'ACCES_REFUSE';
  end if;

  return query
    select p.civilite, p.prenom, p.nom, p.telephone, i.cree_le
    from public.inscriptions i
    join public.profils p on p.id = i.participant_id
    where i.atelier_id = p_atelier_id
    order by p.nom, p.prenom;
end;
$$;


-- -----------------------------------------------------------------------------
-- 7. QUI PEUT APPELER QUELLES FONCTIONS
-- -----------------------------------------------------------------------------
-- Par défaut, Supabase autorise tout le monde à appeler les fonctions.
-- On restreint au strict nécessaire.

revoke execute on function
  public.creer_profil(), public.verifier_places(), public.est_benevole(),
  public.ateliers_a_venir(), public.inscrire(bigint), public.desinscrire(bigint),
  public.inscrits_de(bigint)
  from public, anon, authenticated;

grant execute on function public.ateliers_a_venir() to anon, authenticated;
grant execute on function
  public.est_benevole(), public.inscrire(bigint), public.desinscrire(bigint),
  public.inscrits_de(bigint)
  to authenticated;
