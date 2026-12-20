'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Flame, User, Utensils } from 'lucide-react';
import type {
  ActiveModule,
  DailyCalorieRow,
  DraftMealItem,
  DraftRecipeItem,
  Food,
  FoodUpdateOptions,
  MealWithItems,
  NormalizedManualDraft,
  NutritionTab,
  Profile,
  QuestDaySetting,
  RecipeWithItems,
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
  updateRecipe,
  type FoodInput,
  type MealInput,
  type MealItemInput,
  type RecipeInput,
  type RecipeItemInput,
} from '@/lib/dataStore';
import { extractMacros, generateClientId } from '@/lib/nutrition';
import { computeQuestState } from '@/lib/quest';
import { NavigationDrawer } from './NavigationDrawer';
import { BottomNav } from './BottomNav';
import { ToastBanner, type ToastState } from './ToastBanner';
import { MealComposerTab } from './nutrition/MealComposerTab';
import { FoodsTab } from './nutrition/FoodsTab';
import { RecipesTab, type RecipePrefillDraft } from './nutrition/RecipesTab';
import { MealHistoryTab } from './nutrition/MealHistoryTab';
import { QuestOverviewTab } from './quest/QuestOverviewTab';
import { MilestonesTab } from './quest/MilestonesTab';
import { QuestHistoryTab } from './quest/QuestHistoryTab';
import { QuestSettingsTab } from './quest/QuestSettingsTab';

export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeModule, setActiveModule] = useState<ActiveModule>('nutrition');
  const [nutritionTab, setNutritionTab] = useState<NutritionTab>('composer');
  const [questTab, setQuestTab] = useState<QuestTab>('quest');

  const [loading, setLoading] = useState(true);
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
  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [loadedProfiles, loadedFoods, loadedRecipes] = await Promise.all([
          getProfiles(),
          getFoods(),
          getRecipes(),
        ]);
        if (!active) return;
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
      } catch {
        if (active) notify('Erreur de chargement des données.', 'error');
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [notify]);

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
      setDailyCalories(loadedDaily);
      setDaySettings(loadedSettings);
      setWeightLogs(loadedWeights);
    },
    [],
  );

  // Load profile-scoped data whenever activeProfile changes
  useEffect(() => {
    if (!activeProfile) return;
    loadProfileData(activeProfile).catch(() => {
      notify('Erreur de chargement du profil.', 'error');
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
  };

  const handleUpdateMeal = async (
    mealId: string,
    meal: MealInput,
    items: MealItemInput[],
  ) => {
    if (!activeProfile) return;
    await updateMeal(mealId, meal, items);
    await loadProfileData(activeProfile);
  };

  const handleDeleteMeal = async (mealId: string) => {
    if (!activeProfile) return;
    await deleteMeal(mealId);
    await loadProfileData(activeProfile);
  };

  const handleCopyMeal = async (
    sourceMeal: MealWithItems,
    localDate: string,
    consumedAt: string,
  ) => {
    if (!activeProfile) return;
    await copyMeal(activeProfile.id, sourceMeal, localDate, consumedAt);
    await loadProfileData(activeProfile);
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

  if (loading || !activeProfile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs text-zinc-400">
        Initialisation...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <ToastBanner toast={toast} />

      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#27272a]/80 bg-[#09090b]/85 px-3 py-2.5 backdrop-blur-md safe-pt">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1 rounded-2xl border border-[#27272a] bg-[#121216] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition active:scale-95"
          >
            <ChevronLeft className="h-3.5 w-3.5 text-zinc-400" />
            Menu
          </button>

          <div className="flex min-w-0 items-center gap-1.5">
            {activeModule === 'nutrition' ? (
              <Utensils className="h-4 w-4 shrink-0 text-[#10b981]" />
            ) : (
              <Flame className="h-4 w-4 shrink-0 text-[#f97316]" />
            )}
            <h1 className="truncate text-sm font-bold text-white">
              {activeModule === 'nutrition'
                ? 'Suivi Alimentaire'
                : 'Quête Déficit & Poids'}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex max-w-[110px] items-center gap-1 rounded-full border border-[#27272a] bg-[#121216] px-2.5 py-1 text-[10px] font-medium text-zinc-300"
          >
            <User className="h-3 w-3 shrink-0 text-zinc-400" />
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
      </main>

      <BottomNav
        activeModule={activeModule}
        nutritionTab={nutritionTab}
        onSelectNutritionTab={setNutritionTab}
        questTab={questTab}
        onSelectQuestTab={setQuestTab}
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
