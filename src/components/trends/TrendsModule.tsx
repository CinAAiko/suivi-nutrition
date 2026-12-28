'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  DailyMacroRow,
  DeficitDisplayMode,
  Profile,
  QuestDaySetting,
  TrendsScale,
  TrendsTab,
  WeightLog,
} from '@/types';
import { getDailyMacros } from '@/lib/dataStore';
import { addDaysLocalDate, getTodayLocalDate } from '@/lib/dates';
import { buildTrendsSeries, computeDeficitKpis } from '@/lib/stats';
import { DeficitTrendsTab } from './DeficitTrendsTab';
import { MacrosWeightTrendsTab } from './MacrosWeightTrendsTab';

export interface CachedProfileTrends {
  loadedFromDate: string;
  version: number;
  dailyMacrosByDate: Map<string, DailyMacroRow>;
}

interface TrendsModuleProps {
  profile: Profile;
  activeTab: TrendsTab;
  weightLogs: WeightLog[];
  daySettings: QuestDaySetting[];
  cacheRef: React.MutableRefObject<Map<string, CachedProfileTrends>>;
  dataVersion: number;
  onRefreshProfileData: () => Promise<void>;
  onOpenQuestSettings: () => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const MAX_HISTORY_DAYS = 365 * 5;

export function TrendsModule({
  profile,
  activeTab,
  weightLogs,
  daySettings,
  cacheRef,
  dataVersion,
  onRefreshProfileData,
  onOpenQuestSettings,
  onNotify,
}: TrendsModuleProps) {
  const today = getTodayLocalDate();
  const maxEarliestDate = addDaysLocalDate(today, -MAX_HISTORY_DAYS);

  const [scale, setScale] = useState<TrendsScale>('M');
  const [displayMode, setDisplayMode] = useState<DeficitDisplayMode>('avg');
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false);
  const [loadedFromDate, setLoadedFromDate] = useState<string>(() =>
    addDaysLocalDate(today, -365),
  );
  const [dailyMacros, setDailyMacros] = useState<DailyMacroRow[]>([]);

  const applyCachedEntry = useCallback((entry: CachedProfileTrends) => {
    setLoadedFromDate(entry.loadedFromDate);
    setDailyMacros(
      [...entry.dailyMacrosByDate.values()].sort((a, b) =>
        a.local_date.localeCompare(b.local_date),
      ),
    );
  }, []);

  // Single grouped load per profile_id (reused from memory cache when version matches)
  useEffect(() => {
    let active = true;
    const cached = cacheRef.current.get(profile.id);
    if (cached && cached.version === dataVersion) {
      applyCachedEntry(cached);
      setLoading(false);
      return;
    }

    const fromDate =
      cached && cached.loadedFromDate < addDaysLocalDate(today, -365)
        ? cached.loadedFromDate
        : addDaysLocalDate(today, -365);

    setLoading(true);
    getDailyMacros(profile.id, fromDate, today)
      .then((rows) => {
        if (!active) return;
        const map = new Map<string, DailyMacroRow>();
        for (const r of rows) {
          map.set(r.local_date, r);
        }
        const entry: CachedProfileTrends = {
          loadedFromDate: fromDate,
          version: dataVersion,
          dailyMacrosByDate: map,
        };
        cacheRef.current.set(profile.id, entry);
        applyCachedEntry(entry);
      })
      .catch(() => {
        if (active) {
          onNotify('Erreur lors du chargement des tendances.', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile.id, dataVersion, today, cacheRef, applyCachedEntry, onNotify]);

  // Manual refresh button
  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      const [rows] = await Promise.all([
        getDailyMacros(profile.id, loadedFromDate, today),
        onRefreshProfileData(),
      ]);
      const map = new Map<string, DailyMacroRow>();
      for (const r of rows) {
        map.set(r.local_date, r);
      }
      const entry: CachedProfileTrends = {
        loadedFromDate,
        version: dataVersion,
        dailyMacrosByDate: map,
      };
      cacheRef.current.set(profile.id, entry);
      applyCachedEntry(entry);
      onNotify('Tendances actualisées.', 'success');
    } catch {
      onNotify('Impossible d’actualiser les tendances.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  // Lazy pagination: load previous 365-day chunk when scrolling to left edge
  const canLoadOlder = loadedFromDate > maxEarliestDate;

  const handleLoadOlder = useCallback(async () => {
    if (loadingOlder || !canLoadOlder) return;
    const prevEnd = addDaysLocalDate(loadedFromDate, -1);
    const candidateStart = addDaysLocalDate(loadedFromDate, -365);
    const prevStart =
      candidateStart < maxEarliestDate ? maxEarliestDate : candidateStart;
    if (prevStart > prevEnd) return;

    setLoadingOlder(true);
    try {
      const olderRows = await getDailyMacros(profile.id, prevStart, prevEnd);
      const existing = cacheRef.current.get(profile.id);
      const merged = new Map<string, DailyMacroRow>(
        existing ? existing.dailyMacrosByDate : undefined,
      );
      for (const r of olderRows) {
        merged.set(r.local_date, r);
      }
      const entry: CachedProfileTrends = {
        loadedFromDate: prevStart,
        version: dataVersion,
        dailyMacrosByDate: merged,
      };
      cacheRef.current.set(profile.id, entry);
      applyCachedEntry(entry);
    } catch {
      onNotify('Erreur lors du chargement de l’historique.', 'error');
    } finally {
      setLoadingOlder(false);
    }
  }, [
    loadingOlder,
    canLoadOlder,
    loadedFromDate,
    maxEarliestDate,
    profile.id,
    cacheRef,
    dataVersion,
    applyCachedEntry,
    onNotify,
  ]);

  const buckets = useMemo(
    () =>
      buildTrendsSeries({
        profile,
        dailyMacros,
        daySettings,
        weightLogs,
        startDate: loadedFromDate,
        endDate: today,
        scale,
      }),
    [profile, dailyMacros, daySettings, weightLogs, loadedFromDate, today, scale],
  );

  const kpis = useMemo(
    () =>
      computeDeficitKpis({
        profile,
        dailyMacros,
        daySettings,
        weightLogs,
        startDate: loadedFromDate,
        endDate: today,
        scale,
      }),
    [profile, dailyMacros, daySettings, weightLogs, loadedFromDate, today, scale],
  );

  return (
    <div className="space-y-4">
      {/* Subtle cache status + manual refresh button */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <p className="text-[11px] text-[var(--text-secondary)]">
          {profile.name} · données en cache depuis le{' '}
          <span className="tabular-nums text-zinc-700 dark:text-zinc-300">{loadedFromDate}</span>
        </p>
        <button
          type="button"
          onClick={() => void handleManualRefresh()}
          disabled={refreshing || loading}
          aria-label="Actualiser les tendances"
          title="Actualiser"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-zinc-700 dark:text-zinc-300 transition hover:text-sky-700 dark:text-[#38bdf8] active:scale-95 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
          />
        </button>
      </div>

      {loading && dailyMacros.length === 0 ? (
        <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-sm dark:shadow-none p-8 text-center text-xs text-[var(--text-secondary)]">
          Chargement des statistiques...
        </div>
      ) : activeTab === 'deficit' ? (
        <DeficitTrendsTab
          scale={scale}
          onChangeScale={setScale}
          displayMode={displayMode}
          onChangeDisplayMode={setDisplayMode}
          buckets={buckets}
          kpis={kpis}
          loadingOlder={loadingOlder}
          canLoadOlder={canLoadOlder}
          onLoadOlder={() => void handleLoadOlder()}
          onOpenQuestSettings={onOpenQuestSettings}
        />
      ) : (
        <MacrosWeightTrendsTab
          profile={profile}
          weightLogs={weightLogs}
          todayLocalDate={today}
          scale={scale}
          onChangeScale={setScale}
          buckets={buckets}
          loadingOlder={loadingOlder}
          canLoadOlder={canLoadOlder}
          onLoadOlder={() => void handleLoadOlder()}
        />
      )}
    </div>
  );
}
