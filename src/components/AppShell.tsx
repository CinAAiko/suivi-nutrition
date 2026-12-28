'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Flame, Menu, RefreshCw, TrendingUp, User, Utensils } from 'lucide-react';
import type {
  ActiveModule,
  DailyCalorieRow,
  DraftMealItem,
  DraftRecipeItem,
  Food,
  FoodUpdateOptions,
  MacroTargetsConfig,
  MealWithItems,
  NormalizedManualDraft,
  NutritionTab,
  Profile,
  QuestDaySetting,
  RecipeWithItems,
  TrendsTab,
  WeightLog,
  QuestTab,
} from '@/types';
import { STORAGE_KEYS } from '@/lib/constants';
import { getTodayLocalDate } from '@/lib/dates';
import {
  addWeightLog,
  copyMeal,
  createFood,
  createMeal,
  createRecipe,
  deleteFood,
  deleteMeal,
  deleteRecipe,
  duplicateRecipe,
  getDailyCalories,
  getFoods,
  getMeals,
  getProfiles,
  getQuestDaySettings,
  getRecipes,
  getWeightLogs,
  setQuestDayIgnored,
  updateFoodWithOptions,
  updateMeal,
  updateProfile,
  updateProfileMacroTargets,
  updateRecipe,
  type FoodInput,
  type MealInput,
  type MealItemInput,
  type RecipeInput,
  type RecipeItemInput,
} from '@/lib/dataStore';
import { extractMacros, generateClientId } from '@/lib/nutrition';
import { computeQuestState } from '@/lib/quest';
import { supabaseConfigError } from '@/lib/supabase';

function formatReadableError(err: unknown): string {
  if (!err) return 'Erreur inconnue.';
  if (err instanceof Error) return err.message;
  if (typeof err === 'object') {
    const e = err as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof e.code === 'string' && e.code) parts.push(`[${e.code}]`);
    if (typeof e.message === 'string' && e.message) parts.push(e.message);
    if (typeof e.details === 'string' && e.details) parts.push(`(${e.details})`);
    if (typeof e.hint === 'string' && e.hint) parts.push(`— ${e.hint}`);
    if (parts.length > 0) return parts.join(' ');
  }
  return String(err);
}
import { NavigationDrawer } from './NavigationDrawer';
import { BottomNav } from './BottomNav';
import { ToastBanner, type ToastState } from './ToastBanner';
import { MealComposerTab } from './nutrition/MealComposerTab';
import { DailySummaryTab } from './nutrition/DailySummaryTab';
import { FoodsTab } from './nutrition/FoodsTab';
import { RecipesTab, type RecipePrefillDraft } from './nutrition/RecipesTab';
import { MealHistoryTab } from './nutrition/MealHistoryTab';
import { QuestOverviewTab } from './quest/QuestOverviewTab';
import { MilestonesTab } from './quest/MilestonesTab';
import { QuestHistoryTab } from './quest/QuestHistoryTab';
import { QuestSettingsTab } from './quest/QuestSettingsTab';
import {
  TrendsModule,
  type CachedProfileTrends,
} from './trends/TrendsModule';

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeModule, setActiveModule] = useState<ActiveModule>('nutrition');
  const [nutritionTab, setNutritionTab] = useState<NutritionTab>('composer');
  const [questTab, setQuestTab] = useState<QuestTab>('quest');
  const [trendsTab, setTrendsTab] = useState<TrendsTab>('deficit');
  const [trendsDataVersion, setTrendsDataVersion] = useState(0);
  const trendsCacheRef = useRef<Map<string, CachedProfileTrends>>(new Map());

  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);
  const [refreshingQuest, setRefreshingQuest] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');

  // Shared state
  const [foods, setFoods] = useState<Food[]>([]);
  const [recipes, setRecipes] = useState<RecipeWithItems[]>([]);

  // Per-profile state
  const [meals, setMeals] = useState<MealWithItems[]>([]);
  const [dailyCalories, setDailyCalories] = useState<DailyCalorieRow[]>([]);
  const [daySettings, setDaySettings] = useState<QuestDaySetting[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);

  // Cross-tab drafts & handoffs
  const [draftItems, setDraftItems] = useState<DraftMealItem[]>([]);
  const [preselectedFoodId, setPreselectedFoodId] = useState<string | null>(
    null,
  );
  const [preselectedRecipeId, setPreselectedRecipeId] = useState<string | null>(
    null,
  );
  const [prefilledManualDraft, setPrefilledManualDraft] =
    useState<NormalizedManualDraft | null>(null);
  const [recipePrefill, setRecipePrefill] = useState<RecipePrefillDraft | null>(
    null,
  );
  const [preselectedComposerDate, setPreselectedComposerDate] = useState<
    string | null
  >(null);
  const [mealsRevision, setMealsRevision] = useState(0);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = setTimeout(() => setToast(null), 2600);
    },
    [],
  );

  // Initial load: profiles + shared foods/recipes
  const runInit = useCallback(async () => {
    setLoading(true);
    setInitError(null);
    if (supabaseConfigError) {
      console.error('[Suivi] Config error:', supabaseConfigError);
      setInitError(supabaseConfigError);
      setLoading(false);
      return;
    }
    try {
      const [loadedProfiles, loadedFoods, loadedRecipes] = await Promise.all([
        getProfiles(),
        getFoods(),
        getRecipes(),
      ]);
      if (loadedProfiles.length === 0) {
        const msg =
          'La table profiles est vide. Exécutez supabase/schema.sql dans le SQL Editor de Supabase pour créer les 2 profils famille.';
        console.error('[Suivi] Init error:', msg);
        setInitError(msg);
        return;
      }
      setProfiles(loadedProfiles);
      setFoods(loadedFoods);
      setRecipes(loadedRecipes);

      const storedId =
        typeof window !== 'undefined' &&
        typeof window.localStorage?.getItem === 'function'
          ? window.localStorage.getItem(STORAGE_KEYS.activeProfileId)
          : null;
      const matched = loadedProfiles.find((p) => p.id === storedId);
      setActiveProfileId(matched?.id ?? loadedProfiles[0]?.id ?? '');
    } catch (err) {
      console.error('[Suivi] Init error:', err);
      setInitError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runInit();
  }, [runInit]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId],
  );

  const loadProfileData = useCallback(
    async (profile: Profile) => {
      const today = getTodayLocalDate();
      const startDate =
        profile.start_date && profile.start_date <= today
          ? profile.start_date
          : today;

      const [loadedMeals, loadedDaily, loadedSettings, loadedWeights] =
        await Promise.all([
          getMeals(profile.id),
          getDailyCalories(profile.id, startDate, today),
          getQuestDaySettings(profile.id),
          getWeightLogs(profile.id),
        ]);
      setMeals(loadedMeals);
      setMealsRevision((prev) => prev + 1);
      setDailyCalories(loadedDaily);
      setDaySettings(loadedSettings);
      setWeightLogs(loadedWeights);
    },
    [],
  );

  // Load profile-scoped data whenever activeProfile changes
  useEffect(() => {
    if (!activeProfile) return;
    loadProfileData(activeProfile).catch((err) => {
      console.error('[Suivi] Profile load error:', err);
      notify(
        `Erreur de chargement du profil : ${formatReadableError(err)}`,
        'error',
      );
    });
  }, [activeProfile, loadProfileData, notify]);

  const handleSelectProfile = (id: string) => {
    setActiveProfileId(id);
    setDraftItems([]);
    if (
      typeof window !== 'undefined' &&
      typeof window.localStorage?.setItem === 'function'
    ) {
      window.localStorage.setItem(STORAGE_KEYS.activeProfileId, id);
    }
    const chosen = profiles.find((p) => p.id === id);
    if (chosen) notify(`Profil actif : ${chosen.name}`, 'success');
  };

  const refreshQuestData = useCallback(async () => {
    if (!activeProfile) return;
    setRefreshingQuest(true);
    try {
      await loadProfileData(activeProfile);
    } finally {
      setRefreshingQuest(false);
    }
  }, [activeProfile, loadProfileData]);

  // Computed quest state
  const todayLocalDate = getTodayLocalDate();
  const questState = useMemo(() => {
    if (!activeProfile) return null;
    return computeQuestState({
      profile: activeProfile,
      dailyCalories,
      daySettings,
      weightLogs,
      todayLocalDate,
    });
  }, [activeProfile, dailyCalories, daySettings, weightLogs, todayLocalDate]);

  const todayMeals = useMemo(
    () => meals.filter((m) => m.local_date === todayLocalDate),
    [meals, todayLocalDate],
  );

  // =========================================================================
  // Shared Food & Recipe handlers
  // =========================================================================

  const handleCreateFood = async (input: FoodInput): Promise<Food> => {
    const created = await createFood(input);
    setFoods((prev) =>
      [...prev, created].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    );
    return created;
  };

  const handleUpdateFood = async (
    id: string,
    patch: FoodInput,
    options?: FoodUpdateOptions,
  ) => {
    const { food: updated, updatedCount, skippedCount } =
      await updateFoodWithOptions(id, patch, options);
    setFoods((prev) =>
      prev
        .map((f) => (f.id === id ? updated : f))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    );

    if (options?.updateRecipeItems) {
      const refreshedRecipes = await getRecipes();
      setRecipes(refreshedRecipes);
    }
    if (options?.updateProfileMealItems && activeProfile) {
      await loadProfileData(activeProfile);
      setTrendsDataVersion((v) => v + 1);
    }

    if (options?.updateProfileMealItems || options?.updateRecipeItems) {
      const parts = [
        'Aliment mis à jour',
        `${updatedCount} ligne${updatedCount > 1 ? 's' : ''} recalculée${updatedCount > 1 ? 's' : ''}`,
      ];
      if (skippedCount > 0) {
        parts.push(
          `${skippedCount} ignorée${skippedCount > 1 ? 's' : ''} (unité incompatible)`,
        );
      }
      notify(parts.join(' · '), 'success');
    } else {
      notify('Aliment mis à jour dans le catalogue partagé.', 'success');
    }
  };

  const handleDeleteFood = async (id: string) => {
    await deleteFood(id);
    setFoods((prev) => prev.filter((f) => f.id !== id));
  };

  const handleCreateRecipe = async (
    recipe: RecipeInput,
    items: RecipeItemInput[],
  ) => {
    const created = await createRecipe(recipe, items);
    setRecipes((prev) => [created, ...prev]);
  };

  const handleUpdateRecipe = async (
    recipeId: string,
    recipe: RecipeInput,
    items: RecipeItemInput[],
  ) => {
    const updated = await updateRecipe(recipeId, recipe, items);
    setRecipes((prev) => prev.map((r) => (r.id === recipeId ? updated : r)));
  };

  const handleDuplicateRecipe = async (source: RecipeWithItems) => {
    const dup = await duplicateRecipe(source);
    setRecipes((prev) => [dup, ...prev]);
    notify(`Recette « ${dup.name} » créée.`, 'success');
  };

  const handleDeleteRecipe = async (recipeId: string) => {
    await deleteRecipe(recipeId);
    setRecipes((prev) => prev.filter((r) => r.id !== recipeId));
  };

  // =========================================================================
  // Profile Meal handlers
  // =========================================================================

  const handleSaveMeal = async (meal: MealInput, items: MealItemInput[]) => {
    if (!activeProfile) return;
    await createMeal(activeProfile.id, meal, items);
    await loadProfileData(activeProfile);
    setTrendsDataVersion((v) => v + 1);
  };

  const handleUpdateMeal = async (
    mealId: string,
    meal: MealInput,
    items: MealItemInput[],
  ) => {
    if (!activeProfile) return;
    await updateMeal(mealId, meal, items);
    await loadProfileData(activeProfile);
    setTrendsDataVersion((v) => v + 1);
  };

  const handleDeleteMeal = async (mealId: string) => {
    if (!activeProfile) return;
    await deleteMeal(mealId);
    await loadProfileData(activeProfile);
    setTrendsDataVersion((v) => v + 1);
  };

  const handleCopyMeal = async (
    sourceMeal: MealWithItems,
    localDate: string,
    consumedAt: string,
  ) => {
    if (!activeProfile) return;
    await copyMeal(activeProfile.id, sourceMeal, localDate, consumedAt);
    await loadProfileData(activeProfile);
    setTrendsDataVersion((v) => v + 1);
  };

  // =========================================================================
  // Quest handlers
  // =========================================================================

  const handleToggleDayIgnored = async (
    localDate: string,
    isIgnored: boolean,
    reason: string | null = null,
  ) => {
    if (!activeProfile) return;
    const saved = await setQuestDayIgnored(
      activeProfile.id,
      localDate,
      isIgnored,
      reason,
    );
    setDaySettings((prev) => {
      const rest = prev.filter((s) => s.local_date !== localDate);
      return [...rest, saved];
    });
    setTrendsDataVersion((v) => v + 1);
  };

  const handleSaveProfile = async (
    patch: Partial<Omit<Profile, 'id' | 'created_at'>>,
  ) => {
    if (!activeProfile) return;
    const updated = await updateProfile(activeProfile.id, patch);
    setProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
    await loadProfileData(updated);
    setTrendsDataVersion((v) => v + 1);
  };

  const handleSaveMacroTargets = async (config: MacroTargetsConfig) => {
    if (!activeProfile) return;
    const updated = await updateProfileMacroTargets(activeProfile.id, config);
    setProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
    setTrendsDataVersion((v) => v + 1);
  };

  const handleAddMealForDate = (localDate: string) => {
    setPreselectedComposerDate(localDate);
    setActiveModule('nutrition');
    setNutritionTab('composer');
  };

  const handleAddWeightLog = async (weightKg: number, localDate?: string) => {
    if (!activeProfile) return;
    const { log, profile: updated } = await addWeightLog(
      activeProfile.id,
      weightKg,
      localDate,
    );
    setProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
    setWeightLogs((prev) => [log, ...prev]);
    await loadProfileData(updated);
    setTrendsDataVersion((v) => v + 1);
  };

  const handleDataRestored = async () => {
    const [loadedProfiles, loadedFoods, loadedRecipes] = await Promise.all([
      getProfiles(),
      getFoods(),
      getRecipes(),
    ]);
    setProfiles(loadedProfiles);
    setFoods(loadedFoods);
    setRecipes(loadedRecipes);
    trendsCacheRef.current.clear();
    setTrendsDataVersion((v) => v + 1);
    const nextProfile =
      loadedProfiles.find((p) => p.id === activeProfileId) ??
      loadedProfiles[0] ??
      null;
    if (nextProfile) {
      setActiveProfileId(nextProfile.id);
      await loadProfileData(nextProfile);
    }
  };

  const handleCopyItemToManual = (draft: NormalizedManualDraft) => {
    setPrefilledManualDraft(draft);
    setActiveModule('nutrition');
    setNutritionTab('composer');
  };

  // Cross-tab handoffs
  const handleSaveDraftMealAsRecipe = (
    items: DraftMealItem[],
    suggestedName?: string,
  ) => {
    const converted: DraftRecipeItem[] = items.map((it) => {
      const macros = extractMacros(it);
      return {
        clientId: generateClientId(),
        food_id: it.food_id,
        source_type: it.food_id ? 'catalog' : 'manual',
        name: it.name,
        food_type: it.food_type,
        quantity: it.quantity,
        unit: it.unit,
        is_exact: it.is_exact,
        sugar_source: it.sugar_source,
        ...macros,
        baseQuantity: it.baseQuantity,
        baseMacros: it.baseMacros,
      };
    });
    setRecipePrefill({ name: suggestedName ?? '', items: converted });
    setActiveModule('nutrition');
    setNutritionTab('recipes');
  };

  const handleSaveHistoryAsRecipe = (
    items: DraftRecipeItem[],
    suggestedName?: string,
  ) => {
    setRecipePrefill({ name: suggestedName ?? '', items });
    setActiveModule('nutrition');
    setNutritionTab('recipes');
  };

  const handleUseFoodInMeal = (foodId: string) => {
    setPreselectedFoodId(foodId);
    setActiveModule('nutrition');
    setNutritionTab('composer');
  };

  const handleUseRecipeInMeal = (recipeId: string) => {
    setPreselectedRecipeId(recipeId);
    setActiveModule('nutrition');
    setNutritionTab('composer');
  };

  const handleLoadItemsIntoComposer = (items: DraftMealItem[]) => {
    setDraftItems((prev) => [...prev, ...items]);
    setActiveModule('nutrition');
    setNutritionTab('composer');
    notify('Éléments chargés dans Repas & Aliments.', 'success');
  };

  if (initError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] p-5 text-[var(--text-primary)]">
        <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-500/40 bg-[var(--bg-card)] p-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-[var(--text-primary)]">
                Erreur de connexion Supabase
              </h1>
              <p className="text-[11px] text-[var(--text-secondary)]">
                L&apos;application n&apos;a pas pu charger vos données.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[11px] leading-relaxed text-red-700 dark:text-red-300 break-words">
            {initError}
          </div>

          <ul className="space-y-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <li>
              • Vérifiez que <code className="text-zinc-800 dark:text-zinc-200">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{' '}
              est bien la clé publique (<code className="text-zinc-800 dark:text-zinc-200">sb_publishable_...</code>{' '}
              ou <code className="text-zinc-800 dark:text-zinc-200">anon</code> legacy), et non une clé secrète (
              <code className="text-zinc-800 dark:text-zinc-200">sb_secret_...</code>).
            </li>
            <li>
              • Exécutez <code className="text-zinc-800 dark:text-zinc-200">supabase/schema.sql</code> dans le SQL
              Editor de Supabase (ou <code className="text-zinc-800 dark:text-zinc-200">supabase/migrations/20261220_update_rpcs.sql</code>{' '}
              si les tables existent déjà).
            </li>
            <li>
              • Après toute modification de <code className="text-zinc-800 dark:text-zinc-200">.env.local</code>,
              redémarrez <code className="text-zinc-800 dark:text-zinc-200">npm run dev</code>.
            </li>
          </ul>

          <button
            type="button"
            onClick={() => void runInit()}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#10b981] py-2.5 text-xs font-bold text-black transition active:scale-[0.99]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (loading || !activeProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-app)] text-xs text-[var(--text-secondary)]">
        Initialisation...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)]">
      <ToastBanner toast={toast} />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[#f4f4f5]/85 dark:bg-[#09090b]/85 px-3 py-2.5 backdrop-blur-md safe-pt">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Ouvrir le menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-800 transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95 dark:text-zinc-200"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex min-w-0 items-center gap-1.5">
            {activeModule === 'nutrition' ? (
              <Utensils className="h-4 w-4 shrink-0 text-emerald-700 dark:text-[#10b981]" />
            ) : activeModule === 'quest' ? (
              <Flame className="h-4 w-4 shrink-0 text-orange-600 dark:text-[#f97316]" />
            ) : (
              <TrendingUp className="h-4 w-4 shrink-0 text-sky-700 dark:text-[#38bdf8]" />
            )}
            <h1 className="truncate text-sm font-bold text-[var(--text-primary)]">
              {activeModule === 'nutrition'
                ? 'Suivi Alimentaire'
                : activeModule === 'quest'
                  ? 'Quête Déficit & Poids'
                  : 'Tendances & Statistiques'}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex max-w-[110px] items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[10px] font-medium text-zinc-700 dark:text-zinc-300"
          >
            <User className="h-3 w-3 shrink-0 text-[var(--text-secondary)]" />
            <span className="truncate">{activeProfile.name}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-md px-3.5 pb-28 pt-4">
        {activeModule === 'nutrition' && (
          <>
            {nutritionTab === 'composer' && (
              <MealComposerTab
                profileId={activeProfile.id}
                foods={foods}
                recipes={recipes}
                meals={meals}
                draftItems={draftItems}
                setDraftItems={setDraftItems}
                todayCaloriesSummary={
                  questState
                    ? {
                        ingested: questState.todayEntry.ingested_calories,
                        baseline: questState.todayEntry.baseline_calories || null,
                      }
                    : undefined
                }
                preselectedFoodId={preselectedFoodId}
                onClearPreselectedFood={() => setPreselectedFoodId(null)}
                preselectedRecipeId={preselectedRecipeId}
                onClearPreselectedRecipe={() => setPreselectedRecipeId(null)}
                prefilledManualDraft={prefilledManualDraft}
                onClearPrefilledManualDraft={() => setPrefilledManualDraft(null)}
                preselectedDate={preselectedComposerDate}
                onClearPreselectedDate={() => setPreselectedComposerDate(null)}
                onCreateFood={handleCreateFood}
                onUpdateFood={handleUpdateFood}
                onDeleteFood={handleDeleteFood}
                onSaveMeal={handleSaveMeal}
                onOpenFoodsTab={() => setNutritionTab('foods')}
                onOpenRecipesTab={() => setNutritionTab('recipes')}
                onSaveAsRecipe={handleSaveDraftMealAsRecipe}
                onNotify={notify}
              />
            )}

            {nutritionTab === 'summary' && (
              <DailySummaryTab
                profile={activeProfile}
                weightLogs={weightLogs}
                foods={foods}
                recipes={recipes}
                mealsRevision={mealsRevision}
                onSaveMacroTargets={handleSaveMacroTargets}
                onUpdateMeal={handleUpdateMeal}
                onDeleteMeal={handleDeleteMeal}
                onAddMealForDate={handleAddMealForDate}
                onOpenQuestSettings={() => {
                  setActiveModule('quest');
                  setQuestTab('settings');
                }}
                onNotify={notify}
              />
            )}

            {nutritionTab === 'foods' && (
              <FoodsTab
                profileId={activeProfile.id}
                foods={foods}
                onCreateFood={handleCreateFood}
                onUpdateFood={handleUpdateFood}
                onDeleteFood={handleDeleteFood}
                onUseFoodInMeal={handleUseFoodInMeal}
                onNotify={notify}
              />
            )}

            {nutritionTab === 'recipes' && (
              <RecipesTab
                profileId={activeProfile.id}
                foods={foods}
                recipes={recipes}
                meals={meals}
                prefill={recipePrefill}
                onClearPrefill={() => setRecipePrefill(null)}
                onCreateRecipe={handleCreateRecipe}
                onUpdateRecipe={handleUpdateRecipe}
                onDuplicateRecipe={handleDuplicateRecipe}
                onDeleteRecipe={handleDeleteRecipe}
                onUseRecipeInMeal={handleUseRecipeInMeal}
                onNotify={notify}
              />
            )}

            {nutritionTab === 'history' && (
              <MealHistoryTab
                profileId={activeProfile.id}
                foods={foods}
                recipes={recipes}
                meals={meals}
                onCopyMeal={handleCopyMeal}
                onLoadMealIntoComposer={handleLoadItemsIntoComposer}
                onCopyItemToManual={handleCopyItemToManual}
                onSaveAsRecipe={handleSaveHistoryAsRecipe}
                onAddFoodToCatalog={handleCreateFood}
                onUpdateMeal={handleUpdateMeal}
                onDeleteMeal={handleDeleteMeal}
                onNotify={notify}
              />
            )}
          </>
        )}

        {activeModule === 'quest' && questState && (
          <>
            {questTab === 'quest' && (
              <QuestOverviewTab
                questState={questState}
                todayMeals={todayMeals}
                onRefresh={refreshQuestData}
                onToggleIgnoreToday={(ignore) =>
                  handleToggleDayIgnored(todayLocalDate, ignore, null)
                }
                onOpenSettings={() => setQuestTab('settings')}
                onOpenComposer={() => {
                  setActiveModule('nutrition');
                  setNutritionTab('composer');
                }}
                refreshing={refreshingQuest}
              />
            )}

            {questTab === 'milestones' && (
              <MilestonesTab
                questState={questState}
                onOpenSettings={() => setQuestTab('settings')}
              />
            )}

            {questTab === 'history' && (
              <QuestHistoryTab
                questState={questState}
                onToggleDayIgnored={handleToggleDayIgnored}
              />
            )}

            {questTab === 'settings' && (
              <QuestSettingsTab
                profile={activeProfile}
                weightLogs={weightLogs}
                onSaveProfile={handleSaveProfile}
                onAddWeightLog={handleAddWeightLog}
                onRecalculateAll={refreshQuestData}
                onDataRestored={handleDataRestored}
                onNotify={notify}
              />
            )}
          </>
        )}
        {activeModule === 'trends' && (
          <TrendsModule
            profile={activeProfile}
            activeTab={trendsTab}
            weightLogs={weightLogs}
            daySettings={daySettings}
            cacheRef={trendsCacheRef}
            dataVersion={trendsDataVersion}
            onRefreshProfileData={refreshQuestData}
            onOpenQuestSettings={() => {
              setActiveModule('quest');
              setQuestTab('settings');
            }}
            onNotify={notify}
          />
        )}
      </main>

      <BottomNav
        activeModule={activeModule}
        nutritionTab={nutritionTab}
        onSelectNutritionTab={setNutritionTab}
        questTab={questTab}
        onSelectQuestTab={setQuestTab}
        trendsTab={trendsTab}
        onSelectTrendsTab={setTrendsTab}
      />

      <NavigationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        profiles={profiles}
        activeProfileId={activeProfile.id}
        onSelectProfile={handleSelectProfile}
        activeModule={activeModule}
        onSelectModule={setActiveModule}
      />
    </div>
  );
}
