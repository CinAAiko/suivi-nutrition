-- =============================================================================
-- Migration incrémentale non destructive : pool collaboratif de tirage au sort
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.dvd_random_pool (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.dvd_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_dvd_random_pool_item_member
  ON public.dvd_random_pool (item_id, member_id);

ALTER TABLE public.dvd_random_pool ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_dvd_random_pool" ON public.dvd_random_pool;
CREATE POLICY "allow_all_dvd_random_pool" ON public.dvd_random_pool FOR ALL USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dvd_random_pool
TO anon, authenticated;
