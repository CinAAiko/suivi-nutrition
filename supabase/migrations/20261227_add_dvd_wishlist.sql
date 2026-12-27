-- =============================================================================
-- Migration incrémentale non destructive : Wishlist familiale commune & PIN
-- =============================================================================

-- 1. Colonne optionnelle wishlist_pin (4 chiffres) sur dvd_members
ALTER TABLE public.dvd_members
  ADD COLUMN IF NOT EXISTS wishlist_pin TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'dvd_members_wishlist_pin_format'
  ) THEN
    ALTER TABLE public.dvd_members
      ADD CONSTRAINT dvd_members_wishlist_pin_format
      CHECK (wishlist_pin IS NULL OR wishlist_pin ~ '^[0-9]{4}$');
  END IF;
END $$;

-- 2. Table commune dvd_wishlist
CREATE TABLE IF NOT EXISTS public.dvd_wishlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title_fr TEXT NOT NULL,
  title_original TEXT,
  media_type TEXT NOT NULL DEFAULT 'movie' CHECK (media_type IN ('movie', 'series')),
  year INT,
  poster_url TEXT,
  synopsis TEXT,
  format_wanted TEXT CHECK (format_wanted IS NULL OR format_wanted IN ('DVD', 'Blu-ray', '4K', 'Peu importe')),
  added_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  is_purchased BOOLEAN NOT NULL DEFAULT false,
  purchased_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  purchased_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dvd_wishlist_created_at
  ON public.dvd_wishlist (created_at DESC);

ALTER TABLE public.dvd_wishlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_dvd_wishlist" ON public.dvd_wishlist;
CREATE POLICY "allow_all_dvd_wishlist" ON public.dvd_wishlist FOR ALL USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dvd_wishlist
TO anon, authenticated;
