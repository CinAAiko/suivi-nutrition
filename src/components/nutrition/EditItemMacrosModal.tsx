'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ClipboardPaste,
  Copy,
  RotateCcw,
  X,
} from 'lucide-react';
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

  // Accordion open by default
  const [showMacrosDetails, setShowMacrosDetails] = useState(true);

  // Targeted single-item AI JSON import, undo snapshot & temporary "✓ Rempli" badge
  const [pasteAreaOpen, setPasteAreaOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [pasteError, setPasteError] = useState('');
  const [preImportSnapshot, setPreImportSnapshot] =
    useState<ItemEditImportSnapshot | null>(null);
  const [jsonFilledBadge, setJsonFilledBadge] = useState(false);
  const jsonFilledTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (!open || !item || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, item]);

  useEffect(() => {
    if (!open || !item) {
      setPreImportSnapshot(null);
      clearJsonFilledBadge();
      setPasteAreaOpen(false);
      setRawPaste('');
      setPasteError('');
      setUnitChangeWarning(null);
      return;
    }
    setName(item.name);
    setFoodType(item.food_type ?? (item.unit === 'ml' ? 'drink' : 'solid'));
    setQuantity(String(item.quantity));
    setUnit(item.unit);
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
    setShowMacrosDetails(true);
    setUnitChangeWarning(null);
    setPreImportSnapshot(null);
    clearJsonFilledBadge();
    setPasteAreaOpen(false);
    setRawPaste('');
    setPasteError('');
  }, [open, item, clearJsonFilledBadge]);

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

  const parsedSummary = parseCurrentMacros();

  const unitOptions = availableUnits.includes(unit)
    ? availableUnits
    : [...availableUnits, unit];

  const handleClose = () => {
    setPreImportSnapshot(null);
    clearJsonFilledBadge();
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
      onNotify('Prompt IA copié dans le presse-papiers.', 'success');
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
    triggerJsonFilledBadge();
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
    clearJsonFilledBadge();
    setPasteError('');
    onNotify('Collage annulé, valeurs précédentes restaurées.', 'success');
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
    clearJsonFilledBadge();
    onSave({
      name: name.trim(),
      food_type: foodType,
      quantity: parsedQty,
      unit,
      is_exact: true,
      sugar_source: sugarSource,
      ...currentMacros,
      baseQuantity: finalAnchor.anchorQuantity,
      baseMacros: finalAnchor.anchorMacros,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-2xl">
        {/* 1. En-tête minimaliste */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3">
          <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
            Éditer macros
          </h2>
          <button
            type="button"
            onClick={handleClose}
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
                onClick={handlePasteJson}
                className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-indigo-300/80 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-800 shadow-[0_4px_14px_-4px_rgba(99,102,241,0.22)] transition hover:bg-indigo-100/80 active:scale-[0.99] dark:border-indigo-400/45 dark:bg-indigo-500/20 dark:text-indigo-200 dark:shadow-[0_4px_14px_-4px_rgba(129,140,248,0.20)] dark:hover:bg-indigo-500/30"
              >
                <ClipboardPaste className="h-4 w-4 shrink-0" />
                Coller l&apos;aliment
              </button>
            </div>

            {preImportSnapshot !== null && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-800 dark:border-[#10b981]/35 dark:bg-[#10b981]/15 dark:text-emerald-200">
                <span className="font-medium">✓ Rempli depuis Gemini</span>
                <button
                  type="button"
                  onClick={handleUndoImport}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 underline underline-offset-2 transition hover:opacity-80 dark:text-emerald-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  Annuler le collage
                </button>
              </div>
            )}

            {pasteAreaOpen && (
              <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                    Coller le JSON de l&apos;aliment
                  </span>
                  <button
                    type="button"
                    aria-label="Fermer la zone de collage"
                    onClick={() => {
                      setPasteAreaOpen(false);
                      setPasteError('');
                    }}
                    className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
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
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 font-mono text-[16px] leading-snug text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-600"
                />
                {pasteError && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    {pasteError}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPasteAreaOpen(false);
                      setPasteError('');
                    }}
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 py-2 text-xs font-medium text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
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

          {/* 4.1. Nom de l'aliment */}
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de l'aliment"
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-500"
          />

          {/* 4.2. Quantité + unité sur 1 ligne & 4.3. Recalculer au prorata */}
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <label
                htmlFor="edit-item-qty-input"
                className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Quantité
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <input
                  id="edit-item-qty-input"
                  type="text"
                  inputMode="decimal"
                  value={quantity}
                  onChange={(e) => handleQuantityChange(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-right text-[16px] font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#10b981]"
                />
                <select
                  aria-label="Unité"
                  value={unit}
                  onChange={(e) => handleUnitChange(e.target.value)}
                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-[16px] text-[var(--text-primary)] outline-none focus:border-[#10b981]"
                >
                  {unitOptions.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-zinc-800 dark:text-zinc-200">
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
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                {unitChangeWarning}
              </p>
            )}
          </div>

          {/* 4.4. Origine des sucres compact sur 1 ligne */}
          <SugarSourceSelector
            value={sugarSource}
            onChange={setSugarSource}
            inline
          />

          {/* 5. Accordéon Macronutriments & détails (OUVERT par défaut) */}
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

              {!showMacrosDetails && (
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
              )}
            </button>

            {showMacrosDetails && (
              <div className="space-y-3 border-t border-[var(--border-subtle)] px-3 pb-3 pt-3">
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
                    Solide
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
                    Boisson
                  </button>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Macronutriments (pour {quantity || '0'} {unit})
                  </p>
                  <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                    Réf. / {referenceLabel} :{' '}
                    <span className="text-red-600 dark:text-red-400">
                      {formatNumber(anchor.anchorMacros.calories, 0)} kcal
                    </span>{' '}
                    ·{' '}
                    <span className="text-sky-700 dark:text-sky-400">
                      P {formatNumber(anchor.anchorMacros.protein, 1)}g
                    </span>{' '}
                    ·{' '}
                    <span className="text-cyan-700 dark:text-cyan-400">
                      G {formatNumber(anchor.anchorMacros.carbs, 1)}g
                    </span>{' '}
                    ·{' '}
                    <span className="text-yellow-700 dark:text-yellow-400">
                      L {formatNumber(anchor.anchorMacros.fat, 1)}g
                    </span>
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {MACRO_FIELDS.map((field) => (
                    <label
                      key={field.key}
                      className={`flex flex-col rounded-2xl border bg-[var(--bg-card)] px-3 py-2 transition ${field.borderClass}`}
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
                        className="mt-0.5 w-full bg-transparent text-[16px] font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 outline-none dark:placeholder-zinc-600"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 6. Barre d'actions fixe en bas */}
        <footer className="sticky bottom-0 shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[48px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-sm font-semibold text-zinc-800 transition hover:border-[var(--border-strong)] active:scale-[0.99] dark:text-zinc-200"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[48px] rounded-xl bg-[#10b981] text-sm font-semibold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99]"
            >
              Enregistrer
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
