// Client Supabase unique, partagé par toutes les pages.
// Bibliothèque hébergée sur le site (vendor/), pas sur un CDN : la CSP peut
// ainsi n'autoriser que nos propres fichiers (script-src 'self'), et le code
// qui manipule la session ne change jamais sans qu'on le décide.
// Version figée : supabase-js 2.120.0 et toutes ses dépendances, réunies en un
// seul fichier avec esbuild. Mise à jour (volontaire) :
//   npm install @supabase/supabase-js@X.Y.Z esbuild
//   echo "export { createClient } from '@supabase/supabase-js';" > entree.js
//   npx esbuild entree.js --bundle --format=esm --minify --target=es2020 \
//     --legal-comments=eof --outfile=supabase-js-X.Y.Z.js
// puis copier le fichier dans public/js/vendor/, changer l'import ci-dessous
// et noter la nouvelle empreinte SHA-256 dans le README (section Sécurité).
import { createClient } from './vendor/supabase-js-2.120.0.js';
import { SUPABASE_URL, SUPABASE_CLE_PUBLIQUE } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: {
    persistSession: true,      // reste connecté (décision du cadrage)
    autoRefreshToken: true,
    detectSessionInUrl: false, // pas de lien magique ni de mail de confirmation
  },
});
