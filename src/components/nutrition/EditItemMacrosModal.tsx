'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardPaste, Copy, Sparkles, Undo2, X } from 'lucide-react';
import type { FoodType, MacroKey, Macros, SugarSource } from '@/types';
import { MACRO_FIELDS } from '@/lib/constants';
import {
  areUnitsCompatibleForProRata,
  buildAnchorFromQuantityAndMacros,
  formatNumber,
  getUnitRefBasis,
  normalizeSugarSource,
  parseDecimalInput,
  rescaleItemMacros,
  resolveItemMacroAnchor,
  type MacroAnchor,
} from '@/lib/nutrition';
import {
  AI_ITEM_UPDATE_JSON_PROMPT,
  applyItemUpdateJsonToModalState,
  macrosToInputStrings,
  parseItemUpdateJsonImport,
  type ItemEditImportSnapshot,
} from '@/lib/aiJson';
import { SugarSourceSelector } from '@/components/SugarSourceSelector';

export interface EditableMacroItem extends Macros {
  name: string;
  food_type?: FoodType;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source?: SugarSource;
  food_id?: string | null;
  baseQuantity?: number;
  baseMacros?: Macros;
}

export interface EditedMacroItemResult extends Macros {
  name: string;
  food_type: FoodType;
  quantity: number;
  unit: string;
  is_exact: boolean;
  sugar_source: SugarSource;
  baseQuantity: number;
  baseMacros: Macros;
}

interface EditItemMacrosModalProps {
  open: boolean;
  item: EditableMacroItem | null;
  availableUnits: readonly string[];
  onClose: () => void;
  onSave: (updated: EditedMacroItemResult) => void;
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
  const [foodType, setFoodType] = useState<FoodType>('solid');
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
  const [anchor, setAnchor] = useState<MacroAnchor>({
    anchorQuantity: 100,
    anchorMacros: {
      protein: 0,
      calories: 0,
      carbs: 0,
      sugars: 0,
      fat: 0,
      saturated_fat: 0,
      fiber: 0,
      salt: 0,
    },
  });
  const [recalculateProRata, setRecalculateProRata] = useState(true);
  const [unitChangeWarning, setUnitChangeWarning] = useState<string | null>(null);

  // Targeted single-item AI JSON import & undo snapshot
  const [promptCopied, setPromptCopied] = useState(false);
  const [pasteAreaOpen, setPasteAreaOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [preImportSnapshot, setPreImportSnapshot] =
    useState<ItemEditImportSnapshot | null>(null);

  useEffect(() => {
    if (!open || !item) {
      setPreImportSnapshot(null);
      setPasteAreaOpen(false);
      setRawPaste('');
      setPasteError('');
      setUnitChangeWarning(null);
      setPromptCopied(false);
      return;
    }
    setName(item.name);
    setFoodType(item.food_type ?? (item.unit === 'ml' ? 'drink' : 'solid'));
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
    setAnchor(resolveItemMacroAnchor(item));
    setRecalculateProRata(true);
    setUnitChangeWarning(null);
    setPreImportSnapshot(null);
    setPasteAreaOpen(false);
    setRawPaste('');
    setPasteError('');
    setPromptCopied(false);
  }, [open, item]);

  const referenceLabel = useMemo(() => {
    if (unit === 'ml') return '100 ml';
    if (unit === 'g') return '100 g';
    if (unit === 'portion') return 'portion';
    return 'unité';
  }, [unit]);

  if (!open || !item) return null;

  const parseCurrentMacros = (): Macros => ({
    protein: parseDecimalInput(macros.protein),
    calories: parseDecimalInput(macros.calories),
    carbs: parseDecimalInput(macros.carbs),
    sugars: parseDecimalInput(macros.sugars),
    fat: parseDecimalInput(macros.fat),
    saturated_fat: parseDecimalInput(macros.saturated_fat),
    fiber: parseDecimalInput(macros.fiber),
    salt: parseDecimalInput(macros.salt),
  });

  const unitOptions = availableUnits.includes(unit)
    ? availableUnits
    : [...availableUnits, unit];

  const handleClose = () => {
    setPreImportSnapshot(null);
    setPasteAreaOpen(false);
    setRawPaste('');
    setPasteError('');
    onClose();
  };

  const handleQuantityChange = (raw: string) => {
    setQuantity(raw);
    const parsedQty = parseDecimalInput(raw);
    if (recalculateProRata) {
      // Never touch anchor when field is temporarily empty or 0
      const scaled = rescaleItemMacros(
        anchor.anchorQuantity,
        anchor.anchorMacros,
        parsedQty,
      );
      setMacros(macrosToInputStrings(scaled));
    } else if (parsedQty > 0) {
      setAnchor(
        buildAnchorFromQuantityAndMacros(
          parsedQty,
          unit,
          parseCurrentMacros(),
          anchor,
        ),
      );
    }
  };

  const handleUnitChange = (nextUnit: string) => {
    const compatible = areUnitsCompatibleForProRata(unit, nextUnit);
    setUnit(nextUnit);
    if (!compatible) {
      setRecalculateProRata(false);
      setUnitChangeWarning(
        "Changement d'unité : recalcul automatique mis en pause pour éviter un ratio incohérent.",
      );
      const parsedQty = parseDecimalInput(quantity);
      if (parsedQty > 0) {
        setAnchor(
          buildAnchorFromQuantityAndMacros(
            parsedQty,
            nextUnit,
            parseCurrentMacros(),
          ),
        );
      } else {
        const nextBaseQty = getUnitRefBasis(nextUnit) === 'per_100' ? 100 : 1;
        setAnchor({
          anchorQuantity: nextBaseQty,
          anchorMacros: anchor.anchorMacros,
        });
      }
    } else {
      setUnitChangeWarning(null);
    }
  };

  const handleMacroFieldChange = (key: MacroKey, value: string) => {
    const nextMacrosStrings = { ...macros, [key]: value };
    setMacros(nextMacrosStrings);
    const parsedQty = parseDecimalInput(quantity);
    if (parsedQty > 0) {
      const nextMacrosNumbers: Macros = {
        protein: parseDecimalInput(nextMacrosStrings.protein),
        calories: parseDecimalInput(nextMacrosStrings.calories),
        carbs: parseDecimalInput(nextMacrosStrings.carbs),
        sugars: parseDecimalInput(nextMacrosStrings.sugars),
        fat: parseDecimalInput(nextMacrosStrings.fat),
        saturated_fat: parseDecimalInput(nextMacrosStrings.saturated_fat),
        fiber: parseDecimalInput(nextMacrosStrings.fiber),
        salt: parseDecimalInput(nextMacrosStrings.salt),
      };
      setAnchor(
        buildAnchorFromQuantityAndMacros(
          parsedQty,
          unit,
          nextMacrosNumbers,
          anchor,
        ),
      );
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_ITEM_UPDATE_JSON_PROMPT);
      setPromptCopied(true);
      onNotify('Prompt IA copié dans le presse-papiers.', 'success');
      setTimeout(() => setPromptCopied(false), 2000);
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", 'error');
    }
  };

  const applyJsonText = (raw: string): boolean => {
    const parsed = parseItemUpdateJsonImport(raw);
    if (!parsed.ok) {
      setPasteError(parsed.error);
      onNotify(parsed.error, 'error');
      return false;
    }

    const applied = applyItemUpdateJsonToModalState({
      currentState: {
        foodType,
        sugarSource,
        macros,
        anchorQuantity: anchor.anchorQuantity,
        anchorMacros: anchor.anchorMacros,
        recalculateProRata,
      },
      currentQuantity: parseDecimalInput(quantity),
      currentUnit: unit,
      imported: parsed.data,
    });

    if (!applied.ok) {
      setPasteError(applied.error);
      onNotify(applied.error, 'error');
      return false;
    }

    setPreImportSnapshot(applied.snapshot);
    setFoodType(applied.nextState.foodType);
    setSugarSource(applied.nextState.sugarSource);
    setMacros(applied.nextState.macros);
    setAnchor({
      anchorQuantity: applied.nextState.anchorQuantity,
      anchorMacros: applied.nextState.anchorMacros,
    });
    setUnitChangeWarning(null);
    setPasteError('');
    setRawPaste('');
    setPasteAreaOpen(false);
    onNotify('JSON appliqué : vérifiez puis cliquez sur Enregistrer.', 'success');
    return true;
  };

  const handlePasteJson = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteAreaOpen(true);
        return;
      }
      const ok = applyJsonText(text);
      if (!ok) {
        setRawPaste(text);
        setPasteAreaOpen(true);
      }
    } catch {
      setPasteAreaOpen(true);
    }
  };

  const handleUndoImport = () => {
    if (!preImportSnapshot) return;
    setFoodType(preImportSnapshot.foodType);
    setSugarSource(preImportSnapshot.sugarSource);
    setMacros({ ...preImportSnapshot.macros });
    setAnchor({
      anchorQuantity: preImportSnapshot.anchorQuantity,
      anchorMacros: preImportSnapshot.anchorMacros,
    });
    setRecalculateProRata(preImportSnapshot.recalculateProRata);
    setPreImportSnapshot(null);
    setPasteError('');
    onNotify('Import JSON annulé.', 'success');
  };

  const handleSave = () => {
    if (!name.trim()) {
      onNotify("Veuillez saisir un nom d'aliment.", 'error');
      return;
    }
    const parsedQty = parseDecimalInput(quantity);
    const currentMacros = parseCurrentMacros();
    const finalAnchor = recalculateProRata
      ? anchor
      : parsedQty > 0
        ? buildAnchorFromQuantityAndMacros(parsedQty, unit, currentMacros, anchor)
        : anchor;

    setPreImportSnapshot(null);
    onSave({
      name: name.trim(),
      food_type: foodType,
      quantity: parsedQty,
      unit,
      is_exact: isExact,
      sugar_source: sugarSource,
      ...currentMacros,
      baseQuantity: finalAnchor.anchorQuantity,
      baseMacros: finalAnchor.anchorMacros,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[#27272a] bg-[#0e0e12] p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#27272a] pb-3">
          <button
            type="button"
            onClick={handleClose}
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
            Enregistrer
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Compact AI JSON update bar */}
          <div className="space-y-2 rounded-2xl border border-[#27272a] bg-[#121216] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Mise à jour IA (JSON)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
                >
                  {promptCopied ? (
                    <>
                      <Check className="h-3 w-3 text-[#10b981]" />
                      Copié ✓
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-[#10b981]" />
                      Copier prompt
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handlePasteJson}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#27272a] bg-zinc-950 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-zinc-600"
                >
                  <ClipboardPaste className="h-3 w-3 text-[#38bdf8]" />
                  Coller JSON
                </button>
              </div>
            </div>

            {preImportSnapshot !== null && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#10b981]/30 bg-[#10b981]/10 px-2.5 py-1.5">
                <span className="text-[11px] text-emerald-200">
                  JSON appliqué (food_type, sugar_source et macros mis à jour)
                </span>
                <button
                  type="button"
                  onClick={handleUndoImport}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-600 bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-800"
                >
                  <Undo2 className="h-3 w-3" />
                  Annuler l&apos;import
                </button>
              </div>
            )}

            {pasteAreaOpen && (
              <div className="space-y-2 rounded-xl border border-[#27272a] bg-zinc-950/70 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-300">
                    Coller le JSON de l&apos;aliment
                  </span>
                  <button
                    type="button"
                    aria-label="Fermer la zone de collage"
                    onClick={() => {
                      setPasteAreaOpen(false);
                      setPasteError('');
                    }}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={rawPaste}
                  onChange={(e) => {
                    setRawPaste(e.target.value);
                    setPasteError('');
                  }}
                  placeholder='{"food_type":"solid","ref_basis":"per_100","sugar_source":"added","protein":20,"calories":150,...}'
                  className="w-full rounded-xl border border-[#27272a] bg-zinc-950 p-2.5 font-mono text-[16px] leading-snug text-zinc-100 placeholder-zinc-600 outline-none focus:border-[#10b981]"
                />
                {pasteError && (
                  <p className="text-[11px] text-red-400">{pasteError}</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasteAreaOpen(false);
                      setPasteError('');
                    }}
                    className="flex-1 rounded-xl border border-[#27272a] bg-zinc-900 py-2 text-xs font-medium text-zinc-300"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    onClick={() => applyJsonText(rawPaste)}
                    className="flex-1 rounded-xl bg-[#10b981] py-2 text-xs font-bold text-black"
                  >
                    Appliquer
                  </button>
                </div>
              </div>
            )}
          </div>

          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[#27272a] bg-[#121216] px-3.5 py-2.5 text-base text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />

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
              Solide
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
              Boisson
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Quantité
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => handleQuantityChange(e.target.value)}
                  className="w-full rounded-xl border border-[#27272a] bg-[#121216] px-3 py-2 text-base font-semibold tabular-nums text-white outline-none focus:border-[#10b981]"
                />
              </div>
              <div className="w-28">
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Unité
                </label>
                <select
                  value={unit}
                  onChange={(e) => handleUnitChange(e.target.value)}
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

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#27272a] bg-[#121216] px-3 py-2 text-xs text-zinc-200">
              <span>Recalculer au prorata</span>
              <input
                type="checkbox"
                checked={recalculateProRata}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRecalculateProRata(checked);
                  if (checked) {
                    setUnitChangeWarning(null);
                    const parsedQty = parseDecimalInput(quantity);
                    if (parsedQty > 0) {
                      setAnchor(
                        buildAnchorFromQuantityAndMacros(
                          parsedQty,
                          unit,
                          parseCurrentMacros(),
                          anchor,
                        ),
                      );
                    }
                  }
                }}
                className="h-4 w-4 accent-[#10b981]"
              />
            </label>

            {unitChangeWarning && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                {unitChangeWarning}
              </p>
            )}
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
            <div className="mb-2 space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                Macronutriments (pour {quantity || '0'} {unit})
              </p>
              <p className="text-[11px] tabular-nums text-zinc-400">
                Réf. / {referenceLabel} :{' '}
                <span className="text-red-400">
                  {formatNumber(anchor.anchorMacros.calories, 0)} kcal
                </span>{' '}
                ·{' '}
                <span className="text-sky-400">
                  P {formatNumber(anchor.anchorMacros.protein, 1)}g
                </span>{' '}
                ·{' '}
                <span className="text-cyan-400">
                  G {formatNumber(anchor.anchorMacros.carbs, 1)}g
                </span>{' '}
                ·{' '}
                <span className="text-yellow-400">
                  L {formatNumber(anchor.anchorMacros.fat, 1)}g
                </span>
              </p>
            </div>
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
                      handleMacroFieldChange(field.key, e.target.value)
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
