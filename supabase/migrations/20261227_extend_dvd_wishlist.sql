-- =============================================================================
-- Migration incrémentale non destructive : enrichissement de dvd_wishlist
-- (priorité + métadonnées complètes pour import JSON Gemini & recherche)
-- =============================================================================

ALTER TABLE public.dvd_wishlist
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS director TEXT,
  ADD COLUMN IF NOT EXISTS cast_members TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS genres TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS duration_min INT,
  ADD COLUMN IF NOT EXISTS languages TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'dvd_wishlist_priority_check'
  ) THEN
    ALTER TABLE public.dvd_wishlist
      ADD CONSTRAINT dvd_wishlist_priority_check
      CHECK (priority IN ('normal', 'high'));
  END IF;
END $$;
