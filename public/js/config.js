// Réglages de l'application.
//
// La clé « publishable » est faite pour être dans le code du navigateur :
// elle identifie le projet, mais ne donne que les droits autorisés par les
// règles RLS de la base (voir supabase/001_schema.sql). La clé secrète
// (sb_secret_...) ne doit JAMAIS apparaître dans ce dépôt.

export const SUPABASE_URL = 'https://yokrflggreymbvpxhjxf.supabase.co';
export const SUPABASE_CLE_PUBLIQUE = 'sb_publishable_vCd7qYdnsFFBO3ppacVPbA_Vm558JSw';

// Connexion par identifiant sans mail : l'identifiant « jeanne.dupont »
// devient en coulisses arnaud2cafedesclics+jeanne.dupont@gmail.com
// (alias « + » de la boîte Gmail du café). La base refuse tout autre format.
export const PREFIXE_MAIL = 'arnaud2cafedesclics+';
export const DOMAINE_MAIL = '@gmail.com';
