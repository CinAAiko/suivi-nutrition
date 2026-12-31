'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  DatabaseBackup,
  Disc3,
  Download,
  FileJson,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ToastBanner, type ToastState } from '@/components/ToastBanner';
import {
  DVD_TABLE_DESCRIPTORS,
  NUTRITION_TABLE_DESCRIPTORS,
  backupStorageMode,
  exportPortalBackup,
  getBackupFilename,
  getBackupFreshness,
  getLastBackupAt,
  getPortalTableCounts,
  parseBackupFile,
  restorePortalBackup,
  setLastBackupAt,
  type BackupSectionSelection,
  type DvdTableCounts,
  type NutritionTableCounts,
  type ParsedBackupFile,
  type PortalTableCountsResult,
  type RestoreMode,
  type RestoreProgressEvent,
  type RestoreSummaryResult,
} from '@/lib/backup';
import { supabaseConfigError } from '@/lib/supabase';

function formatCount(value: number): string {
  return new Intl.NumberFormat('fr-FR').format(value);
}

function formatDateTimeFr(iso: string | null): string {
  if (!iso) return 'Non renseignée';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

function sumCounts(counts: Record<string, number>): number {
  return Object.values(counts).reduce((acc, n) => acc + (n || 0), 0);
}

function downloadJsonFile(payload: unknown, filename: string): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BackupClient() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [lastBackupAt, setLastBackupAtState] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // Section 1: live counts
  const [counts, setCounts] = useState<PortalTableCountsResult | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);

  // Section 2: export
  const [exportSelection, setExportSelection] = useState<BackupSectionSelection>({
    nutrition: true,
    dvd: true,
  });
  const [exporting, setExporting] = useState(false);
  const [exportWarnings, setExportWarnings] = useState<string[]>([]);

  // Section 3: import & restore
  const [dragActive, setDragActive] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedBackup, setParsedBackup] = useState<ParsedBackupFile | null>(null);
  const [restoreSelection, setRestoreSelection] = useState<BackupSectionSelection>({
    nutrition: false,
    dvd: false,
  });
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] =
    useState<RestoreProgressEvent | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSummary, setRestoreSummary] =
    useState<RestoreSummaryResult | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4200);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const refreshCounts = useCallback(async () => {
    setLoadingCounts(true);
    setCountsError(null);
    if (supabaseConfigError) {
      setCountsError(supabaseConfigError);
      setLoadingCounts(false);
      return;
    }
    try {
      const result = await getPortalTableCounts();
      setCounts(result);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de charger les compteurs de la base.';
      console.error('[BackupClient] Erreur chargement compteurs:', err);
      setCountsError(msg);
    } finally {
      setLoadingCounts(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    setLastBackupAtState(getLastBackupAt());
    void refreshCounts();
  }, [refreshCounts]);

  const freshness = useMemo(
    () => (mounted ? getBackupFreshness(lastBackupAt) : null),
    [mounted, lastBackupAt],
  );

  const nutritionTotal = useMemo(
    () => (counts ? sumCounts(counts.nutrition) : 0),
    [counts],
  );
  const dvdTotal = useMemo(() => (counts ? sumCounts(counts.dvd) : 0), [counts]);

  const exportButtonLabel = useMemo(() => {
    if (exportSelection.nutrition && exportSelection.dvd) {
      return 'Télécharger la sauvegarde complète (.json)';
    }
    if (exportSelection.nutrition) {
      return 'Télécharger Nutrition seule (.json)';
    }
    if (exportSelection.dvd) {
      return 'Télécharger DVDthèque seule (.json)';
    }
    return 'Sélectionnez au moins une section';
  }, [exportSelection]);

  const predictedFilename = useMemo(() => {
    if (!exportSelection.nutrition && !exportSelection.dvd) return null;
    try {
      return getBackupFilename(exportSelection);
    } catch {
      return null;
    }
  }, [exportSelection]);

  const runExport = useCallback(
    async (selection: BackupSectionSelection, copyOnly = false) => {
      if (!selection.nutrition && !selection.dvd) {
        showToast('Cochez au moins une application à exporter.', 'error');
        return;
      }
      if (supabaseConfigError) {
        showToast(supabaseConfigError, 'error');
        return;
      }

      setExporting(true);
      setExportWarnings([]);
      try {
        const result = await exportPortalBackup(selection);
        if (result.warnings.length > 0) {
          setExportWarnings(result.warnings);
        }

        if (copyOnly) {
          const json = JSON.stringify(result.payload, null, 2);
          if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
            throw new Error(
              'Le presse-papiers n’est pas accessible sur ce navigateur. Utilisez le bouton Télécharger.',
            );
          }
          await navigator.clipboard.writeText(json);
          const iso = setLastBackupAt();
          setLastBackupAtState(iso);
          showToast(
            `JSON copié dans le presse-papiers (${result.filename}).`,
            'success',
          );
        } else {
          downloadJsonFile(result.payload, result.filename);
          const iso = setLastBackupAt();
          setLastBackupAtState(iso);
          showToast(`Sauvegarde téléchargée : ${result.filename}`, 'success');
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Erreur lors de la génération de la sauvegarde.';
        console.error('[BackupClient] Erreur export:', err);
        showToast(msg, 'error');
      } finally {
        setExporting(false);
      }
    },
    [showToast],
  );

  const loadBackupFile = useCallback(async (file: File) => {
    setParseError(null);
    setRestoreError(null);
    setRestoreSummary(null);
    setRestoreProgress(null);
    setParsedBackup(null);
    setSelectedFileName(file.name);

    try {
      const text = await file.text();
      const parsed = parseBackupFile(text);
      setParsedBackup(parsed);
      setRestoreSelection({
        nutrition: parsed.hasNutrition,
        dvd: parsed.hasDvd,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de lire ce fichier JSON.';
      setParseError(msg);
    }
  }, []);

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void loadBackupFile(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (dragActive) setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    void loadBackupFile(file);
  };

  const clearLoadedFile = () => {
    setSelectedFileName(null);
    setParseError(null);
    setParsedBackup(null);
    setRestoreSelection({ nutrition: false, dvd: false });
    setRestoreError(null);
    setRestoreSummary(null);
    setRestoreProgress(null);
  };

  const canStartRestore =
    Boolean(parsedBackup) &&
    !restoring &&
    (restoreSelection.nutrition || restoreSelection.dvd);

  const confirmDialogDescription = useMemo(() => {
    const parts: string[] = [];
    if (restoreSelection.nutrition && parsedBackup?.actualCounts.nutrition) {
      parts.push(
        `Suivi Nutrition & Quête (${formatCount(sumCounts(parsedBackup.actualCounts.nutrition))} lignes sur 8 tables)`,
      );
    }
    if (restoreSelection.dvd && parsedBackup?.actualCounts.dvd) {
      parts.push(
        `DVDthèque Famille (${formatCount(sumCounts(parsedBackup.actualCounts.dvd))} lignes sur 14 tables)`,
      );
    }
    const targetText = parts.join(' et ');

    if (restoreMode === 'replace') {
      return `ATTENTION — Mode Remplacement complet : toutes les données existantes pour ${targetText} seront DÉFINITIVEMENT SUPPRIMÉES puis remplacées par le contenu du fichier « ${selectedFileName ?? 'sauvegarde.json'} ».`;
    }
    return `Mode Fusion (upsert) : aucune donnée existante ne sera supprimée. Les enregistrements de ${targetText} seront ajoutés ou mis à jour depuis « ${selectedFileName ?? 'sauvegarde.json'} ».`;
  }, [parsedBackup, restoreMode, restoreSelection, selectedFileName]);

  const handleConfirmRestore = async () => {
    setConfirmOpen(false);
    if (!parsedBackup) return;
    if (supabaseConfigError) {
      showToast(supabaseConfigError, 'error');
      return;
    }

    setRestoring(true);
    setRestoreError(null);
    setRestoreSummary(null);
    setRestoreProgress({
      step: 'Validation préalable en mémoire...',
      completedSteps: 0,
      totalSteps: 1,
    });

    try {
      const summary = await restorePortalBackup(parsedBackup, {
        sections: restoreSelection,
        mode: restoreMode,
        onProgress: (event) => setRestoreProgress(event),
      });
      setRestoreSummary(summary);
      showToast(
        restoreMode === 'replace'
          ? 'Restauration par remplacement complet terminée.'
          : 'Restauration par fusion terminée.',
        'success',
      );
      await refreshCounts();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Erreur pendant la restauration des données.';
      console.error('[BackupClient] Erreur restauration:', err);
      setRestoreError(msg);
      showToast(msg, 'error');
    } finally {
      setRestoring(false);
    }
  };

  const progressPercent = useMemo(() => {
    if (!restoreProgress || restoreProgress.totalSteps <= 0) return 0;
    return Math.min(
      100,
      Math.round(
        (restoreProgress.completedSteps / restoreProgress.totalSteps) * 100,
      ),
    );
  }, [restoreProgress]);

  const renderPreviewTable = (
    title: string,
    descriptors: ReadonlyArray<{ key: string; label: string }>,
    actual: Record<string, number>,
    meta: Record<string, number | undefined> | undefined,
  ) => (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)]">{title}</span>
        <span className="text-[11px] font-semibold tabular-nums text-sky-700 dark:text-[#38bdf8]">
          {formatCount(sumCounts(actual))} lignes
        </span>
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {descriptors.map((desc) => {
          const countVal = actual[desc.key] ?? 0;
          const expected = meta?.[desc.key];
          const mismatch = expected !== undefined && expected !== countVal;
          return (
            <div
              key={desc.key}
              className="flex items-center justify-between gap-2 py-1.5 text-xs"
            >
              <span className="truncate text-zinc-700 dark:text-zinc-300">
                {desc.label}{' '}
                <code className="text-[10px] text-[var(--text-muted)]">{desc.key}</code>
              </span>
              <span
                className={`shrink-0 font-mono text-xs tabular-nums ${
                  mismatch ? 'text-amber-700 dark:text-amber-300' : 'text-zinc-800 dark:text-zinc-200'
                }`}
              >
                {formatCount(countVal)}
                {mismatch ? ` (meta: ${formatCount(expected)})` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-5 px-4 safe-pt safe-pb">
      <ToastBanner toast={toast} />

      {/* Header */}
      <header className="mt-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#38bdf8]/40 bg-[#38bdf8]/15 text-sky-700 dark:text-[#38bdf8]">
              <DatabaseBackup className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                Sauvegardes Portail
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Export JSON &amp; restauration complète ou par fusion (Nutrition &amp;
                DVDthèque)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <ThemeToggle compact />
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                backupStorageMode === 'supabase'
                  ? 'border-[#38bdf8]/40 bg-[#38bdf8]/10 text-sky-700 dark:text-[#7dd3fc]'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {backupStorageMode === 'supabase' ? (
                <Cloud className="h-3.5 w-3.5" />
              ) : (
                <HardDrive className="h-3.5 w-3.5" />
              )}
              {backupStorageMode === 'supabase'
                ? 'Supabase connecté'
                : 'Mode local'}
            </span>

            {freshness && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  freshness.status === 'fresh'
                    ? 'border-[#10b981]/40 bg-[#10b981]/10 text-emerald-700 dark:text-[#6ee7b7]'
                    : freshness.status === 'stale'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : 'border-[var(--border-subtle)] bg-zinc-100 dark:bg-zinc-900 text-[var(--text-secondary)]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {freshness.label}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Diagnostic / Error banner */}
      {countsError && (
        <section className="rounded-3xl border border-red-500/40 bg-red-50 p-4 dark:bg-[#231012]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
              <div>
                <h2 className="text-sm font-semibold text-red-800 dark:text-red-200">
                  Erreur de connexion aux données
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-red-700/90 dark:text-red-300/90">
                  {countsError}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refreshCounts()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-red-500/40 bg-red-500/15 px-3.5 py-2 text-xs font-semibold text-red-800 dark:text-red-200 hover:bg-red-500/25"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Réessayer
            </button>
          </div>
        </section>
      )}

      {/* Section 1 — État actuel des données */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              1. État actuel des données
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Comptage exact en base (8 tables Nutrition &amp; 14 tables DVDthèque).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void refreshCounts()}
            disabled={loadingCounts}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition hover:border-[#38bdf8]/60 hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-sky-700 dark:text-[#38bdf8] ${
                loadingCounts ? 'animate-spin' : ''
              }`}
            />
            Actualiser les compteurs
          </button>
        </div>

        {counts && counts.warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <ul className="space-y-1">
              {counts.warnings.map((w) => (
                <li key={w} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* Nutrition Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#10b981]/30 bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
                  <Utensils className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Suivi Nutrition &amp; Quête
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">8 tables</p>
                </div>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-[#6ee7b7]">
                {loadingCounts && !counts ? '…' : formatCount(nutritionTotal)}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {NUTRITION_TABLE_DESCRIPTORS.map((desc) => (
                <div
                  key={desc.key}
                  className="flex items-center justify-between gap-2 py-1.5 text-xs"
                >
                  <span className="truncate text-zinc-700 dark:text-zinc-300">
                    {desc.label}{' '}
                    <code className="text-[10px] text-[var(--text-muted)]">{desc.key}</code>
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                    {counts ? formatCount(counts.nutrition[desc.key]) : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* DVD Card */}
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#f59e0b]/30 bg-[#f59e0b]/15 text-amber-700 dark:text-[#f59e0b]">
                  <Disc3 className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    DVDthèque Famille
                  </h3>
                  <p className="text-[11px] text-[var(--text-muted)]">14 tables</p>
                </div>
              </div>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                {loadingCounts && !counts ? '…' : formatCount(dvdTotal)}
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {DVD_TABLE_DESCRIPTORS.map((desc) => {
                const isMissing = counts?.missingTables.includes(desc.key);
                return (
                  <div
                    key={desc.key}
                    className="flex items-center justify-between gap-2 py-1.5 text-xs"
                  >
                    <span className="truncate text-zinc-700 dark:text-zinc-300">
                      {desc.label}{' '}
                      <code className="text-[10px] text-[var(--text-muted)]">{desc.key}</code>
                      {isMissing && (
                        <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-700 dark:text-amber-300">
                          Absente
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                      {counts ? formatCount(counts.dvd[desc.key]) : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2 — Exporter en JSON */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4 sm:p-5">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">2. Exporter en JSON</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Export paginé complet (sans limite de 1 000 lignes) au format Portail
            Famille v1, ensemble ou par application.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 transition hover:border-[var(--border-strong)]">
            <input
              type="checkbox"
              checked={exportSelection.nutrition}
              onChange={(e) =>
                setExportSelection((prev) => ({
                  ...prev,
                  nutrition: e.target.checked,
                }))
              }
              className="mt-0.5 h-4 w-4 accent-[#38bdf8]"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                Suivi Nutrition &amp; Quête (8 tables)
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Profils, catalogue, recettes, repas, pesées et jours Quête.
              </div>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 transition hover:border-[var(--border-strong)]">
            <input
              type="checkbox"
              checked={exportSelection.dvd}
              onChange={(e) =>
                setExportSelection((prev) => ({
                  ...prev,
                  dvd: e.target.checked,
                }))
              }
              className="mt-0.5 h-4 w-4 accent-[#38bdf8]"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                DVDthèque Famille (14 tables)
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Membres, pièces, étagères, films/séries, saisons, visionnages et
                tirage.
              </div>
            </div>
          </label>
        </div>

        <button
          type="button"
          onClick={() => void runExport(exportSelection, false)}
          disabled={
            exporting || (!exportSelection.nutrition && !exportSelection.dvd)
          }
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#38bdf8] px-4 py-3.5 text-sm font-bold text-black shadow-lg shadow-[#38bdf8]/20 transition hover:bg-[#7dd3fc] active:scale-[0.99] disabled:opacity-45"
        >
          <Download className="h-4 w-4" />
          {exporting ? 'Préparation de la sauvegarde...' : exportButtonLabel}
        </button>

        {predictedFilename && (
          <p className="text-center font-mono text-[11px] text-[var(--text-muted)]">
            Fichier généré : <span className="text-zinc-700 dark:text-zinc-300">{predictedFilename}</span>
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void runExport({ nutrition: true, dvd: false }, false)}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition hover:border-[#10b981]/60 hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <Utensils className="h-3.5 w-3.5 text-emerald-700 dark:text-[#10b981]" />
            Nutrition seule
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void runExport({ nutrition: false, dvd: true }, false)}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition hover:border-[#f59e0b]/60 hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <Disc3 className="h-3.5 w-3.5 text-amber-700 dark:text-[#f59e0b]" />
            DVDthèque seule
          </button>

          <button
            type="button"
            disabled={
              exporting || (!exportSelection.nutrition && !exportSelection.dvd)
            }
            onClick={() => void runExport(exportSelection, true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 transition hover:border-[#38bdf8]/60 hover:text-[var(--text-primary)] disabled:opacity-45"
          >
            <Copy className="h-3.5 w-3.5 text-sky-700 dark:text-[#38bdf8]" />
            Copier le JSON
          </button>
        </div>

        {exportWarnings.length > 0 && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <ul className="space-y-1">
              {exportWarnings.map((w) => (
                <li key={w} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Section 3 — Restaurer depuis un fichier JSON */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4 sm:p-5">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            3. Restaurer depuis un fichier JSON
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Compatible avec les exports unifiés, séparés (Nutrition ou DVDthèque)
            et les anciens exports individuels des réglages. Validation intégrale en
            mémoire avant toute modification.
          </p>
        </div>

        {/* Dropzone / file picker */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
            dragActive
              ? 'border-[#38bdf8] bg-[#38bdf8]/10'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[#38bdf8]/60 hover:bg-zinc-200/70 dark:hover:bg-zinc-100 dark:bg-zinc-900/60'
          }`}
        >
          <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#38bdf8]/15 text-sky-700 dark:text-[#38bdf8]">
            <Upload className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {selectedFileName
              ? selectedFileName
              : 'Choisir un fichier .json ou le déposer ici'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Sélecteur natif sur mobile, glisser-déposer sur ordinateur
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileInputChange}
            className="hidden"
          />
        </div>

        {parseError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-500/40 bg-red-50 p-3.5 text-xs text-red-800 dark:bg-[#231012] dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Fichier rejeté</p>
              <p className="mt-0.5 leading-relaxed text-red-700/90 dark:text-red-300/90">
                {parseError}
              </p>
            </div>
          </div>
        )}

        {/* Preview before restore */}
        {parsedBackup && (
          <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-zinc-100/80 dark:bg-zinc-950/50 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#38bdf8]/30 bg-[#38bdf8]/15 text-sky-700 dark:text-[#38bdf8]">
                  <FileJson className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {parsedBackup.formatLabel}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    Exporté le :{' '}
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {formatDateTimeFr(parsedBackup.exportedAt)}
                    </span>
                    {parsedBackup.storageMode
                      ? ` · Source : ${parsedBackup.storageMode}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearLoadedFile}
                disabled={restoring}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" />
                Retirer
              </button>
            </div>

            {parsedBackup.countMismatches.length > 0 && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <p className="font-semibold">
                  Écart détecté par rapport aux métadonnées (meta.counts) :
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-800/90 dark:text-amber-200/90">
                  {parsedBackup.countMismatches.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Section checkboxes to restore */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Sections à restaurer
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {parsedBackup.hasNutrition && (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={restoreSelection.nutrition}
                      disabled={restoring}
                      onChange={(e) =>
                        setRestoreSelection((prev) => ({
                          ...prev,
                          nutrition: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#38bdf8]"
                    />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Suivi Nutrition &amp; Quête (8 tables)
                    </span>
                  </label>
                )}

                {parsedBackup.hasDvd && (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={restoreSelection.dvd}
                      disabled={restoring}
                      onChange={(e) =>
                        setRestoreSelection((prev) => ({
                          ...prev,
                          dvd: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#38bdf8]"
                    />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      DVDthèque Famille (14 tables)
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Table-by-table preview */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {parsedBackup.actualCounts.nutrition &&
                renderPreviewTable(
                  'Nutrition (8 tables)',
                  NUTRITION_TABLE_DESCRIPTORS,
                  parsedBackup.actualCounts.nutrition,
                  parsedBackup.metaCounts?.nutrition,
                )}
              {parsedBackup.actualCounts.dvd &&
                renderPreviewTable(
                  'DVDthèque (14 tables)',
                  DVD_TABLE_DESCRIPTORS,
                  parsedBackup.actualCounts.dvd,
                  parsedBackup.metaCounts?.dvd,
                )}
            </div>

            {/* Segmented control: merge vs replace */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Mode de restauration
              </p>
              <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1">
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => setRestoreMode('merge')}
                  className={`rounded-xl py-2.5 text-xs font-semibold transition ${
                    restoreMode === 'merge'
                      ? 'bg-[#38bdf8]/20 text-sky-700 dark:text-[#7dd3fc]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Fusion (upsert)
                </button>
                <button
                  type="button"
                  disabled={restoring}
                  onClick={() => setRestoreMode('replace')}
                  className={`rounded-xl py-2.5 text-xs font-semibold transition ${
                    restoreMode === 'replace'
                      ? 'bg-red-500/20 text-red-700 dark:text-red-300'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Remplacement complet
                </button>
              </div>
              <p
                className={`text-[11px] leading-relaxed ${
                  restoreMode === 'replace' ? 'text-red-700/90 dark:text-red-300/90' : 'text-[var(--text-secondary)]'
                }`}
              >
                {restoreMode === 'merge'
                  ? 'Ne supprime aucune donnée existante. Ajoute les nouvelles lignes et met à jour celles qui partagent la même clé primaire ou contrainte d’unicité.'
                  : 'Supprime intégralement les données existantes des sections cochées (enfants → parents), puis réinsère le fichier par lots (parents → enfants).'}
              </p>
            </div>

            {/* Action button */}
            <button
              type="button"
              disabled={!canStartRestore}
              onClick={() => setConfirmOpen(true)}
              className={`flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-bold transition active:scale-[0.99] disabled:opacity-45 ${
                restoreMode === 'replace'
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'bg-[#38bdf8] text-black hover:bg-[#7dd3fc]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              {restoreMode === 'replace'
                ? 'Remplacer les données sélectionnées...'
                : 'Fusionner les données sélectionnées...'}
            </button>
          </div>
        )}

        {/* Restore progress */}
        {restoring && restoreProgress && (
          <div className="space-y-2 rounded-2xl border border-[#38bdf8]/40 bg-[#38bdf8]/10 p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-sky-700 dark:text-[#7dd3fc]">
              <span className="truncate">{restoreProgress.step}</span>
              <span className="shrink-0 font-mono tabular-nums">
                {progressPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900">
              <div
                className="h-full rounded-full bg-[#38bdf8] transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {restoreError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-red-500/40 bg-red-50 p-3.5 text-xs text-red-800 dark:bg-[#231012] dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <p className="font-semibold">Restauration interrompue</p>
              <p className="mt-0.5 leading-relaxed text-red-700/90 dark:text-red-300/90">
                {restoreError}
              </p>
            </div>
          </div>
        )}

        {/* Final restore summary */}
        {restoreSummary && (
          <div className="space-y-3 rounded-2xl border border-[#10b981]/40 bg-emerald-50 p-4 dark:bg-[#0d1f19]">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-[#6ee7b7]">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700 dark:text-[#10b981]" />
              <span>
                Restauration réussie (
                {restoreSummary.mode === 'replace'
                  ? 'Remplacement complet'
                  : 'Fusion upsert'}
                )
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {restoreSummary.restoredNutrition && (
                <SummaryCard
                  label="Nutrition restaurée"
                  counts={restoreSummary.restoredNutrition}
                />
              )}
              {restoreSummary.restoredDvd && (
                <SummaryCard
                  label="DVDthèque restaurée"
                  counts={restoreSummary.restoredDvd}
                />
              )}
            </div>

            {restoreSummary.warnings.length > 0 && (
              <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-200">
                {restoreSummary.warnings.map((w) => (
                  <li key={w} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmOpen}
        tone={restoreMode === 'replace' ? 'danger' : 'accent'}
        title={
          restoreMode === 'replace'
            ? 'Confirmer le remplacement complet ?'
            : 'Confirmer la fusion (upsert) ?'
        }
        description={confirmDialogDescription}
        confirmLabel={
          restoreMode === 'replace'
            ? 'Supprimer & Remplacer'
            : 'Lancer la fusion'
        }
        cancelLabel="Annuler"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmRestore()}
      />
    </main>
  );
}

function SummaryCard({
  label,
  counts,
}: {
  label: string;
  counts: NutritionTableCounts | DvdTableCounts;
}) {
  return (
    <div className="rounded-xl border border-[#10b981]/30 bg-white/70 px-3 py-2 text-xs dark:bg-black/25">
      <div className="font-semibold text-[var(--text-primary)]">{label}</div>
      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-700 dark:text-[#6ee7b7]">
        {formatCount(sumCounts(counts))} lignes traitées
      </div>
    </div>
  );
}
