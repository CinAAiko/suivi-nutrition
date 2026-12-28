'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, RefreshCw, Scale, Upload } from 'lucide-react';
import type { BackupPayload, Profile, WeightLog } from '@/types';
import { DEFAULT_ACTIVITY_FACTOR, KCAL_PER_KG } from '@/lib/constants';
import {
  addDaysLocalDate,
  calculateAgeFromBirthDate,
  formatFrenchShortDate,
  getTodayLocalDate,
} from '@/lib/dates';
import { formatNumber, parseDecimalInput, roundMacro } from '@/lib/nutrition';
import {
  exportAllData,
  importAllData,
  validateBackupPayload,
} from '@/lib/dataStore';
import { calculateBMR, calculateDailyBaseline } from '@/lib/quest';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface QuestSettingsTabProps {
  profile: Profile;
  weightLogs: WeightLog[];
  onSaveProfile: (patch: Partial<Omit<Profile, 'id' | 'created_at'>>) => Promise<void>;
  onAddWeightLog: (weightKg: number, localDate?: string) => Promise<void>;
  onRecalculateAll: () => Promise<void>;
  onDataRestored: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function QuestSettingsTab({
  profile,
  weightLogs,
  onSaveProfile,
  onAddWeightLog,
  onRecalculateAll,
  onDataRestored,
  onNotify,
}: QuestSettingsTabProps) {
  const [name, setName] = useState(profile.name);
  const [sex, setSex] = useState<'male' | 'female'>(profile.sex ?? 'male');
  const [heightCm, setHeightCm] = useState(
    profile.height_cm ? String(profile.height_cm) : '',
  );
  const [birthDate, setBirthDate] = useState(profile.birth_date ?? '');
  const [activityFactor, setActivityFactor] = useState(
    String(profile.activity_factor || DEFAULT_ACTIVITY_FACTOR),
  );
  const [startWeight, setStartWeight] = useState(
    profile.start_weight_kg ? String(profile.start_weight_kg) : '',
  );
  const [targetWeight, setTargetWeight] = useState(
    profile.target_weight_kg ? String(profile.target_weight_kg) : '',
  );
  const [startDate, setStartDate] = useState(
    profile.start_date || getTodayLocalDate(),
  );
  const [manualWeight, setManualWeight] = useState(
    profile.current_weight_kg ? String(profile.current_weight_kg) : '',
  );
  const [saving, setSaving] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setName(profile.name);
    setSex(profile.sex ?? 'male');
    setHeightCm(profile.height_cm ? String(profile.height_cm) : '');
    setBirthDate(profile.birth_date ?? '');
    setActivityFactor(String(profile.activity_factor || DEFAULT_ACTIVITY_FACTOR));
    setStartWeight(profile.start_weight_kg ? String(profile.start_weight_kg) : '');
    setTargetWeight(
      profile.target_weight_kg ? String(profile.target_weight_kg) : '',
    );
    setStartDate(profile.start_date || getTodayLocalDate());
    setManualWeight(
      profile.current_weight_kg ? String(profile.current_weight_kg) : '',
    );
  }, [profile]);

  const parsedStartW = parseDecimalInput(startWeight);
  const parsedTargetW = parseDecimalInput(targetWeight);
  const parsedHeight = parseDecimalInput(heightCm);
  const parsedActivity = parseDecimalInput(activityFactor) || DEFAULT_ACTIVITY_FACTOR;

  const age = useMemo(() => calculateAgeFromBirthDate(birthDate), [birthDate]);
  const previewBmr = useMemo(
    () =>
      calculateBMR({
        sex,
        height_cm: parsedHeight > 0 ? parsedHeight : null,
        birth_date: birthDate || null,
        current_weight_kg:
          profile.current_weight_kg ?? (parsedStartW > 0 ? parsedStartW : null),
        start_weight_kg: parsedStartW > 0 ? parsedStartW : null,
      }),
    [sex, parsedHeight, birthDate, profile.current_weight_kg, parsedStartW],
  );
  const previewBaseline = useMemo(
    () =>
      calculateDailyBaseline({
        sex,
        height_cm: parsedHeight > 0 ? parsedHeight : null,
        birth_date: birthDate || null,
        current_weight_kg:
          profile.current_weight_kg ?? (parsedStartW > 0 ? parsedStartW : null),
        start_weight_kg: parsedStartW > 0 ? parsedStartW : null,
        activity_factor: parsedActivity,
      }),
    [
      sex,
      parsedHeight,
      birthDate,
      profile.current_weight_kg,
      parsedStartW,
      parsedActivity,
    ],
  );

  const deltaKg =
    parsedStartW > 0 && parsedTargetW > 0 && parsedStartW > parsedTargetW
      ? roundMacro(parsedStartW - parsedTargetW, 1)
      : 0;
  const deltaKcal = Math.round(deltaKg * KCAL_PER_KG);

  const stepValue = (
    currentRaw: string,
    setter: (v: string) => void,
    delta: number,
  ) => {
    const current = parseDecimalInput(currentRaw);
    const next = Math.max(0, roundMacro(current + delta, 1));
    setter(String(next));
  };

  const handleApplyManualWeight = async () => {
    const weight = parseDecimalInput(manualWeight);
    if (weight <= 20 || weight > 350) {
      onNotify('Veuillez saisir un poids valide (entre 20 et 350 kg).', 'error');
      return;
    }
    setSaving(true);
    try {
      await onAddWeightLog(roundMacro(weight, 1), getTodayLocalDate());
      onNotify(`Poids actuel enregistré : ${formatNumber(weight, 1)} kg`, 'success');
    } catch {
      onNotify("Erreur lors de l'enregistrement du poids.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndSync = async () => {
    if (!name.trim()) {
      onNotify('Le nom du profil ne peut pas être vide.', 'error');
      return;
    }
    setSaving(true);
    try {
      await onSaveProfile({
        name: name.trim(),
        sex,
        height_cm: parsedHeight > 0 ? parsedHeight : null,
        birth_date: birthDate || null,
        activity_factor: parsedActivity,
        start_weight_kg: parsedStartW > 0 ? roundMacro(parsedStartW, 1) : null,
        target_weight_kg: parsedTargetW > 0 ? roundMacro(parsedTargetW, 1) : null,
        start_date: startDate || getTodayLocalDate(),
      });
      await onRecalculateAll();
      onNotify('Réglages enregistrés et Quête recalculée !', 'success');
    } catch {
      onNotify('Erreur lors de la sauvegarde des réglages.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = async () => {
    setSaving(true);
    try {
      const payload = await exportAllData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `suivi-sauvegarde-${getTodayLocalDate()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('Sauvegarde JSON exportée.', 'success');
    } catch {
      onNotify("Erreur lors de l'export JSON.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateBackupPayload(JSON.parse(text));
      setPendingBackup(parsed);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Fichier JSON invalide.',
        'error',
      );
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingBackup) return;
    const backup = pendingBackup;
    setPendingBackup(null);
    setSaving(true);
    try {
      await importAllData(backup);
      await onDataRestored();
      onNotify('Données restaurées avec succès !', 'success');
    } catch {
      onNotify("Erreur lors de la restauration JSON.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const latestLog = weightLogs[0] ?? null;

  return (
    <div className="space-y-4">
      {/* 1. Objectifs de poids */}
      <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Objectifs de poids
        </h2>

        {/* Poids de départ J0 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
              Poids de départ (J0)
            </span>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="decimal"
                value={startWeight}
                onChange={(e) => setStartWeight(e.target.value)}
                placeholder="ex. 104.0"
                className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-right text-sm font-bold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#f97316]"
              />
              <span className="text-xs text-[var(--text-secondary)]">kg</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button
                key={`s-${d}`}
                type="button"
                onClick={() => stepValue(startWeight, setStartWeight, d)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
              >
                {d > 0 ? `+${d}` : d} kg
              </button>
            ))}
          </div>
        </div>

        {/* Poids objectif */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
              Poids objectif
            </span>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="decimal"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
                placeholder="ex. 85.0"
                className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-right text-sm font-bold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#f97316]"
              />
              <span className="text-xs text-[var(--text-secondary)]">kg</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button
                key={`t-${d}`}
                type="button"
                onClick={() => stepValue(targetWeight, setTargetWeight, d)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
              >
                {d > 0 ? `+${d}` : d} kg
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-center">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Delta à perdre
            </div>
            <div className="text-base font-extrabold tabular-nums text-orange-600 dark:text-[#f97316]">
              {deltaKg > 0 ? `−${formatNumber(deltaKg, 1)} kg` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Delta calories (7 700/kg)
            </div>
            <div className="text-base font-extrabold tabular-nums text-yellow-700 dark:text-[#eab308]">
              {deltaKcal > 0 ? `${formatNumber(deltaKcal, 0)} kcal` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Date de départ (J0) */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Date de départ (J0)
        </h2>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[#f97316]"
        />
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { label: "Aujourd'hui", offset: 0 },
            { label: 'Hier', offset: -1 },
            { label: '−7 jours', offset: -7 },
            { label: '−14 jours', offset: -14 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setStartDate(addDaysLocalDate(getTodayLocalDate(), preset.offset))
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 text-[10px] font-semibold text-zinc-700 dark:text-zinc-300 active:bg-zinc-200 dark:active:bg-zinc-200 dark:bg-zinc-800"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {/* 3. Poids actuel (saisie manuelle uniquement) */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <Scale className="h-3.5 w-3.5 text-cyan-700 dark:text-[#22d3ee]" />
            Poids actuel (saisie manuelle)
          </h2>
          {latestLog && (
            <span className="text-[10px] text-[var(--text-muted)]">
              Dernier : {formatNumber(latestLog.weight_kg, 1)} kg (
              {formatFrenchShortDate(latestLog.local_date)})
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="decimal"
            value={manualWeight}
            onChange={(e) => setManualWeight(e.target.value)}
            placeholder="ex. 102.4"
            className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm font-bold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#22d3ee]"
          />
          <button
            type="button"
            onClick={handleApplyManualWeight}
            disabled={saving}
            className="rounded-xl bg-[#22d3ee] px-4 py-2.5 text-xs font-bold text-black disabled:opacity-50"
          >
            Appliquer
          </button>
        </div>
      </section>

      {/* 4. Paramètres physiologiques & Formules */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Paramètres physiologiques &amp; Formules
        </h2>

        <div>
          <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
            Nom du profil
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#f97316]"
          />
        </div>

        <div className="grid grid-cols-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={() => setSex('male')}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              sex === 'male' ? 'bg-[#3b82f6]/20 text-sky-700 dark:text-[#38bdf8]' : 'text-[var(--text-secondary)]'
            }`}
          >
            Homme
          </button>
          <button
            type="button"
            onClick={() => setSex('female')}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              sex === 'female' ? 'bg-pink-500/20 text-pink-300' : 'text-[var(--text-secondary)]'
            }`}
          >
            Femme
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Taille (cm)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              placeholder="ex. 178"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#f97316]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Date de naissance {age !== null ? `(${age} ans)` : ''}
            </label>
            <input
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[#f97316]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Facteur d&apos;activité
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={activityFactor}
              onChange={(e) => setActivityFactor(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--text-primary)] outline-none focus:border-[#f97316]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-[var(--text-muted)]">
              Équivalent graisse
            </label>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-secondary)]">
              7 700 kcal / kg
            </div>
          </div>
        </div>
      </section>

      {/* 5. Encart récapitulatif Mifflin-St Jeor */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Formule de Mifflin-St Jeor
        </h2>
        <p className="rounded-xl bg-[var(--bg-surface)] px-3 py-2 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          {sex === 'male'
            ? 'Homme : 10 × poids(kg) + 6.25 × taille(cm) − 5 × âge + 5'
            : 'Femme : 10 × poids(kg) + 6.25 × taille(cm) − 5 × âge − 161'}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[#3b82f6]/40 bg-[#3b82f6]/10 p-3">
            <div className="text-[10px] font-bold uppercase text-sky-700 dark:text-[#38bdf8]">
              BMR (Repos strict)
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-sky-700 dark:text-[#38bdf8]">
              {previewBmr !== null ? `${formatNumber(previewBmr, 0)} kcal` : '—'}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f97316]/40 bg-[#f97316]/10 p-3">
            <div className="text-[10px] font-bold uppercase text-orange-700 dark:text-[#fb923c]">
              Socle Quotidien (×{formatNumber(parsedActivity, 2)})
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-orange-600 dark:text-[#f97316]">
              {previewBaseline !== null
                ? `${formatNumber(previewBaseline, 0)} kcal`
                : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* 6. Bouton Recalculer et synchroniser tout */}
      <button
        type="button"
        onClick={handleSaveAndSync}
        disabled={saving}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#f97316] py-3.5 text-sm font-bold text-black shadow-lg shadow-[#f97316]/25 transition active:scale-[0.99] disabled:opacity-50"
      >
        <RefreshCw className={`h-4 w-4 ${saving ? 'animate-spin' : ''}`} />
        Recalculer et synchroniser tout
      </button>

      {/* 7. Sauvegarde Export / Import JSON */}
      <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-4">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Sauvegarde &amp; Restauration (JSON)
          </h2>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Exporte ou restaure l&apos;ensemble des données (2 profils, aliments,
            recettes, repas, pesées et réglages Quête).
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#10b981] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700 dark:text-[#10b981]" />
            Exporter JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-[#f97316] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 text-orange-600 dark:text-[#f97316]" />
            Importer JSON
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFileChange}
          className="hidden"
        />
      </section>

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        title="Restaurer cette sauvegarde ?"
        description={`Cette action remplacera toutes les données actuelles (${pendingBackup?.profiles.length ?? 0} profils, ${pendingBackup?.foods.length ?? 0} aliments, ${pendingBackup?.recipes.length ?? 0} recettes, ${pendingBackup?.meals.length ?? 0} repas).`}
        confirmLabel="Écraser & Restaurer"
        onCancel={() => setPendingBackup(null)}
        onConfirm={handleConfirmImport}
      />
    </div>
  );
}
