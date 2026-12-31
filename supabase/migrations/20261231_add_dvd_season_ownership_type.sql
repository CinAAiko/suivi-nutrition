-- =============================================================================
-- Migration incrémentale non destructive : possession physique / streaming
-- par saison sur public.dvd_seasons.
-- NULL signifie que la saison hérite de public.dvd_items.ownership_type.
-- =============================================================================

ALTER TABLE public.dvd_seasons
  ADD COLUMN IF NOT EXISTS ownership_type TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'dvd_seasons_ownership_type_check'
      AND conrelid = 'public.dvd_seasons'::regclass
  ) THEN
    ALTER TABLE public.dvd_seasons
      ADD CONSTRAINT dvd_seasons_ownership_type_check
      CHECK (
        ownership_type IS NULL
        OR ownership_type IN ('physical', 'streaming_only')
      );
  END IF;
END $$;
