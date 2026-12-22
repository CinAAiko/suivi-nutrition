-- =============================================================================
-- Migration non destructive : macro_targets + RPC get_daily_macros (Module 3)
-- Exécuter dans le SQL Editor de Supabase sur une base déjà existante
-- =============================================================================

-- 1. Colonne macro_targets sur profiles (si pas déjà présente)
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS macro_targets JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. RPC get_daily_macros : agrège les 8 macronutriments par jour local
-- (exclut les repas vides sans meal_items)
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

GRANT EXECUTE ON FUNCTION public.get_daily_macros(UUID, DATE, DATE) TO anon, authenticated;
