-- =============================================================================
-- Migration non destructive : mise à jour des 2 fonctions RPC SQL
-- Exécuter dans le SQL Editor de Supabase sur une base déjà existante
-- (aucune table ni donnée n'est supprimée)
-- =============================================================================

-- RPC 1 : ajout de la colonne has_estimation
DROP FUNCTION IF EXISTS public.get_daily_calories(UUID, DATE, DATE);

CREATE OR REPLACE FUNCTION public.get_daily_calories(
  p_profile_id UUID,
  p_start_date DATE,
  p_end_date DATE
)
RETURNS TABLE (
  local_date DATE,
  total_calories NUMERIC,
  meal_count INT,
  has_estimation BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    m.local_date,
    COALESCE(SUM(mi.calories), 0)::NUMERIC AS total_calories,
    COUNT(DISTINCT m.id)::INT AS meal_count,
    BOOL_OR((NOT m.is_exact) OR (NOT mi.is_exact)) AS has_estimation
  FROM public.meals m
  INNER JOIN public.meal_items mi ON mi.meal_id = m.id
  WHERE m.profile_id = p_profile_id
    AND m.local_date >= p_start_date
    AND m.local_date <= p_end_date
  GROUP BY m.local_date
  HAVING COUNT(mi.id) > 0
  ORDER BY m.local_date ASC;
$$;

-- RPC 2 : déduplication par (LOWER(TRIM(name)), unit, ROUND(calories, 1), ROUND(protein, 1))
-- en conservant strictement le filtre profile_id et la date la plus récente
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

-- Droits SQL explicites requis par les projets Supabase récents (avant évaluation RLS)
GRANT USAGE ON SCHEMA public TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.profiles,
  public.foods,
  public.recipes,
  public.recipe_items,
  public.meals,
  public.meal_items,
  public.weight_logs,
  public.quest_day_settings
TO anon, authenticated;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_daily_calories(UUID, DATE, DATE) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_past_meal_items(UUID, TEXT, INT) TO anon, authenticated;
