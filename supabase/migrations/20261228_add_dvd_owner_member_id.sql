-- =============================================================================
-- Migration incrémentale non destructive : propriétaire (owner_member_id)
-- sur public.dvd_items et public.dvd_seasons
-- =============================================================================

ALTER TABLE public.dvd_items
  ADD COLUMN IF NOT EXISTS owner_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dvd_items_owner_member_id_idx
  ON public.dvd_items (owner_member_id);

ALTER TABLE public.dvd_seasons
  ADD COLUMN IF NOT EXISTS owner_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS dvd_seasons_owner_member_id_idx
  ON public.dvd_seasons (owner_member_id);
