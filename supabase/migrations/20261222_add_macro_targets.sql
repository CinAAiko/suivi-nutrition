-- =============================================================================
-- Migration non destructive : ajout de la colonne macro_targets sur profiles
-- Exécuter dans le SQL Editor de Supabase sur une base déjà existante
-- =============================================================================

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS macro_targets JSONB NOT NULL DEFAULT '{}'::jsonb;
