-- Migration non destructive : ajout de la portion par défaut optionnelle sur public.foods
ALTER TABLE public.foods
  ADD COLUMN IF NOT EXISTS default_quantity NUMERIC CHECK (default_quantity IS NULL OR default_quantity > 0),
  ADD COLUMN IF NOT EXISTS default_label TEXT;
