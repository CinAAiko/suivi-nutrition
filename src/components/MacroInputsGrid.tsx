'use client';

import { useState } from 'react';
import { ClipboardPaste, Copy, X } from 'lucide-react';
import type { MacroKey } from '@/types';
import { MACRO_FIELDS } from '@/lib/constants';
import {
  AI_FOOD_JSON_PROMPT,
  parseAiFoodJson,
  type ParsedAiFoodData,
} from '@/lib/aiJson';

export type MacroInputStrings = Record<MacroKey, string>;

export const EMPTY_MACRO_STRINGS: MacroInputStrings = {
  protein: '',
  calories: '',
  carbs: '',
  sugars: '',
  fat: '',
  saturated_fat: '',
  fiber: '',
  salt: '',
};

interface MacroInputsGridProps {
  values: MacroInputStrings;
  onChange: (key: MacroKey, value: string) => void;
  onAiParsed: (data: ParsedAiFoodData) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  refLabel?: string;
  hideAiButtons?: boolean;
}

export function MacroInputsGrid({
  values,
  onChange,
  onAiParsed,
  onNotify,
  refLabel,
  hideAiButtons = false,
}: MacroInputsGridProps) {
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [pasteError, setPasteError] = useState('');

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_FOOD_JSON_PROMPT);
      onNotify('Prompt JSON IA copié dans le presse-papiers.', 'success');
    } catch {
      onNotify("Impossible d'accéder au presse-papiers.", 'error');
    }
  };

  const applyJsonText = (text: string): boolean => {
    const result = parseAiFoodJson(text);
    if (!result.ok) {
      setPasteError(result.error);
      onNotify(result.error, 'error');
      return false;
    }
    onAiParsed(result.data);
    setPasteError('');
    setRawPaste('');
    setPasteModalOpen(false);
    onNotify('Champs macronutriments remplis depuis le JSON.', 'success');
    return true;
  };

  const handlePasteFill = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteModalOpen(true);
        return;
      }
      const ok = applyJsonText(text);
      if (!ok) {
        setRawPaste(text);
        setPasteModalOpen(true);
      }
    } catch {
      // Clipboard API unavailable/denied on some mobile browsers: open manual paste modal
      setPasteModalOpen(true);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Macronutriments {refLabel ? `(${refLabel})` : ''}
        </span>
        {!hideAiButtons && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyPrompt}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 transition hover:border-[var(--border-strong)]"
            >
              <Copy className="h-3 w-3 text-emerald-700 dark:text-[#10b981]" />
              Copier prompt
            </button>
            <button
              type="button"
              onClick={handlePasteFill}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 transition hover:border-[var(--border-strong)]"
            >
              <ClipboardPaste className="h-3 w-3 text-sky-700 dark:text-[#38bdf8]" />
              Coller &amp; Remplir JSON
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {MACRO_FIELDS.map((field) => (
          <label
            key={field.key}
            className={`flex flex-col rounded-2xl border bg-[var(--bg-surface)] px-3 py-2 transition ${field.borderClass} focus-within:ring-1 focus-within:ring-white/10`}
          >
            <span className={`text-[11px] font-medium ${field.textClass}`}>
              {field.label}
            </span>
            <input
              type="text"
              inputMode="decimal"
              placeholder="0"
              value={values[field.key]}
              onChange={(e) => onChange(field.key, e.target.value)}
              className="mt-0.5 w-full bg-transparent text-base font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 outline-none"
            />
          </label>
        ))}
      </div>

      {pasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Coller le JSON nutritionnel
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError('');
                }}
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-zinc-200 dark:hover:bg-zinc-200 dark:bg-zinc-800 hover:text-[var(--text-primary)]"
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
              className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 outline-none focus:border-[#10b981]"
            />
            {pasteError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{pasteError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPasteModalOpen(false);
                  setPasteError('');
                }}
                className="flex-1 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 py-2.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => applyJsonText(rawPaste)}
                className="flex-1 rounded-2xl bg-[#10b981] py-2.5 text-xs font-semibold text-black"
              >
                Valider &amp; Remplir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
