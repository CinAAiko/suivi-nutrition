-- =============================================================================
-- Migration incrémentale : horodatage de synchro pour cache hors ligne /dvd
-- Table à 1 seule ligne public.dvd_sync_meta + triggers FOR EACH STATEMENT
-- sur les 13 tables dvd_* (EXCLUT strictement dvd_wishlist et dvd_sync_meta).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.dvd_sync_meta (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.dvd_sync_meta (id, updated_at)
VALUES (1, now())
ON CONFLICT (id) DO NOTHING;

-- RLS permissive V1 & GRANT identiques aux autres tables dvd_*
ALTER TABLE public.dvd_sync_meta ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dvd_sync_meta_all" ON public.dvd_sync_meta;
CREATE POLICY "dvd_sync_meta_all" ON public.dvd_sync_meta
  FOR ALL USING (true) WITH CHECK (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dvd_sync_meta TO anon, authenticated;

-- Fonction trigger générique
CREATE OR REPLACE FUNCTION public.bump_dvd_sync_meta()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.dvd_sync_meta
  SET updated_at = now()
  WHERE id = 1;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Triggers FOR EACH STATEMENT (idempotents) sur les 13 tables cachées
-- Exclusions volontaires : public.dvd_wishlist et public.dvd_sync_meta

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_members ON public.dvd_members;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_members
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_members
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_rooms ON public.dvd_rooms;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_rooms
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_rooms
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_locations ON public.dvd_locations;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_locations
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_locations
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_boxsets ON public.dvd_boxsets;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_boxsets
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_boxsets
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_items ON public.dvd_items;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_items
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_seasons ON public.dvd_seasons;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_seasons
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_seasons
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_watches ON public.dvd_watches;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_watches
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_watches
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_random_pool ON public.dvd_random_pool;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_random_pool
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_random_pool
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_temp_lists ON public.dvd_temp_lists;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_temp_lists
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_temp_lists
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_temp_list_members ON public.dvd_temp_list_members;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_temp_list_members
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_temp_list_members
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_temp_list_items ON public.dvd_temp_list_items;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_temp_list_items
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_temp_list_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_perm_lists ON public.dvd_perm_lists;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_perm_lists
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_perm_lists
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();

DROP TRIGGER IF EXISTS trg_bump_dvd_sync_meta_dvd_perm_list_items ON public.dvd_perm_list_items;
CREATE TRIGGER trg_bump_dvd_sync_meta_dvd_perm_list_items
  AFTER INSERT OR UPDATE OR DELETE ON public.dvd_perm_list_items
  FOR EACH STATEMENT EXECUTE FUNCTION public.bump_dvd_sync_meta();
