'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ClipboardPaste,
  Copy,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Food,
  FoodType,
  FoodUpdateOptions,
  MacroKey,
  RefBasis,
  SugarSource,
} from '@/types';
import { FOOD_CATEGORIES } from '@/lib/constants';
import {
  formatFoodDefaultBadge,
  formatNumber,
  MAX_FOOD_DEFAULT_LABEL_LENGTH,
  normalizeFoodDefaults,
  normalizeSugarSource,
  parseDecimalInput,
} from '@/lib/nutrition';
import { getFoodLinkedCounts, type FoodInput } from '@/lib/dataStore';
import {
  AI_FOOD_JSON_PROMPT,
  parseAiFoodJson,
  type ParsedAiFoodData,
} from '@/lib/aiJson';
import {
  EMPTY_MACRO_STRINGS,
  MacroInputsGrid,
  type MacroInputStrings,
} from '@/components/MacroInputsGrid';
import { SugarSourceSelector } from '@/components/SugarSourceSelector';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface FoodFormSnapshot {
  name: string;
  foodType: FoodType;
  refBasis: RefBasis;
  sugarSource: SugarSource;
  categories: string[];
  defaultQty: string;
  defaultLabel: string;
  macros: MacroInputStrings;
}

interface FoodFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  profileId: string;
  initialFood?: Food | null;
  initialAiData?: ParsedAiFoodData | null;
  duplicateNameSuffix?: boolean;
  onClose: () => void;
  onCreate: (input: FoodInput) => Promise<void>;
  onUpdate?: (
    id: string,
    patch: FoodInput,
    options?: FoodUpdateOptions,
  ) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function FoodFormModal({
  open,
  mode,
  profileId,
  initialFood = null,
  initialAiData = null,
  duplicateNameSuffix = false,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
  onNotify,
}: FoodFormModalProps) {
  const [name, setName] = useState('');
  const [foodType, setFoodType] = useState<FoodType>('solid');
  const [refBasis, setRefBasis] = useState<RefBasis>('per_100');
  const [sugarSource, setSugarSource] = useState<SugarSource>('added');
  const [categories, setCategories] = useState<string[]>([]);
  const [defaultQty, setDefaultQty] = useState('');
  const [defaultLabel, setDefaultLabel] = useState('');
  const [macros, setMacros] = useState<MacroInputStrings>({
    ...EMPTY_MACRO_STRINGS,
  });
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Accordion closed by default in both create and edit modes
  const [showMacrosDetails, setShowMacrosDetails] = useState(false);

  // AI JSON paste undo snapshot + temporary "✓ Rempli" badge
  const [prePasteSnapshot, setPrePasteSnapshot] = useState<FoodFormSnapshot | null>(
    null,
  );
  const [jsonFilledBadge, setJsonFilledBadge] = useState(false);
  const jsonFilledTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Fallback manual JSON paste modal (when Clipboard API is unavailable/denied)
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [pasteError, setPasteError] = useState('');

  // Optional cascade checkboxes (ALWAYS unchecked by default)
  const [linkedMealCount, setLinkedMealCount] = useState(0);
  const [linkedRecipeCount, setLinkedRecipeCount] = useState(0);
  const [cascadeMeals, setCascadeMeals] = useState(false);
  const [cascadeRecipes, setCascadeRecipes] = useState(false);

  const clearJsonFilledBadge = useCallback(() => {
    if (jsonFilledTimerRef.current) {
      clearTimeout(jsonFilledTimerRef.current);
      jsonFilledTimerRef.current = null;
    }
    setJsonFilledBadge(false);
  }, []);

  const triggerJsonFilledBadge = useCallback(() => {
    clearJsonFilledBadge();
    setJsonFilledBadge(true);
    jsonFilledTimerRef.current = setTimeout(() => {
      setJsonFilledBadge(false);
      jsonFilledTimerRef.current = null;
    }, 2500);
  }, [clearJsonFilledBadge]);

  useEffect(() => {
    return () => {
      if (jsonFilledTimerRef.current) {
        clearTimeout(jsonFilledTimerRef.current);
      }
    };
  }, []);

  // Lock background page scroll while modal is open (including Safari iOS overscroll)
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      clearJsonFilledBadge();
      return;
    }
    setConfirmDeleteOpen(false);
    setShowMacrosDetails(false);
    setPrePasteSnapshot(null);
    clearJsonFilledBadge();
    setPasteModalOpen(false);
    setRawPaste('');
    setPasteError('');
    setCascadeMeals(false);
    setCascadeRecipes(false);
    setLinkedMealCount(0);
    setLinkedRecipeCount(0);

    if (initialAiData) {
      setName(initialAiData.name ?? '');
      setFoodType(initialAiData.food_type);
      setRefBasis(initialAiData.ref_basis);
      setSugarSource(normalizeSugarSource(initialAiData.sugar_source));
      setCategories([...initialAiData.categories]);
      setDefaultQty(
        initialAiData.default_quantity != null
          ? String(initialAiData.default_quantity)
          : '',
      );
      setDefaultLabel(initialAiData.default_label ?? '');
      setMacros({
        protein: String(initialAiData.protein),
        calories: String(initialAiData.calories),
        carbs: String(initialAiData.carbs),
        sugars: String(initialAiData.sugars),
        fat: String(initialAiData.fat),
        saturated_fat: String(initialAiData.saturated_fat),
        fiber: String(initialAiData.fiber),
        salt: String(initialAiData.salt),
      });
      return;
    }

    if (initialFood) {
      setName(
        mode === 'create' && duplicateNameSuffix
          ? `${initialFood.name} (copie)`
          : initialFood.name,
      );
      setFoodType(initialFood.food_type);
      setRefBasis(initialFood.ref_basis);
      setSugarSource(normalizeSugarSource(initialFood.sugar_source));
      setCategories([...initialFood.categories]);
      setDefaultQty(
        initialFood.default_quantity != null
          ? String(initialFood.default_quantity)
          : '',
      );
      setDefaultLabel(initialFood.default_label ?? '');
      setMacros({
        protein: String(initialFood.protein ?? 0),
        calories: String(initialFood.calories ?? 0),
        carbs: String(initialFood.carbs ?? 0),
        sugars: String(initialFood.sugars ?? 0),
        fat: String(initialFood.fat ?? 0),
        saturated_fat: String(initialFood.saturated_fat ?? 0),
        fiber: String(initialFood.fiber ?? 0),
        salt: String(initialFood.salt ?? 0),
      });
      return;
    }

    setName('');
    setFoodType('solid');
    setRefBasis('per_100');
    setSugarSource('added');
    setCategories([]);
    setDefaultQty('');
    setDefaultLabel('');
    setMacros({ ...EMPTY_MACRO_STRINGS });
  }, [
    open,
    mode,
    initialFood,
    initialAiData,
    duplicateNameSuffix,
    clearJsonFilledBadge,
  ]);

  // Load linked counts strictly scoped to active profile (meal_items) & shared (recipe_items)
  useEffect(() => {
    if (!open || mode !== 'edit' || !initialFood) return;
    let active = true;
    getFoodLinkedCounts(initialFood.id, profileId)
      .then((counts) => {
        if (!active) return;
        setLinkedMealCount(counts.mealItemsCount);
        setLinkedRecipeCount(counts.recipeItemsCount);
      })
      .catch(() => {
        // Silent fail — leave checkboxes hidden
      });
    return () => {
      active = false;
    };
  }, [open, mode, initialFood, profileId]);

  if (!open) return null;

  const toggleCategory = (cat: string) => {
    setCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const handleMacroChange = (key: MacroKey, value: string) => {
    setMacros((prev) => ({ ...prev, [key]: value }));
  };

  const captureSnapshot = (): FoodFormSnapshot => ({
    name,
    foodType,
    refBasis,
    sugarSource,
    categories: [...categories],
    defaultQty,
    defaultLabel,
    macros: { ...macros },
  });

  const handleUndoPaste = () => {
    if (!prePasteSnapshot) return;
    setName(prePasteSnapshot.name);
    setFoodType(prePasteSnapshot.foodType);
    setRefBasis(prePasteSnapshot.refBasis);
    setSugarSource(prePasteSnapshot.sugarSource);
    setCategories([...prePasteSnapshot.categories]);
    setDefaultQty(prePasteSnapshot.defaultQty);
    setDefaultLabel(prePasteSnapshot.defaultLabel);
    setMacros({ ...prePasteSnapshot.macros });
    setPrePasteSnapshot(null);
    clearJsonFilledBadge();
    onNotify('Collage annulé, valeurs précédentes restaurées.', 'success');
  };

  const handleAiParsed = (data: ParsedAiFoodData) => {
    if (data.name) setName(data.name);
    setFoodType(data.food_type);
    setRefBasis(data.ref_basis);
    setSugarSource(normalizeSugarSource(data.sugar_source));
    if (data.categories.length > 0) setCategories(data.categories);
    setDefaultQty(
      data.default_quantity != null ? String(data.default_quantity) : '',
    );
    setDefaultLabel(data.default_label ?? '');
    setMacros({
      protein: String(data.protein),
      calories: String(data.calories),
      carbs: String(data.carbs),
      sugars: String(data.sugars),
      fat: String(data.fat),
      saturated_fat: String(data.saturated_fat),
      fiber: String(data.fiber),
      salt: String(data.salt),
    });
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_FOOD_JSON_PROMPT);
      onNotify('Prompt JSON IA copié dans le presse-papiers.', 'success');
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", 'error');
    }
  };

  const applyAiFoodJsonText = (text: string): boolean => {
    const result = parseAiFoodJson(text);
    if (!result.ok) {
      setPasteError(result.error);
      onNotify(result.error, 'error');
      return false;
    }
    setPrePasteSnapshot(captureSnapshot());
    handleAiParsed(result.data);
    setPasteError('');
    setRawPaste('');
    setPasteModalOpen(false);
    triggerJsonFilledBadge();
    onNotify('Aliment rempli depuis le JSON.', 'success');
    return true;
  };

  const handlePasteFoodJson = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteModalOpen(true);
        return;
      }
      const ok = applyAiFoodJsonText(text);
      if (!ok) {
        setRawPaste(text);
        setPasteModalOpen(true);
      }
    } catch {
      // Clipboard API unavailable/denied on some mobile browsers: open manual paste modal
      setPasteModalOpen(true);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      onNotify("Veuillez saisir un nom d'aliment.", 'error');
      return;
    }

    const trimmedDefaultQty = defaultQty.trim();
    if (trimmedDefaultQty !== '') {
      const parsedDefaultQty = Number(
        trimmedDefaultQty.replace(/\s+/g, '').replace(',', '.'),
      );
      if (!Number.isFinite(parsedDefaultQty) || parsedDefaultQty <= 0) {
        onNotify(
          'La quantité par défaut doit être strictement supérieure à 0 (ou laissée vide).',
          'error',
        );
        return;
      }
    }
    const defaults = normalizeFoodDefaults(trimmedDefaultQty, defaultLabel);

    const payload: FoodInput = {
      name: name.trim(),
      food_type: foodType,
      ref_basis: refBasis,
      sugar_source: sugarSource,
      categories,
      default_quantity: defaults.default_quantity,
      default_label: defaults.default_label,
      protein: parseDecimalInput(macros.protein),
      calories: parseDecimalInput(macros.calories),
      carbs: parseDecimalInput(macros.carbs),
      sugars: parseDecimalInput(macros.sugars),
      fat: parseDecimalInput(macros.fat),
      saturated_fat: parseDecimalInput(macros.saturated_fat),
      fiber: parseDecimalInput(macros.fiber),
      salt: parseDecimalInput(macros.salt),
    };

    setSaving(true);
    try {
      if (mode === 'edit' && initialFood && onUpdate) {
        await onUpdate(initialFood.id, payload, {
          profileId,
          updateProfileMealItems: cascadeMeals,
          updateRecipeItems: cascadeRecipes,
        });
      } else {
        await onCreate(payload);
      }
      onClose();
    } catch {
      onNotify("Erreur lors de l'enregistrement de l'aliment.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialFood || !onDelete) return;
    setConfirmDeleteOpen(false);
    setSaving(true);
    try {
      await onDelete(initialFood.id);
      onClose();
    } catch {
      onNotify("Erreur lors de la suppression de l'aliment.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const modalTitle =
    mode === 'edit'
      ? "Modifier l'aliment"
      : duplicateNameSuffix
        ? 'Dupliquer un aliment'
        : 'Nouvel aliment partagé';

  const parsedSummary = {
    calories: parseDecimalInput(macros.calories),
    protein: parseDecimalInput(macros.protein),
    carbs: parseDecimalInput(macros.carbs),
    sugars: parseDecimalInput(macros.sugars),
    fat: parseDecimalInput(macros.fat),
    saturated_fat: parseDecimalInput(macros.saturated_fat),
    fiber: parseDecimalInput(macros.fiber),
    salt: parseDecimalInput(macros.salt),
  };

  const previewDefaults = normalizeFoodDefaults(defaultQty, defaultLabel);
  const previewBadge = formatFoodDefaultBadge({
    default_quantity: previewDefaults.default_quantity,
    default_label: previewDefaults.default_label,
    food_type: foodType,
    ref_basis: refBasis,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl">
        {/* 1. En-tête minimaliste */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3">
          <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {modalTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Contenu scrollable central */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4">
          {/* 2. 2 gros boutons IA (50/50) + annulation du collage */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)] transition hover:bg-amber-100/80 active:scale-[0.99] dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200 dark:shadow-[0_4px_14px_-4px_rgba(251,191,36,0.20)] dark:hover:bg-amber-500/30"
              >
                <Copy className="h-4 w-4 shrink-0" />
                Copier pour Gemini
              </button>
              <button
                type="button"
                onClick={handlePasteFoodJson}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-indigo-300/80 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 shadow-[0_4px_14px_-4px_rgba(99,102,241,0.22)] transition hover:bg-indigo-100/80 active:scale-[0.99] dark:border-indigo-400/45 dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-[0_4px_14px_-4px_rgba(129,140,248,0.20)] dark:hover:bg-indigo-500/30"
              >
                <ClipboardPaste className="h-4 w-4 shrink-0" />
                Coller l&apos;aliment
              </button>
            </div>

            {prePasteSnapshot && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800 dark:border-[#10b981]/35 dark:bg-[#10b981]/15 dark:text-emerald-200">
                <span className="font-medium">✓ Rempli depuis Gemini</span>
                <button
                  type="button"
                  onClick={handleUndoPaste}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline underline-offset-2 transition hover:opacity-80 dark:text-emerald-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Annuler le collage
                </button>
              </div>
            )}
          </div>

          {/* 3.1. Nom de l'aliment */}
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-500"
          />

          {/* 3.2. Portion par défaut */}
          <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Portion par défaut
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-[var(--text-muted)]">
                  Quantité par défaut
                </label>
                <div className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 focus-within:border-[#10b981]">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={defaultQty}
                    onChange={(e) => setDefaultQty(e.target.value)}
                    placeholder="ex. 250"
                    className="w-full bg-transparent text-[16px] font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 outline-none dark:placeholder-zinc-600"
                  />
                  <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                    {refBasis === 'per_unit'
                      ? 'unité'
                      : foodType === 'drink'
                        ? 'ml'
                        : 'g'}
                  </span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-[var(--text-muted)]">
                  Mini-label portion
                </label>
                <input
                  type="text"
                  maxLength={MAX_FOOD_DEFAULT_LABEL_LENGTH}
                  value={defaultLabel}
                  disabled={!defaultQty.trim()}
                  onChange={(e) => setDefaultLabel(e.target.value)}
                  placeholder="ex. 1 canette"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] disabled:opacity-40 dark:placeholder-zinc-600"
                />
              </div>
            </div>
            {previewBadge && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Affichage catalogue :{' '}
                <span className="font-semibold text-emerald-700 dark:text-[#10b981]">
                  {previewBadge}
                </span>
              </p>
            )}
          </div>

          {/* 3.3. Origine des sucres compact sur 1 ligne */}
          <SugarSourceSelector
            value={sugarSource}
            onChange={setSugarSource}
            inline
          />

          {/* 3.4. Catégories */}
          <div className="flex flex-wrap gap-1.5">
            {FOOD_CATEGORIES.map((cat) => {
              const active = categories.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'border-[#10b981] bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* 4. Accordéon Macronutriments & détails (fermé par défaut) */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <button
              type="button"
              onClick={() => setShowMacrosDetails((prev) => !prev)}
              aria-expanded={showMacrosDetails}
              className="flex w-full flex-col gap-1.5 p-3 text-left"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Macronutriments &amp; détails
                  </span>
                  <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {foodType === 'drink' ? 'Liquide' : 'Solide'}
                  </span>
                  <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                    {refBasis === 'per_unit' ? 'Par unité' : 'Pour 100'}
                  </span>
                  {jsonFilledBadge && (
                    <span
                      role="status"
                      className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-[#10b981]/50 dark:bg-[#10b981]/20 dark:text-emerald-200"
                    >
                      ✓ Rempli
                    </span>
                  )}
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200 ${
                    showMacrosDetails ? 'rotate-180' : ''
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-medium tabular-nums">
                <span className="font-semibold text-red-600 dark:text-[#ef4444]">
                  Cal. {formatNumber(parsedSummary.calories, 0)}
                </span>
                <span className="text-sky-700 dark:text-[#38bdf8]">
                  Prot. {formatNumber(parsedSummary.protein, 1)}g
                </span>
                <span className="text-cyan-700 dark:text-cyan-400">
                  Gluc. {formatNumber(parsedSummary.carbs, 1)}g
                </span>
                <span className="text-rose-600 dark:text-[#f43f5e]">
                  Sucres {formatNumber(parsedSummary.sugars, 1)}g
                </span>
                <span className="text-yellow-700 dark:text-yellow-400">
                  Lip. {formatNumber(parsedSummary.fat, 1)}g
                </span>
                <span className="text-orange-600 dark:text-[#f97316]">
                  Sat. {formatNumber(parsedSummary.saturated_fat, 1)}g
                </span>
                <span className="text-green-700 dark:text-[#22c55e]">
                  Fibres {formatNumber(parsedSummary.fiber, 1)}g
                </span>
                <span className="text-purple-700 dark:text-[#a855f7]">
                  Sel {formatNumber(parsedSummary.salt, 2)}g
                </span>
              </div>
            </button>

            {showMacrosDetails && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] px-3 pb-3 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
                    <button
                      type="button"
                      onClick={() => setFoodType('solid')}
                      className={`rounded-xl py-1.5 text-xs font-medium transition ${
                        foodType === 'solid'
                          ? 'bg-zinc-200 text-[var(--text-primary)] dark:bg-zinc-800'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Solide (g)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFoodType('drink')}
                      className={`rounded-xl py-1.5 text-xs font-medium transition ${
                        foodType === 'drink'
                          ? 'bg-zinc-200 text-[var(--text-primary)] dark:bg-zinc-800'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Boisson (ml)
                    </button>
                  </div>
                  <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
                    <button
                      type="button"
                      onClick={() => setRefBasis('per_100')}
                      className={`rounded-xl py-1.5 text-[11px] font-medium transition ${
                        refBasis === 'per_100'
                          ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Pour 100
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefBasis('per_unit')}
                      className={`rounded-xl py-1.5 text-[11px] font-medium transition ${
                        refBasis === 'per_unit'
                          ? 'bg-[#10b981]/20 text-emerald-700 dark:text-[#10b981]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Par 1 Unité
                    </button>
                  </div>
                </div>

                <MacroInputsGrid
                  hideAiButtons
                  values={macros}
                  onChange={handleMacroChange}
                  onAiParsed={handleAiParsed}
                  onNotify={onNotify}
                  refLabel={
                    refBasis === 'per_100' ? 'pour 100g / 100ml' : 'par 1 unité'
                  }
                />
              </div>
            )}
          </div>

          {/* 5. Spécificités mode Modification uniquement */}
          {mode === 'edit' && (linkedMealCount > 0 || linkedRecipeCount > 0) && (
            <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
              {linkedMealCount > 0 && (
                <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-800 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={cascadeMeals}
                    onChange={(e) => setCascadeMeals(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#10b981]"
                  />
                  <span>Mettre à jour les entrées passées ({linkedMealCount})</span>
                </label>
              )}
              {linkedRecipeCount > 0 && (
                <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-800 dark:text-zinc-200">
                  <input
                    type="checkbox"
                    checked={cascadeRecipes}
                    onChange={(e) => setCascadeRecipes(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#10b981]"
                  />
                  <span>
                    Mettre à jour aussi les recettes partagées liées (
                    {linkedRecipeCount})
                  </span>
                </label>
              )}
            </div>
          )}

          {mode === 'edit' && initialFood && onDelete && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-300/70 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100/80 disabled:opacity-50 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer du catalogue
            </button>
          )}
        </div>

        {/* 6. Barre d'actions fixe en bas */}
        <footer className="sticky bottom-0 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm font-semibold text-zinc-800 transition hover:border-[var(--border-strong)] active:scale-[0.99] dark:text-zinc-200"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-[48px] rounded-xl bg-[#10b981] text-sm font-semibold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99] disabled:opacity-50"
            >
              {saving ? '...' : mode === 'edit' ? 'Enregistrer' : 'Créer'}
            </button>
          </div>
        </footer>
      </div>

      {/* Fallback manual JSON paste modal */}
      {pasteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Coller le JSON de l&apos;aliment
              </h3>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError('');
                }}
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={7}
              value={rawPaste}
              onChange={(e) => {
                setRawPaste(e.target.value);
                setPasteError('');
              }}
              placeholder='{"name":"...","food_type":"solid","ref_basis":"per_100","categories":[],"protein":20,"calories":150,...}'
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-[16px] leading-snug text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-600"
            />
            {pasteError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">
                {pasteError}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError('');
                }}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => applyAiFoodJsonText(rawPaste)}
                className="flex-1 rounded-2xl bg-[#10b981] py-2.5 text-xs font-semibold text-black"
              >
                Valider &amp; Remplir
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Supprimer cet aliment ?"
        description={`« ${initialFood?.name ?? ''} » sera supprimé du catalogue partagé. Les repas et recettes existants conservent leurs valeurs enregistrées.`}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
