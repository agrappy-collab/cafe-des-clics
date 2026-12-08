// Client Supabase unique, partagé par toutes les pages.
// Version de la bibliothèque figée (2.120.0) : une mise à jour se fait
// volontairement, jamais par surprise.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_CLE_PUBLIQUE } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE, {
  auth: {
    persistSession: true,      // reste connecté (décision du cadrage)
    autoRefreshToken: true,
    detectSessionInUrl: false, // pas de lien magique ni de mail de confirmation
  },
});
