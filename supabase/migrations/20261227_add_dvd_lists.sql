-- =============================================================================
-- Migration incrémentale non destructive : deux systèmes de listes DVD séparés
--   1. Listes temporaires (dvd_temp_lists, dvd_temp_list_members, dvd_temp_list_items)
--   2. Listes permanentes (dvd_perm_lists, dvd_perm_list_items)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Système Temporaire
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dvd_temp_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  hide_authors BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_temp_list_members (
  list_id UUID NOT NULL REFERENCES public.dvd_temp_lists(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.dvd_members(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.dvd_temp_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES public.dvd_temp_lists(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  added_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (list_id, item_id, added_by_member_id)
);

CREATE INDEX IF NOT EXISTS idx_dvd_temp_list_members_list_id
  ON public.dvd_temp_list_members (list_id);

CREATE INDEX IF NOT EXISTS idx_dvd_temp_list_items_list_id
  ON public.dvd_temp_list_items (list_id);

-- -----------------------------------------------------------------------------
-- 2. Système Permanent
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.dvd_perm_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_perm_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES public.dvd_perm_lists(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  added_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (list_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_dvd_perm_list_items_list_id
  ON public.dvd_perm_list_items (list_id);

-- -----------------------------------------------------------------------------
-- RLS permissive V1 & GRANT explicites
-- -----------------------------------------------------------------------------
ALTER TABLE public.dvd_temp_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_temp_list_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_temp_list_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_perm_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_perm_list_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_dvd_temp_lists" ON public.dvd_temp_lists;
CREATE POLICY "allow_all_dvd_temp_lists" ON public.dvd_temp_lists FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_temp_list_members" ON public.dvd_temp_list_members;
CREATE POLICY "allow_all_dvd_temp_list_members" ON public.dvd_temp_list_members FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_temp_list_items" ON public.dvd_temp_list_items;
CREATE POLICY "allow_all_dvd_temp_list_items" ON public.dvd_temp_list_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_perm_lists" ON public.dvd_perm_lists;
CREATE POLICY "allow_all_dvd_perm_lists" ON public.dvd_perm_lists FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_perm_list_items" ON public.dvd_perm_list_items;
CREATE POLICY "allow_all_dvd_perm_list_items" ON public.dvd_perm_list_items FOR ALL USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dvd_temp_lists,
  public.dvd_temp_list_members,
  public.dvd_temp_list_items,
  public.dvd_perm_lists,
  public.dvd_perm_list_items
TO anon, authenticated;
