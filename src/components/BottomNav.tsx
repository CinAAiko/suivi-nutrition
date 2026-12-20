'use client';

import {
  Apple,
  BookOpen,
  CalendarClock,
  Flame,
  History,
  Settings,
  Trophy,
  Utensils,
} from 'lucide-react';
import type { ActiveModule, NutritionTab, QuestTab } from '@/types';

interface BottomNavProps {
  activeModule: ActiveModule;
  nutritionTab: NutritionTab;
  onSelectNutritionTab: (tab: NutritionTab) => void;
  questTab: QuestTab;
  onSelectQuestTab: (tab: QuestTab) => void;
}

export function BottomNav({
  activeModule,
  nutritionTab,
  onSelectNutritionTab,
  questTab,
  onSelectQuestTab,
}: BottomNavProps) {
  return (
    <nav className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-around rounded-3xl border border-[#27272a] bg-[#121216]/85 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-md">
        {activeModule === 'nutrition' ? (
          <>
            {[
              {
                id: 'composer' as const,
                label: 'Repas & Aliments',
                icon: Utensils,
              },
              {
                id: 'foods' as const,
                label: 'Aliments',
                icon: Apple,
              },
              {
                id: 'recipes' as const,
                label: 'Recettes',
                icon: BookOpen,
              },
              {
                id: 'history' as const,
                label: 'Historique',
                icon: History,
              },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = nutritionTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectNutritionTab(tab.id)}
                  className={`flex flex-1 flex-col items-center gap-1 rounded-2xl px-1.5 py-2 text-[10px] font-medium transition ${
                    isActive
                      ? 'bg-[#10b981]/15 text-[#10b981]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </>
        ) : (
          <>
            {[
              { id: 'quest' as const, label: 'Quête', icon: Flame },
              { id: 'milestones' as const, label: 'Paliers', icon: Trophy },
              { id: 'history' as const, label: 'Historique', icon: CalendarClock },
              { id: 'settings' as const, label: 'Réglages', icon: Settings },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = questTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectQuestTab(tab.id)}
                  className={`flex flex-1 flex-col items-center gap-1 rounded-2xl px-1.5 py-2 text-[10px] font-medium transition ${
                    isActive
                      ? 'bg-[#f97316]/15 text-[#f97316]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
    </nav>
  );
}
