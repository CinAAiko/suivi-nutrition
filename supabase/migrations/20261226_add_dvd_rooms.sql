-- =============================================================================
-- Migration incrémentale non destructive : niveau Pièces (dvd_rooms)
-- Hiérarchie : Pièce (dvd_rooms) -> Étagère (dvd_locations) -> Étage (shelf_level)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.dvd_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.dvd_locations
  ADD COLUMN IF NOT EXISTS room_id UUID REFERENCES public.dvd_rooms(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_dvd_locations_room_id
  ON public.dvd_locations (room_id);

ALTER TABLE public.dvd_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_dvd_rooms" ON public.dvd_rooms;
CREATE POLICY "allow_all_dvd_rooms" ON public.dvd_rooms FOR ALL USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.dvd_rooms
TO anon, authenticated;
