-- =============================================================================
-- Suivi Nutrition & Quête Déficit/Poids (PWA Famille — 2 profils)
-- Schéma SQL complet prêt à exécuter dans le SQL Editor de Supabase
--
-- Règles strictes :
-- - Aucune table ni donnée de compléments alimentaires
-- - Uniquement les 8 macronutriments (Protéines, Calories, Glucides, Sucres,
--   Lipides, Saturés, Fibres, Sel)
-- - Aucun aliment ni aucune recette pré-remplis (tables foods & recipes vides)
-- - Seed minimal limité à 2 profils génériques éditables
-- =============================================================================

-- Extension pour gen_random_uuid() (déjà active par défaut sur Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. TABLES
-- -----------------------------------------------------------------------------

-- Profils indépendants (2 profils famille)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sex TEXT CHECK (sex IN ('male', 'female')),
  height_cm NUMERIC,
  birth_date DATE,
  current_weight_kg NUMERIC,
  activity_factor NUMERIC NOT NULL DEFAULT 1.2,
  start_weight_kg NUMERIC,
  target_weight_kg NUMERIC,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  macro_targets JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Catalogue d'aliments PARTAGÉ entre les 2 profils (sans profile_id)
CREATE TABLE IF NOT EXISTS public.foods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  food_type TEXT NOT NULL DEFAULT 'solid' CHECK (food_type IN ('solid', 'drink')),
  categories TEXT[] NOT NULL DEFAULT '{}',
  ref_basis TEXT NOT NULL DEFAULT 'per_100' CHECK (ref_basis IN ('per_100', 'per_unit')),
  sugar_source TEXT NOT NULL DEFAULT 'added' CHECK (sugar_source IN ('natural', 'mixed', 'added')),
  default_quantity NUMERIC CHECK (default_quantity IS NULL OR default_quantity > 0),
  default_label TEXT,
  protein NUMERIC NOT NULL DEFAULT 0,
  calories NUMERIC NOT NULL DEFAULT 0,
  carbs NUMERIC NOT NULL DEFAULT 0,
  sugars NUMERIC NOT NULL DEFAULT 0,
  fat NUMERIC NOT NULL DEFAULT 0,
  saturated_fat NUMERIC NOT NULL DEFAULT 0,
  fiber NUMERIC NOT NULL DEFAULT 0,
  salt NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Recettes composées PARTAGÉES entre les 2 profils (sans profile_id)
CREATE TABLE IF NOT EXISTS public.recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  categories TEXT[] NOT NULL DEFAULT '{}',
  servings NUMERIC NOT NULL DEFAULT 1 CHECK (servings > 0),
  total_weight_g NUMERIC,
  is_liquid BOOLEAN NOT NULL DEFAULT false,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ingrédients d'une recette (figés au moment de l'ajout dans la recette)
CREATE TABLE IF NOT EXISTS public.recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  food_id UUID REFERENCES public.foods(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('catalog', 'history', 'manual')),
  name TEXT NOT NULL,
  food_type TEXT NOT NULL DEFAULT 'solid' CHECK (food_type IN ('solid', 'drink')),
  quantity NUMERIC NOT NULL,
  unit TEXT NOT NULL,
  is_exact BOOLEAN NOT NULL DEFAULT true,
  sugar_source TEXT NOT NULL DEFAULT 'added' CHECK (sugar_source IN ('natural', 'mixed', 'added')),
  protein NUMERIC NOT NULL DEFAULT 0,
  calories NUMERIC NOT NULL DEFAULT 0,
  carbs NUMERIC NOT NULL DEFAULT 0,
  sugars NUMERIC NOT NULL DEFAULT 0,
  fat NUMERIC NOT NULL DEFAULT 0,
  saturated_fat NUMERIC NOT NULL DEFAULT 0,
  fiber NUMERIC NOT NULL DEFAULT 0,
  salt NUMERIC NOT NULL DEFAULT 0
);

-- Repas enregistrés (séparés par profile_id, avec local_date anti-décalage UTC)
CREATE TABLE IF NOT EXISTS public.meals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT,
  consumed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  local_date DATE NOT NULL,
  is_exact BOOLEAN NOT NULL DEFAULT true,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Aliments / recettes consommés dans un repas (macros figées dans l'historique)
CREATE TABLE IF NOT EXISTS public.meal_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meal_id UUID NOT NULL REFERENCES public.meals(id) ON DELETE CASCADE,
  food_id UUID REFERENCES public.foods(id) ON DELETE SET NULL,
  recipe_id UUID REFERENCES public.recipes(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  food_type TEXT NOT NULL DEFAULT 'solid' CHECK (food_type IN ('solid', 'drink')),
  quantity NUMERIC NOT NULL,
  unit TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'unité', 'portion')),
  is_exact BOOLEAN NOT NULL DEFAULT true,
  sugar_source TEXT NOT NULL DEFAULT 'added' CHECK (sugar_source IN ('natural', 'mixed', 'added')),
  protein NUMERIC NOT NULL DEFAULT 0,
  calories NUMERIC NOT NULL DEFAULT 0,
  carbs NUMERIC NOT NULL DEFAULT 0,
  sugars NUMERIC NOT NULL DEFAULT 0,
  fat NUMERIC NOT NULL DEFAULT 0,
  saturated_fat NUMERIC NOT NULL DEFAULT 0,
  fiber NUMERIC NOT NULL DEFAULT 0,
  salt NUMERIC NOT NULL DEFAULT 0
);

-- Journal des pesées manuelles (séparé par profile_id)
CREATE TABLE IF NOT EXISTS public.weight_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  weight_kg NUMERIC NOT NULL,
  local_date DATE NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Surcharges manuelles des jours de la Quête (compter / ignorer)
CREATE TABLE IF NOT EXISTS public.quest_day_settings (
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  local_date DATE NOT NULL,
  is_ignored BOOLEAN NOT NULL DEFAULT true,
  reason TEXT,
  PRIMARY KEY (profile_id, local_date)
);

-- -----------------------------------------------------------------------------
-- 2. INDEX
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_meals_profile_local_date
  ON public.meals(profile_id, local_date DESC);

CREATE INDEX IF NOT EXISTS idx_meal_items_meal_id
  ON public.meal_items(meal_id);

CREATE INDEX IF NOT EXISTS idx_recipe_items_recipe_id
  ON public.recipe_items(recipe_id);

CREATE INDEX IF NOT EXISTS idx_weight_logs_profile_local_date
  ON public.weight_logs(profile_id, local_date DESC);

-- -----------------------------------------------------------------------------
-- 3. FONCTIONS RPC SQL
-- -----------------------------------------------------------------------------

-- RPC 1 : Totaux caloriques journaliers pour la Quête (anti-surcharge)
-- Un repas vide (sans aucun meal_items) n'est jamais compté comme un repas valide.
-- Retourne également has_estimation (true si au moins un repas/aliment du jour est estimé).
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

-- RPC 2 : Recherche rapide dans les entrées passées (sélecteur Historique, strictement par profil)
-- Déduplique par (LOWER(TRIM(name)), unit, ROUND(calories, 1), ROUND(protein, 1)) en gardant la date la plus récente.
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

-- RPC 3 : Agrégation journalière des 8 macronutriments + added_sugars dérivé (Module 3 Tendances)
-- Un repas vide (sans aucun meal_items) est strictement exclu.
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

-- -----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (V1 familiale permissive sans Supabase Auth)
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quest_day_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "allow_all_profiles" ON public.profiles;
CREATE POLICY "allow_all_profiles" ON public.profiles FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_foods" ON public.foods;
CREATE POLICY "allow_all_foods" ON public.foods FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_recipes" ON public.recipes;
CREATE POLICY "allow_all_recipes" ON public.recipes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_recipe_items" ON public.recipe_items;
CREATE POLICY "allow_all_recipe_items" ON public.recipe_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_meals" ON public.meals;
CREATE POLICY "allow_all_meals" ON public.meals FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_meal_items" ON public.meal_items;
CREATE POLICY "allow_all_meal_items" ON public.meal_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_weight_logs" ON public.weight_logs;
CREATE POLICY "allow_all_weight_logs" ON public.weight_logs FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "allow_all_quest_day_settings" ON public.quest_day_settings;
CREATE POLICY "allow_all_quest_day_settings" ON public.quest_day_settings FOR ALL USING (true) WITH CHECK (true);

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
GRANT EXECUTE ON FUNCTION public.get_daily_macros(UUID, DATE, DATE) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. SEED MINIMAL (2 profils génériques uniquement — AUCUN aliment ni recette)
-- -----------------------------------------------------------------------------

INSERT INTO public.profiles (name, activity_factor, start_date)
SELECT seed.name, 1.2, CURRENT_DATE
FROM (VALUES ('Profil 1'), ('Profil 2')) AS seed(name)
WHERE NOT EXISTS (SELECT 1 FROM public.profiles);
