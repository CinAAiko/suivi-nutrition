-- =============================================================================
-- Migration non destructive : DVDthèque Famille (/dvd)
-- Tables préfixées dvd_* totalement isolées des tables de /nutrition
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.dvd_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#f59e0b',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID REFERENCES public.dvd_rooms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  shelf_count INT NOT NULL DEFAULT 1 CHECK (shelf_count >= 1),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'series')),
  ownership_type TEXT NOT NULL DEFAULT 'physical' CHECK (ownership_type IN ('physical', 'streaming_only')),
  source_note TEXT,
  title_fr TEXT NOT NULL,
  title_original TEXT,
  year INT,
  director TEXT,
  cast_members TEXT[] NOT NULL DEFAULT '{}',
  genres TEXT[] NOT NULL DEFAULT '{}',
  duration_min INT CHECK (duration_min IS NULL OR duration_min > 0),
  format TEXT NOT NULL DEFAULT 'DVD' CHECK (format IN ('DVD', 'Blu-ray', '4K', 'Coffret', 'Numérique')),
  languages TEXT[] NOT NULL DEFAULT '{}',
  synopsis TEXT,
  poster_url TEXT,
  tmdb_id INT,
  barcode TEXT,
  location_id UUID REFERENCES public.dvd_locations(id) ON DELETE SET NULL,
  shelf_level INT CHECK (shelf_level IS NULL OR shelf_level >= 1),
  shelf_order INT,
  presence_status TEXT NOT NULL DEFAULT 'on_shelf' CHECK (presence_status IN ('on_shelf', 'loaned', 'missing')),
  loaned_to TEXT,
  loaned_at DATE,
  is_exact BOOLEAN NOT NULL DEFAULT true,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  season_number INT NOT NULL CHECK (season_number >= 1),
  episode_count INT NOT NULL DEFAULT 1 CHECK (episode_count >= 1),
  year INT,
  poster_url TEXT,
  location_id UUID REFERENCES public.dvd_locations(id) ON DELETE SET NULL,
  shelf_level INT CHECK (shelf_level IS NULL OR shelf_level >= 1),
  presence_status TEXT CHECK (presence_status IS NULL OR presence_status IN ('on_shelf', 'loaned', 'missing')),
  loaned_to TEXT,
  loaned_at DATE,
  UNIQUE (item_id, season_number)
);

CREATE TABLE IF NOT EXISTS public.dvd_watches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  season_id UUID REFERENCES public.dvd_seasons(id) ON DELETE CASCADE,
  episode_number INT CHECK (episode_number IS NULL OR episode_number >= 1),
  member_id UUID NOT NULL REFERENCES public.dvd_members(id) ON DELETE CASCADE,
  watched_date DATE,
  rating INT CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  comment TEXT,
  logged_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  review_prompt_dismissed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dvd_random_pool (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES public.dvd_items(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.dvd_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (item_id, member_id)
);

-- Index de performance
CREATE INDEX IF NOT EXISTS idx_dvd_locations_room_id
  ON public.dvd_locations (room_id);

CREATE INDEX IF NOT EXISTS idx_dvd_items_media_presence
  ON public.dvd_items (media_type, presence_status);

CREATE INDEX IF NOT EXISTS idx_dvd_seasons_item_id
  ON public.dvd_seasons (item_id);

CREATE INDEX IF NOT EXISTS idx_dvd_watches_item_member
  ON public.dvd_watches (item_id, member_id);

CREATE INDEX IF NOT EXISTS idx_dvd_watches_member_review
  ON public.dvd_watches (member_id, review_prompt_dismissed);

CREATE INDEX IF NOT EXISTS idx_dvd_random_pool_item_member
  ON public.dvd_random_pool (item_id, member_id);

-- Row Level Security (V1 familiale permissive sans Supabase Auth)
ALTER TABLE public.dvd_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_watches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dvd_random_pool ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_dvd_members" ON public.dvd_members;
CREATE POLICY "allow_all_dvd_members" ON public.dvd_members FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_rooms" ON public.dvd_rooms;
CREATE POLICY "allow_all_dvd_rooms" ON public.dvd_rooms FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_locations" ON public.dvd_locations;
CREATE POLICY "allow_all_dvd_locations" ON public.dvd_locations FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_items" ON public.dvd_items;
CREATE POLICY "allow_all_dvd_items" ON public.dvd_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_seasons" ON public.dvd_seasons;
CREATE POLICY "allow_all_dvd_seasons" ON public.dvd_seasons FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_watches" ON public.dvd_watches;
CREATE POLICY "allow_all_dvd_watches" ON public.dvd_watches FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_dvd_random_pool" ON public.dvd_random_pool;
CREATE POLICY "allow_all_dvd_random_pool" ON public.dvd_random_pool FOR ALL USING (true) WITH CHECK (true);

-- Droits SQL explicites pour anon & authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dvd_members,
  public.dvd_rooms,
  public.dvd_locations,
  public.dvd_items,
  public.dvd_seasons,
  public.dvd_watches,
  public.dvd_random_pool
TO anon, authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- Seed minimal : 4 membres génériques éditables si la table est vide
INSERT INTO public.dvd_members (name, color)
SELECT seed.name, seed.color
FROM (
  VALUES
    ('Membre 1', '#f59e0b'),
    ('Membre 2', '#38bdf8'),
    ('Membre 3', '#10b981'),
    ('Membre 4', '#f43f5e')
) AS seed(name, color)
WHERE NOT EXISTS (SELECT 1 FROM public.dvd_members);
