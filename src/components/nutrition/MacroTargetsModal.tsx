'use client';

import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { MacroKey, MacroTargetsConfig, Profile } from '@/types';
import {
  MACRO_TARGET_META,
  MACRO_TARGET_ORDER,
  type MacroBounds,
} from '@/lib/macroTargets';
import { formatNumber } from '@/lib/nutrition';

interface MacroTargetsModalProps {
  open: boolean;
  profile: Profile;
  autoTargets: Record<MacroKey, MacroBounds>;
  onClose: () => void;
  onSave: (config: MacroTargetsConfig) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface DraftTargetRow {
  isAuto: boolean;
  minText: string;
  maxText: string;
}

function parseOptionalDecimal(raw: string): {
  value: number | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: null };
  const normalized = trimmed.replace(/\s+/g, '').replace(',', '.');
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num)) {
    return { value: null, error: 'Nombre invalide.' };
  }
  if (num < 0) {
    return { value: null, error: 'Valeur négative interdite.' };
  }
  return { value: num, error: null };
}

function formatAutoReadout(
  bounds: MacroBounds,
  unit: string,
  decimals: number,
): string {
  if (bounds.min !== null && bounds.max !== null) {
    return `Auto : ${formatNumber(bounds.min, decimals)} – ${formatNumber(bounds.max, decimals)} ${unit}`;
  }
  if (bounds.min !== null) {
    return `Auto : min ${formatNumber(bounds.min, decimals)} ${unit}`;
  }
  if (bounds.max !== null) {
    return `Auto : max ${formatNumber(bounds.max, decimals)} ${unit}`;
  }
  return 'Auto : profil incomplet';
}

export function MacroTargetsModal({
  open,
  profile,
  autoTargets,
  onClose,
  onSave,
  onNotify,
}: MacroTargetsModalProps) {
  const [rows, setRows] = useState<Record<MacroKey, DraftTargetRow>>(() => {
    const initial = {} as Record<MacroKey, DraftTargetRow>;
    for (const key of MACRO_TARGET_ORDER) {
      initial[key] = { isAuto: true, minText: '', maxText: '' };
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const config = profile.macro_targets ?? {};
    const next = {} as Record<MacroKey, DraftTargetRow>;
    for (const key of MACRO_TARGET_ORDER) {
      const override = config[key];
      const isAuto = !override || override.isAuto !== false;
      next[key] = {
        isAuto,
        minText:
          !isAuto && override?.min !== null && override?.min !== undefined
            ? String(override.min)
            : '',
        maxText:
          !isAuto && override?.max !== null && override?.max !== undefined
            ? String(override.max)
            : '',
      };
    }
    setRows(next);
  }, [open, profile]);

  const validation = useMemo(() => {
    const errors: Partial<Record<MacroKey, string>> = {};
    const parsedConfig: MacroTargetsConfig = {};

    for (const key of MACRO_TARGET_ORDER) {
      const row = rows[key];
      if (!row || row.isAuto) {
        parsedConfig[key] = { isAuto: true, min: null, max: null };
        continue;
      }

      const minRes = parseOptionalDecimal(row.minText);
      const maxRes = parseOptionalDecimal(row.maxText);

      if (minRes.error) {
        errors[key] = `Min : ${minRes.error}`;
      } else if (maxRes.error) {
        errors[key] = `Max : ${maxRes.error}`;
      } else if (
        minRes.value !== null &&
        maxRes.value !== null &&
        minRes.value > maxRes.value
      ) {
        errors[key] = 'Le minimum ne peut pas dépasser le maximum.';
      }

      parsedConfig[key] = {
        isAuto: false,
        min: minRes.value,
        max: maxRes.value,
      };
    }

    return {
      errors,
      hasErrors: Object.keys(errors).length > 0,
      parsedConfig,
    };
  }, [rows]);

  if (!open) return null;

  const handleToggleAuto = (key: MacroKey, nextAuto: boolean) => {
    setRows((prev) => {
      const current = prev[key];
      if (nextAuto) {
        return {
          ...prev,
          [key]: { ...current, isAuto: true },
        };
      }
      // When switching from Auto to Custom and fields are empty, prefill with auto values for quick editing
      const auto = autoTargets[key];
      const shouldPrefill = !current.minText.trim() && !current.maxText.trim();
      return {
        ...prev,
        [key]: {
          isAuto: false,
          minText:
            shouldPrefill && auto.min !== null ? String(auto.min) : current.minText,
          maxText:
            shouldPrefill && auto.max !== null ? String(auto.max) : current.maxText,
        },
      };
    });
  };

  const handleFieldChange = (
    key: MacroKey,
    field: 'minText' | 'maxText',
    value: string,
  ) => {
    setRows((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const handleSubmit = async () => {
    if (validation.hasErrors) {
      onNotify('Corrigez les seuils invalides avant d’enregistrer.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSave(validation.parsedConfig);
      onNotify('Seuils enregistrés !', 'success');
      onClose();
    } catch {
      onNotify('Erreur lors de la sauvegarde des seuils.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex flex-col bg-[#f4f4f5]/95 dark:bg-[#09090b]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full w-full max-w-md flex-col bg-[var(--bg-card)]">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3 safe-pt">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">
              Seuils de {profile.name}
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Automatique (OMS / profil) ou personnalisé
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les réglages de seuils"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-4 pb-6">
          {MACRO_TARGET_ORDER.map((key) => {
            const meta = MACRO_TARGET_META[key];
            const row = rows[key];
            const auto = autoTargets[key];
            const rowError = validation.errors[key];

            return (
              <section
                key={key}
                className="space-y-2.5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {meta.label}{' '}
                        <span className="text-xs font-normal text-[var(--text-secondary)]">
                          ({meta.unit})
                        </span>
                      </h3>
                    </div>
                    <p className="mt-0.5 pl-4 text-[11px] text-[var(--text-secondary)]">
                      {meta.autoDescription}
                    </p>
                    {key === 'sugars' && (
                      <p className="mt-0.5 pl-4 text-[10px] text-[var(--text-muted)]">
                        Calculé selon l&apos;origine des sucres (0 % naturel, 50 % mixte, 100 % ajouté).
                      </p>
                    )}
                  </div>

                  <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={row.isAuto}
                      onChange={(e) => handleToggleAuto(key, e.target.checked)}
                      className="h-4 w-4 accent-[#10b981]"
                    />
                    <span>Automatique</span>
                  </label>
                </div>

                {row.isAuto ? (
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-300">
                    {formatAutoReadout(auto, meta.unit, meta.decimals)}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="flex min-w-0 flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 focus-within:border-[#10b981]">
                      <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                        Min (optionnel)
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.minText}
                        onChange={(e) =>
                          handleFieldChange(key, 'minText', e.target.value)
                        }
                        placeholder="Aucune"
                        className="mt-0.5 w-full bg-transparent text-[16px] font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 outline-none"
                      />
                    </label>
                    <label className="flex min-w-0 flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 focus-within:border-[#10b981]">
                      <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                        Max (optionnel)
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.maxText}
                        onChange={(e) =>
                          handleFieldChange(key, 'maxText', e.target.value)
                        }
                        placeholder="Aucune"
                        className="mt-0.5 w-full bg-transparent text-[16px] font-semibold tabular-nums text-[var(--text-primary)] placeholder-zinc-400 dark:placeholder-zinc-600 outline-none"
                      />
                    </label>
                  </div>
                )}

                {rowError && (
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400">
                    {rowError}
                  </p>
                )}
              </section>
            );
          })}
        </div>

        {/* Sticky Footer */}
        <footer className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || validation.hasErrors}
            className="w-full rounded-2xl bg-[#10b981] py-3 text-sm font-bold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Enregistrement...' : 'Enregistrer les seuils'}
          </button>
        </footer>
      </div>
    </div>
  );
}
