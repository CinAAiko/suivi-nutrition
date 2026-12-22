'use client';

import { useEffect, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { MacroKey, Macros, SugarSource } from '@/types';
import { MACRO_FIELDS } from '@/lib/constants';
import { normalizeSugarSource, parseDecimalInput } from '@/lib/nutrition';
import { SugarSourceSelector } from '@/components/SugarSourceSelector';

export interface EditableMacroItem extends Macros {
  name: string;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source?: SugarSource;
  food_id?: string | null;
}

interface EditItemMacrosModalProps {
  open: boolean;
  item: EditableMacroItem | null;
  availableUnits: readonly string[];
  onClose: () => void;
  onSave: (updated: {
    name: string;
    quantity: number;
    unit: string;
    is_exact: boolean;
    sugar_source: SugarSource;
  } & Macros) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function EditItemMacrosModal({
  open,
  item,
  availableUnits,
  onClose,
  onSave,
  onNotify,
}: EditItemMacrosModalProps) {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [unit, setUnit] = useState('g');
  const [isExact, setIsExact] = useState(true);
  const [sugarSource, setSugarSource] = useState<SugarSource>('added');
  const [macros, setMacros] = useState<Record<MacroKey, string>>({
    protein: '0',
    calories: '0',
    carbs: '0',
    sugars: '0',
    fat: '0',
    saturated_fat: '0',
    fiber: '0',
    salt: '0',
  });

  useEffect(() => {
    if (!open || !item) return;
    setName(item.name);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setIsExact(item.is_exact);
    setSugarSource(normalizeSugarSource(item.sugar_source));
    setMacros({
      protein: String(item.protein ?? 0),
      calories: String(item.calories ?? 0),
      carbs: String(item.carbs ?? 0),
      sugars: String(item.sugars ?? 0),
      fat: String(item.fat ?? 0),
      saturated_fat: String(item.saturated_fat ?? 0),
      fiber: String(item.fiber ?? 0),
      salt: String(item.salt ?? 0),
    });
  }, [open, item]);

  if (!open || !item) return null;

  const unitOptions = availableUnits.includes(unit)
    ? availableUnits
    : [...availableUnits, unit];

  const handleSave = () => {
    if (!name.trim()) {
      onNotify("Veuillez saisir un nom d'aliment.", 'error');
      return;
    }
    const parsedQty = parseDecimalInput(quantity);
    onSave({
      name: name.trim(),
      quantity: parsedQty,
      unit,
      is_exact: isExact,
      sugar_source: sugarSource,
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
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#27272a] bg-[#0e0e12] p-4 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#27272a] pb-3">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-zinc-400 hover:text-white"
          >
            Annuler
          </button>
          <h2 className="text-sm font-semibold text-white">Éditer macros</h2>
          <button
            type="button"
            onClick={handleSave}
            className="text-xs font-bold text-[#10b981]"
          >
            Appliquer
          </button>
        </div>

        <div className="space-y-3.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[#27272a] bg-[#121216] px-3.5 py-2.5 text-base text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />

          <div className="flex items-center gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Quantité
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-xl border border-[#27272a] bg-[#121216] px-3 py-2 text-base font-semibold tabular-nums text-white outline-none focus:border-[#10b981]"
              />
            </div>
            <div className="w-28">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Unité
              </label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-[#27272a] bg-[#121216] px-2.5 py-2 text-base text-white outline-none focus:border-[#10b981]"
              >
                {unitOptions.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-[#121216] p-1">
            <button
              type="button"
              onClick={() => setIsExact(true)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-semibold transition ${
                isExact
                  ? 'bg-[#10b981]/20 text-[#10b981]'
                  : 'text-zinc-400'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              Sûr
            </button>
            <button
              type="button"
              onClick={() => setIsExact(false)}
              className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-xs font-semibold transition ${
                !isExact
                  ? 'bg-[#9333ea]/25 text-purple-300'
                  : 'text-zinc-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Estimation
            </button>
          </div>

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Macronutriments (pour {quantity || '0'} {unit})
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {MACRO_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className={`flex flex-col rounded-2xl border bg-zinc-950/70 px-3 py-2 transition ${field.borderClass}`}
                >
                  <span className={`text-[11px] font-medium ${field.textClass}`}>
                    {field.label}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={macros[field.key]}
                    onChange={(e) =>
                      setMacros((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="mt-0.5 w-full bg-transparent text-base font-semibold tabular-nums text-white placeholder-zinc-600 outline-none"
                  />
                </label>
              ))}
            </div>
          </div>

          <SugarSourceSelector value={sugarSource} onChange={setSugarSource} />

          {item.food_id && (
            <p className="rounded-xl border border-[#27272a] bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-400">
              Ajustement pour cette entrée uniquement (ne modifie pas le
              catalogue).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
