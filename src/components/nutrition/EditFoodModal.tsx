'use client';

import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { Food, FoodType, MacroKey, RefBasis } from '@/types';
import { FOOD_CATEGORIES } from '@/lib/constants';
import { parseDecimalInput } from '@/lib/nutrition';
import {
  MacroInputsGrid,
  type MacroInputStrings,
} from '@/components/MacroInputsGrid';
import type { ParsedAiFoodData } from '@/lib/aiJson';

interface EditFoodModalProps {
  food: Food | null;
  onClose: () => void;
  onSave: (
    id: string,
    patch: Omit<Food, 'id' | 'created_at'>,
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function EditFoodModal({
  food,
  onClose,
  onSave,
  onDelete,
  onNotify,
}: EditFoodModalProps) {
  const [name, setName] = useState('');
  const [foodType, setFoodType] = useState<FoodType>('solid');
  const [refBasis, setRefBasis] = useState<RefBasis>('per_100');
  const [categories, setCategories] = useState<string[]>([]);
  const [macros, setMacros] = useState<MacroInputStrings>({
    protein: '',
    calories: '',
    carbs: '',
    sugars: '',
    fat: '',
    saturated_fat: '',
    fiber: '',
    salt: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!food) return;
    setName(food.name);
    setFoodType(food.food_type);
    setRefBasis(food.ref_basis);
    setCategories([...food.categories]);
    setMacros({
      protein: String(food.protein ?? 0),
      calories: String(food.calories ?? 0),
      carbs: String(food.carbs ?? 0),
      sugars: String(food.sugars ?? 0),
      fat: String(food.fat ?? 0),
      saturated_fat: String(food.saturated_fat ?? 0),
      fiber: String(food.fiber ?? 0),
      salt: String(food.salt ?? 0),
    });
  }, [food]);

  if (!food) return null;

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
    if (data.categories.length > 0) setCategories(data.categories);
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
    setSaving(true);
    try {
      await onSave(food.id, {
        name: name.trim(),
        food_type: foodType,
        ref_basis: refBasis,
        categories,
        protein: parseDecimalInput(macros.protein),
        calories: parseDecimalInput(macros.calories),
        carbs: parseDecimalInput(macros.carbs),
        sugars: parseDecimalInput(macros.sugars),
        fat: parseDecimalInput(macros.fat),
        saturated_fat: parseDecimalInput(macros.saturated_fat),
        fiber: parseDecimalInput(macros.fiber),
        salt: parseDecimalInput(macros.salt),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      await onDelete(food.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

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
          <h2 className="text-sm font-semibold text-white">
            Modifier l&apos;aliment partagé
          </h2>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="text-xs font-semibold text-[#10b981] disabled:opacity-50"
          >
            {saving ? '...' : 'Enregistrer'}
          </button>
        </div>

        <div className="space-y-4">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[#27272a] bg-[#121216] px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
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
                Par 1 unité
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

          <MacroInputsGrid
            values={macros}
            onChange={handleMacroChange}
            onAiParsed={handleAiParsed}
            onNotify={onNotify}
            refLabel={refBasis === 'per_100' ? 'pour 100g/100ml' : 'par 1 unité'}
          />

          <p className="text-[11px] text-zinc-500">
            Les repas déjà enregistrés dans l&apos;historique restent figés et ne
            sont pas modifiés.
          </p>

          <button
            type="button"
            onClick={handleDelete}
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 py-2.5 text-xs font-semibold text-red-400 transition hover:bg-red-500/20 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Supprimer du catalogue partagé
          </button>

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
    </div>
  );
}
