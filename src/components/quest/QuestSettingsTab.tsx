'use client';

import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Scale } from 'lucide-react';
import type { Profile, WeightLog } from '@/types';
import { DEFAULT_ACTIVITY_FACTOR, KCAL_PER_KG } from '@/lib/constants';
import {
  addDaysLocalDate,
  calculateAgeFromBirthDate,
  formatFrenchShortDate,
  getTodayLocalDate,
} from '@/lib/dates';
import { formatNumber, parseDecimalInput, roundMacro } from '@/lib/nutrition';
import { calculateBMR, calculateDailyBaseline } from '@/lib/quest';

interface QuestSettingsTabProps {
  profile: Profile;
  weightLogs: WeightLog[];
  onSaveProfile: (patch: Partial<Omit<Profile, 'id' | 'created_at'>>) => Promise<void>;
  onAddWeightLog: (weightKg: number, localDate?: string) => Promise<void>;
  onRecalculateAll: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function QuestSettingsTab({
  profile,
  weightLogs,
  onSaveProfile,
  onAddWeightLog,
  onRecalculateAll,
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

  const latestLog = weightLogs[0] ?? null;

  return (
    <div className="space-y-4">
      {/* 1. Objectifs de poids */}
      <section className="space-y-4 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Objectifs de poids
        </h2>

        {/* Poids de départ J0 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">
              Poids de départ (J0)
            </span>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="decimal"
                value={startWeight}
                onChange={(e) => setStartWeight(e.target.value)}
                placeholder="ex. 104.0"
                className="w-24 rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-1.5 text-right text-sm font-bold tabular-nums text-white outline-none focus:border-[#f97316]"
              />
              <span className="text-xs text-zinc-400">kg</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button
                key={`s-${d}`}
                type="button"
                onClick={() => stepValue(startWeight, setStartWeight, d)}
                className="rounded-xl border border-[#27272a] bg-zinc-950 py-1.5 text-[11px] font-semibold text-zinc-300 active:bg-zinc-800"
              >
                {d > 0 ? `+${d}` : d} kg
              </button>
            ))}
          </div>
        </div>

        {/* Poids objectif */}
        <div className="space-y-2 border-t border-[#27272a]/70 pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">
              Poids objectif
            </span>
            <div className="flex items-center gap-1">
              <input
                type="text"
                inputMode="decimal"
                value={targetWeight}
                onChange={(e) => setTargetWeight(e.target.value)}
                placeholder="ex. 85.0"
                className="w-24 rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-1.5 text-right text-sm font-bold tabular-nums text-white outline-none focus:border-[#f97316]"
              />
              <span className="text-xs text-zinc-400">kg</span>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[-1, -0.1, 0.1, 1].map((d) => (
              <button
                key={`t-${d}`}
                type="button"
                onClick={() => stepValue(targetWeight, setTargetWeight, d)}
                className="rounded-xl border border-[#27272a] bg-zinc-950 py-1.5 text-[11px] font-semibold text-zinc-300 active:bg-zinc-800"
              >
                {d > 0 ? `+${d}` : d} kg
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#27272a] bg-zinc-950/70 p-3 text-center">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
              Delta à perdre
            </div>
            <div className="text-base font-extrabold tabular-nums text-[#f97316]">
              {deltaKg > 0 ? `−${formatNumber(deltaKg, 1)} kg` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
              Delta calories (7 700/kg)
            </div>
            <div className="text-base font-extrabold tabular-nums text-[#eab308]">
              {deltaKcal > 0 ? `${formatNumber(deltaKcal, 0)} kcal` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Date de départ (J0) */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Date de départ (J0)
        </h2>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2.5 text-xs font-medium text-white outline-none focus:border-[#f97316]"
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
              className="rounded-xl border border-[#27272a] bg-zinc-950 py-1.5 text-[10px] font-semibold text-zinc-300 active:bg-zinc-800"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      {/* 3. Poids actuel (saisie manuelle uniquement) */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-400">
            <Scale className="h-3.5 w-3.5 text-[#22d3ee]" />
            Poids actuel (saisie manuelle)
          </h2>
          {latestLog && (
            <span className="text-[10px] text-zinc-500">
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
            className="flex-1 rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2.5 text-sm font-bold tabular-nums text-white outline-none focus:border-[#22d3ee]"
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
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Paramètres physiologiques &amp; Formules
        </h2>

        <div>
          <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-500">
            Nom du profil
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-[#f97316]"
          />
        </div>

        <div className="grid grid-cols-2 rounded-2xl border border-[#27272a] bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => setSex('male')}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              sex === 'male' ? 'bg-[#3b82f6]/20 text-[#38bdf8]' : 'text-zinc-400'
            }`}
          >
            Homme
          </button>
          <button
            type="button"
            onClick={() => setSex('female')}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              sex === 'female' ? 'bg-pink-500/20 text-pink-300' : 'text-zinc-400'
            }`}
          >
            Femme
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-500">
              Taille (cm)
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={heightCm}
              onChange={(e) => setHeightCm(e.target.value)}
              placeholder="ex. 178"
              className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs font-semibold tabular-nums text-white outline-none focus:border-[#f97316]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-500">
              Date de naissance {age !== null ? `(${age} ans)` : ''}
            </label>
            <input
              type="date"
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-[#f97316]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-500">
              Facteur d&apos;activité
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={activityFactor}
              onChange={(e) => setActivityFactor(e.target.value)}
              className="w-full rounded-xl border border-[#27272a] bg-zinc-950 px-3 py-2 text-xs font-semibold tabular-nums text-white outline-none focus:border-[#f97316]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-500">
              Équivalent graisse
            </label>
            <div className="rounded-xl border border-[#27272a] bg-zinc-950/60 px-3 py-2 text-xs font-semibold text-zinc-400">
              7 700 kcal / kg
            </div>
          </div>
        </div>
      </section>

      {/* 5. Encart récapitulatif Mifflin-St Jeor */}
      <section className="space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
          Formule de Mifflin-St Jeor
        </h2>
        <p className="rounded-xl bg-zinc-950/80 px-3 py-2 font-mono text-[10px] leading-relaxed text-zinc-400">
          {sex === 'male'
            ? 'Homme : 10 × poids(kg) + 6.25 × taille(cm) − 5 × âge + 5'
            : 'Femme : 10 × poids(kg) + 6.25 × taille(cm) − 5 × âge − 161'}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[#3b82f6]/40 bg-[#3b82f6]/10 p-3">
            <div className="text-[10px] font-bold uppercase text-[#38bdf8]">
              BMR (Repos strict)
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#38bdf8]">
              {previewBmr !== null ? `${formatNumber(previewBmr, 0)} kcal` : '—'}
            </div>
          </div>
          <div className="rounded-2xl border border-[#f97316]/40 bg-[#f97316]/10 p-3">
            <div className="text-[10px] font-bold uppercase text-[#fb923c]">
              Socle Quotidien (×{formatNumber(parsedActivity, 2)})
            </div>
            <div className="mt-1 text-lg font-extrabold tabular-nums text-[#f97316]">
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
    </div>
  );
}
