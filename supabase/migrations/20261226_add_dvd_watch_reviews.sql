-- =============================================================================
-- Migration incrémentale non destructive : historique re-visionnages,
-- enregistrement multi-membres et rappels de notation sur dvd_watches
-- =============================================================================

ALTER TABLE public.dvd_watches
  ADD COLUMN IF NOT EXISTS logged_by_member_id UUID REFERENCES public.dvd_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS review_prompt_dismissed BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_dvd_watches_member_review
  ON public.dvd_watches (member_id, review_prompt_dismissed);
