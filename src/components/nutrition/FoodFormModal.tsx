'use client';

import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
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
  MAX_FOOD_DEFAULT_LABEL_LENGTH,
  normalizeFoodDefaults,
  normalizeSugarSource,
  parseDecimalInput,
} from '@/lib/nutrition';
import { getFoodLinkedCounts, type FoodInput } from '@/lib/dataStore';
import type { ParsedAiFoodData } from '@/lib/aiJson';
import {
  EMPTY_MACRO_STRINGS,
  MacroInputsGrid,
  type MacroInputStrings,
} from '@/components/MacroInputsGrid';
import { SugarSourceSelector } from '@/components/SugarSourceSelector';
import { ConfirmDialog } from '@/components/ConfirmDialog';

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

  // Optional cascade checkboxes (ALWAYS unchecked by default)
  const [linkedMealCount, setLinkedMealCount] = useState(0);
  const [linkedRecipeCount, setLinkedRecipeCount] = useState(0);
  const [cascadeMeals, setCascadeMeals] = useState(false);
  const [cascadeRecipes, setCascadeRecipes] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDeleteOpen(false);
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
  }, [open, mode, initialFood, initialAiData, duplicateNameSuffix]);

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

  const handleAiParsed = (data: ParsedAiFoodData) => {
    if (data.name) setName(data.name);
    setFoodType(data.food_type);
    setRefBasis(data.ref_basis);
    setSugarSource(normalizeSugarSource(data.sugar_source));
    if (data.categories.length > 0) setCategories(data.categories);
    setDefaultQty(data.default_quantity != null ? String(data.default_quantity) : '');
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
      ? "Modifier l'aliment partagé"
      : duplicateNameSuffix
        ? 'Dupliquer un aliment'
        : 'Nouvel aliment partagé';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#27272a] bg-[#0e0e12] p-4 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#27272a] pb-3">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-zinc-400 hover:text-white"
          >
            Annuler
          </button>
          <h2 className="text-sm font-semibold text-white">{modalTitle}</h2>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="text-xs font-semibold text-[#10b981] disabled:opacity-50"
          >
            {saving ? '...' : mode === 'edit' ? 'Enregistrer' : 'Créer'}
          </button>
        </div>

        <div className="space-y-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[#27272a] bg-[#121216] px-3.5 py-2.5 text-base text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />

          <div className="grid grid-cols-2 gap-2">
            <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-[#121216] p-1">
              <button
                type="button"
                onClick={() => setFoodType('solid')}
                className={`rounded-xl py-1.5 text-xs font-medium transition ${
                  foodType === 'solid'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Solide (g)
              </button>
              <button
                type="button"
                onClick={() => setFoodType('drink')}
                className={`rounded-xl py-1.5 text-xs font-medium transition ${
                  foodType === 'drink'
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400'
                }`}
              >
                Boisson (ml)
              </button>
            </div>
            <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-[#121216] p-1">
              <button
                type="button"
                onClick={() => setRefBasis('per_100')}
                className={`rounded-xl py-1.5 text-[11px] font-medium transition ${
                  refBasis === 'per_100'
                    ? 'bg-[#10b981]/20 text-[#10b981]'
                    : 'text-zinc-400'
                }`}
              >
                Pour 100
              </button>
              <button
                type="button"
                onClick={() => setRefBasis('per_unit')}
                className={`rounded-xl py-1.5 text-[11px] font-medium transition ${
                  refBasis === 'per_unit'
                    ? 'bg-[#10b981]/20 text-[#10b981]'
                    : 'text-zinc-400'
                }`}
              >
                Par 1 Unité
              </button>
            </div>
          </div>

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
                      ? 'border-[#10b981] bg-[#10b981]/20 text-[#10b981]'
                      : 'border-[#27272a] bg-[#121216] text-zinc-400'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 rounded-2xl border border-[#27272a] bg-[#121216] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Portion par défaut (optionnel)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-medium text-zinc-500">
                  Quantité par défaut
                </label>
                <div className="flex items-center gap-1.5 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 focus-within:border-[#10b981]">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={defaultQty}
                    onChange={(e) => setDefaultQty(e.target.value)}
                    placeholder="ex. 250"
                    className="w-full bg-transparent text-base font-semibold tabular-nums text-white placeholder-zinc-600 outline-none"
                  />
                  <span className="shrink-0 text-[11px] text-zinc-400">
                    {refBasis === 'per_unit'
                      ? 'unité'
                      : foodType === 'drink'
                        ? 'ml'
                        : 'g'}
                  </span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-medium text-zinc-500">
                  Mini-label portion
                </label>
                <input
                  type="text"
                  maxLength={MAX_FOOD_DEFAULT_LABEL_LENGTH}
                  value={defaultLabel}
                  disabled={!defaultQty.trim()}
                  onChange={(e) => setDefaultLabel(e.target.value)}
                  placeholder="ex. 1 canette"
                  className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-base text-white placeholder-zinc-600 outline-none focus:border-[#10b981] disabled:opacity-40"
                />
              </div>
            </div>
            {(() => {
              const previewDefaults = normalizeFoodDefaults(defaultQty, defaultLabel);
              const previewBadge = formatFoodDefaultBadge({
                default_quantity: previewDefaults.default_quantity,
                default_label: previewDefaults.default_label,
                food_type: foodType,
                ref_basis: refBasis,
              });
              if (!previewBadge) return null;
              return (
                <p className="text-[11px] text-zinc-400">
                  Affichage catalogue :{' '}
                  <span className="font-semibold text-[#10b981]">
                    {previewBadge}
                  </span>
                </p>
              );
            })()}
          </div>

          <MacroInputsGrid
            values={macros}
            onChange={handleMacroChange}
            onAiParsed={handleAiParsed}
            onNotify={onNotify}
            refLabel={
              refBasis === 'per_100' ? 'pour 100g / 100ml' : 'par 1 unité'
            }
          />

          <SugarSourceSelector value={sugarSource} onChange={setSugarSource} />

          {mode === 'edit' && (
            <div className="space-y-2">
              <p className="text-[11px] text-zinc-500">
                Par défaut, modifier le catalogue ne touche jamais aux repas,
                recettes ni au brouillon en cours.
              </p>

              {(linkedMealCount > 0 || linkedRecipeCount > 0) && (
                <div className="space-y-2 rounded-2xl border border-[#27272a] bg-zinc-950/60 p-3">
                  {linkedMealCount > 0 && (
                    <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-200">
                      <input
                        type="checkbox"
                        checked={cascadeMeals}
                        onChange={(e) => setCascadeMeals(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#10b981]"
                      />
                      <span>
                        Mettre à jour aussi mes entrées passées liées (
                        {linkedMealCount})
                      </span>
                    </label>
                  )}
                  {linkedRecipeCount > 0 && (
                    <label className="flex cursor-pointer items-start gap-2 text-xs text-zinc-200">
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
            </div>
          )}

          {mode === 'edit' && initialFood && onDelete && (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 py-2.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Supprimer du catalogue partagé
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="sr-only"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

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
