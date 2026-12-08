-- =============================================================================
-- Le Café des Clics : données de test (FICTIVES)
-- =============================================================================
-- À exécuter après 001_schema.sql, dans l'éditeur SQL de Supabase.
-- Crée les séances des 3 prochaines semaines (à partir du lundi qui suit la
-- date d'exécution), heure de Paris, plus une séance à 2 places pour tester
-- l'état « Complet ».
--
-- Astuce : date_trunc('week', ...) donne le lundi 0 h de la semaine en cours ;
-- on ajoute 1, 2 ou 3 semaines, puis le jour et l'heure de chaque atelier.
-- =============================================================================

insert into public.ateliers (titre, description, categorie, niveau, debut, duree_minutes, places)
select
  s.titre,
  s.description,
  s.categorie,
  s.niveau,
  (date_trunc('week', now() at time zone 'Europe/Paris')
     + semaine * interval '1 week'
     + s.decalage) at time zone 'Europe/Paris',
  s.duree,
  6
from (values
  ('Premiers pas sur l''ordinateur',
   'Allumer l''ordinateur, se servir de la souris et du clavier, ouvrir un document.',
   'groupe', 'debutant', interval '1 day 14 hours', 90),
  ('Envoyer et recevoir des e-mails',
   'Créer son adresse, lire ses messages, répondre et joindre un document.',
   'groupe', 'debutant', interval '1 day 16 hours', 90),
  ('Ranger et partager ses photos',
   'Copier les photos du téléphone, les classer et les envoyer à la famille.',
   'groupe', 'intermediaire', interval '3 days 14 hours', 90),
  ('Internet en toute sécurité',
   'Reconnaître les arnaques, choisir de bons mots de passe, acheter en ligne sereinement.',
   'groupe', 'intermediaire', interval '3 days 16 hours', 90),
  ('Appeler ses proches en vidéo',
   'Voir ses enfants et petits-enfants à l''écran, pas à pas, sur téléphone ou tablette.',
   'smartphone', 'debutant', interval '4 days 10 hours', 60)
) as s (titre, description, categorie, niveau, decalage, duree)
cross join generate_series(1, 3) as semaine;

-- Séance de test à 2 places (mardi de la semaine prochaine, 10 h).
insert into public.ateliers (titre, description, categorie, niveau, debut, duree_minutes, places)
values (
  'Séance de test : 2 places',
  'Séance fictive pour vérifier l''état « Complet ».',
  'smartphone', 'tous',
  (date_trunc('week', now() at time zone 'Europe/Paris') + interval '1 week 1 day 10 hours')
    at time zone 'Europe/Paris',
  60, 2
);

-- Vérification : doit afficher 16 séances.
select count(*) as nombre_de_seances from public.ateliers;
