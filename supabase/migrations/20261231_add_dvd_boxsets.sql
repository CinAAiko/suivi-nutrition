-- =============================================================================
-- Migration incrémentale non destructive : gestion des coffrets de films
-- Table dédiée public.dvd_boxsets + colonne nullable boxset_id sur dvd_items.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.dvd_boxsets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  format TEXT,
  barcode TEXT,
  location_id UUID REFERENCES public.dvd_locations(id) ON DELETE SET NULL,
  shelf_level INT,
  owner_member_ids UUID[] NOT NULL DEFAULT '{}',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.dvd_items
  ADD COLUMN IF NOT EXISTS boxset_id UUID REFERENCES public.dvd_boxsets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_dvd_items_boxset_id
  ON public.dvd_items(boxset_id);

CREATE INDEX IF NOT EXISTS idx_dvd_boxsets_location_id
  ON public.dvd_boxsets(location_id);

ALTER TABLE public.dvd_boxsets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'dvd_boxsets'
      AND policyname = 'dvd_boxsets_all_v1'
  ) THEN
    CREATE POLICY dvd_boxsets_all_v1
      ON public.dvd_boxsets
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dvd_boxsets TO anon, authenticated;
