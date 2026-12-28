import type { FoodCategory, ItemUnit, MacroKey } from '@/types';

export const KCAL_PER_KG = 7700;
export const DEFAULT_TIMEZONE = 'Europe/Zurich';
export const DEFAULT_ACTIVITY_FACTOR = 1.2;

export const FOOD_CATEGORIES: readonly FoodCategory[] = [
  'Protéiné',
  'Plaisir Solide',
  'Plaisir Boisson',
  'Repas',
] as const;

export const ITEM_UNITS: readonly ItemUnit[] = [
  'g',
  'ml',
  'unité',
  'portion',
] as const;

export interface MacroFieldConfig {
  key: MacroKey;
  label: string;
  shortLabel: string;
  unit: string;
  color: string;
  textClass: string;
  borderClass: string;
  focusBorderClass: string;
  bgTintClass: string;
}

export const MACRO_FIELDS: readonly MacroFieldConfig[] = [
  {
    key: 'protein',
    label: 'Protéines (g)',
    shortLabel: 'Prot.',
    unit: 'g',
    color: '#38bdf8',
    textClass: 'text-sky-700 dark:text-[#38bdf8]',
    borderClass: 'border-[#3b82f6]/50',
    focusBorderClass: 'focus:border-[#38bdf8]',
    bgTintClass: 'bg-[#3b82f6]/10',
  },
  {
    key: 'calories',
    label: 'Calories (kcal)',
    shortLabel: 'Cal.',
    unit: 'kcal',
    color: '#ef4444',
    textClass: 'text-red-600 dark:text-[#ef4444]',
    borderClass: 'border-[#ef4444]/50',
    focusBorderClass: 'focus:border-[#ef4444]',
    bgTintClass: 'bg-[#ef4444]/10',
  },
  {
    key: 'carbs',
    label: 'Glucides (g)',
    shortLabel: 'Gluc.',
    unit: 'g',
    color: '#22d3ee',
    textClass: 'text-cyan-700 dark:text-cyan-400',
    borderClass: 'border-[#22d3ee]/50',
    focusBorderClass: 'focus:border-[#22d3ee]',
    bgTintClass: 'bg-[#22d3ee]/10',
  },
  {
    key: 'sugars',
    label: 'dont Sucres (g)',
    shortLabel: 'Sucres',
    unit: 'g',
    color: '#f43f5e',
    textClass: 'text-rose-600 dark:text-[#f43f5e]',
    borderClass: 'border-[#f43f5e]/50',
    focusBorderClass: 'focus:border-[#f43f5e]',
    bgTintClass: 'bg-[#f43f5e]/10',
  },
  {
    key: 'fat',
    label: 'Lipides (g)',
    shortLabel: 'Lip.',
    unit: 'g',
    color: '#eab308',
    textClass: 'text-yellow-700 dark:text-yellow-400',
    borderClass: 'border-[#eab308]/50',
    focusBorderClass: 'focus:border-[#eab308]',
    bgTintClass: 'bg-[#eab308]/10',
  },
  {
    key: 'saturated_fat',
    label: 'dont Saturés (g)',
    shortLabel: 'Sat.',
    unit: 'g',
    color: '#f97316',
    textClass: 'text-orange-600 dark:text-[#f97316]',
    borderClass: 'border-[#f97316]/50',
    focusBorderClass: 'focus:border-[#f97316]',
    bgTintClass: 'bg-[#f97316]/10',
  },
  {
    key: 'fiber',
    label: 'Fibres (g)',
    shortLabel: 'Fibres',
    unit: 'g',
    color: '#22c55e',
    textClass: 'text-green-700 dark:text-[#22c55e]',
    borderClass: 'border-[#22c55e]/50',
    focusBorderClass: 'focus:border-[#22c55e]',
    bgTintClass: 'bg-[#22c55e]/10',
  },
  {
    key: 'salt',
    label: 'Sel (g)',
    shortLabel: 'Sel',
    unit: 'g',
    color: '#a855f7',
    textClass: 'text-purple-700 dark:text-[#a855f7]',
    borderClass: 'border-[#a855f7]/50',
    focusBorderClass: 'focus:border-[#a855f7]',
    bgTintClass: 'bg-[#a855f7]/10',
  },
] as const;

export const STORAGE_KEYS = {
  activeProfileId: 'suivi_active_profile_id',
  pinUnlocked: 'suivi_family_pin_unlocked',
  localDb: 'suivi_local_db_v1',
} as const;
