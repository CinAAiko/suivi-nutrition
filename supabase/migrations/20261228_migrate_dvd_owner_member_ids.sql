-- =============================================================================
-- Migration incrémentale idempotente : conversion de owner_member_id (unique)
-- vers owner_member_ids (UUID[] multi-propriétaires) sur dvd_items & dvd_seasons
-- =============================================================================

ALTER TABLE public.dvd_items
  ADD COLUMN IF NOT EXISTS owner_member_ids UUID[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'dvd_items'
      AND column_name = 'owner_member_id'
  ) THEN
    UPDATE public.dvd_items
       SET owner_member_ids = ARRAY[owner_member_id]
     WHERE owner_member_id IS NOT NULL
       AND owner_member_ids = '{}';
  END IF;
END $$;

DROP INDEX IF EXISTS public.dvd_items_owner_member_id_idx;

ALTER TABLE public.dvd_items
  DROP COLUMN IF EXISTS owner_member_id;

CREATE INDEX IF NOT EXISTS dvd_items_owner_member_ids_idx
  ON public.dvd_items USING GIN (owner_member_ids);

ALTER TABLE public.dvd_seasons
  ADD COLUMN IF NOT EXISTS owner_member_ids UUID[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'dvd_seasons'
      AND column_name = 'owner_member_id'
  ) THEN
    UPDATE public.dvd_seasons
       SET owner_member_ids = ARRAY[owner_member_id]
     WHERE owner_member_id IS NOT NULL
       AND owner_member_ids = '{}';
  END IF;
END $$;

DROP INDEX IF EXISTS public.dvd_seasons_owner_member_id_idx;

ALTER TABLE public.dvd_seasons
  DROP COLUMN IF EXISTS owner_member_id;

CREATE INDEX IF NOT EXISTS dvd_seasons_owner_member_ids_idx
  ON public.dvd_seasons USING GIN (owner_member_ids);
