-- =============================================================================
-- Migration non destructive : sugar_source, macro_targets & RPC Tendances
-- Exécuter dans le SQL Editor de Supabase sur une base déjà existante
-- =============================================================================

-- 1. Seuils auto/perso par profil
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS macro_targets JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Origine des sucres sur foods, recipe_items et meal_items
ALTER TABLE public.foods
ADD COLUMN IF NOT EXISTS sugar_source TEXT NOT NULL DEFAULT 'added'
CHECK (sugar_source IN ('natural', 'mixed', 'added'));

ALTER TABLE public.recipe_items
ADD COLUMN IF NOT EXISTS sugar_source TEXT NOT NULL DEFAULT 'added'
CHECK (sugar_source IN ('natural', 'mixed', 'added'));

ALTER TABLE public.meal_items
ADD COLUMN IF NOT EXISTS sugar_source TEXT NOT NULL DEFAULT 'added'
CHECK (sugar_source IN ('natural', 'mixed', 'added'));

-- 3. RPC get_daily_macros : agrège les 8 macronutriments + added_sugars dérivé
-- (DROP obligatoire si la signature RETURNS TABLE existait déjà sans added_sugars)
DROP FUNCTION IF EXISTS public.get_daily_macros(UUID, DATE, DATE);

CREATE OR REPLACE FUNCTION public.get_daily_macros(
  p_profile_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TABLE(
  local_date DATE,
  meal_count INT,
  has_estimation BOOLEAN,
  calories NUMERIC,
  protein NUMERIC,
  carbs NUMERIC,
  sugars NUMERIC,
  added_sugars NUMERIC,
  fat NUMERIC,
  saturated_fat NUMERIC,
  fiber NUMERIC,
  salt NUMERIC
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.local_date,
    COUNT(DISTINCT m.id)::INT AS meal_count,
    BOOL_OR((NOT m.is_exact) OR (NOT mi.is_exact)) AS has_estimation,
    COALESCE(SUM(mi.calories), 0)::NUMERIC AS calories,
    COALESCE(SUM(mi.protein), 0)::NUMERIC AS protein,
    COALESCE(SUM(mi.carbs), 0)::NUMERIC AS carbs,
    COALESCE(SUM(mi.sugars), 0)::NUMERIC AS sugars,
    COALESCE(
      SUM(
        mi.sugars * CASE mi.sugar_source
          WHEN 'natural' THEN 0
          WHEN 'mixed' THEN 0.5
          ELSE 1
        END
      ),
      0
    )::NUMERIC AS added_sugars,
    COALESCE(SUM(mi.fat), 0)::NUMERIC AS fat,
    COALESCE(SUM(mi.saturated_fat), 0)::NUMERIC AS saturated_fat,
    COALESCE(SUM(mi.fiber), 0)::NUMERIC AS fiber,
    COALESCE(SUM(mi.salt), 0)::NUMERIC AS salt
  FROM public.meals m
  INNER JOIN public.meal_items mi ON mi.meal_id = m.id
  WHERE m.profile_id = p_profile_id
    AND m.local_date BETWEEN p_start_date AND p_end_date
  GROUP BY m.local_date
  HAVING COUNT(mi.id) > 0
  ORDER BY m.local_date ASC;
$$;

-- 4. RPC search_past_meal_items : inclut désormais sugar_source
-- (même logique de déduplication filtrée strictement par profile_id)
DROP FUNCTION IF EXISTS public.search_past_meal_items(UUID, TEXT, INT);

CREATE OR REPLACE FUNCTION public.search_past_meal_items(
  p_profile_id UUID,
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  meal_id UUID,
  meal_title TEXT,
  local_date DATE,
  consumed_at TIMESTAMPTZ,
  food_id UUID,
  recipe_id UUID,
  name TEXT,
  food_type TEXT,
  quantity NUMERIC,
  unit TEXT,
  is_exact BOOLEAN,
  sugar_source TEXT,
  protein NUMERIC,
  calories NUMERIC,
  carbs NUMERIC,
  sugars NUMERIC,
  fat NUMERIC,
  saturated_fat NUMERIC,
  fiber NUMERIC,
  salt NUMERIC
)
LANGUAGE sql
STABLE
AS $$
  WITH deduped AS (
    SELECT DISTINCT ON (
      LOWER(TRIM(mi.name)),
      mi.unit,
      ROUND(mi.calories::numeric, 1),
      ROUND(mi.protein::numeric, 1)
    )
      mi.id,
      mi.meal_id,
      m.title AS meal_title,
      m.local_date,
      m.consumed_at,
      mi.food_id,
      mi.recipe_id,
      mi.name,
      mi.food_type,
      mi.quantity,
      mi.unit,
      mi.is_exact,
      mi.sugar_source,
      mi.protein,
      mi.calories,
      mi.carbs,
      mi.sugars,
      mi.fat,
      mi.saturated_fat,
      mi.fiber,
      mi.salt
    FROM public.meal_items mi
    INNER JOIN public.meals m ON m.id = mi.meal_id
    WHERE m.profile_id = p_profile_id
      AND (
        COALESCE(TRIM(p_query), '') = ''
        OR mi.name ILIKE '%' || TRIM(p_query) || '%'
      )
    ORDER BY
      LOWER(TRIM(mi.name)),
      mi.unit,
      ROUND(mi.calories::numeric, 1),
      ROUND(mi.protein::numeric, 1),
      m.consumed_at DESC,
      mi.id DESC
  )
  SELECT *
  FROM deduped
  ORDER BY consumed_at DESC, id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
$$;

GRANT EXECUTE ON FUNCTION public.get_daily_macros(UUID, DATE, DATE) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_past_meal_items(UUID, TEXT, INT) TO anon, authenticated;
