'use client';

import { useMemo, useState } from 'react';
import {
  Apple,
  ClipboardPaste,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { Food, FoodSortOption, FoodUpdateOptions } from '@/types';
import { FOOD_CATEGORIES } from '@/lib/constants';
import {
  filterAndSortFoods,
  formatFoodDefaultBadge,
  formatNumber,
} from '@/lib/nutrition';
import { parseAiFoodJson, type ParsedAiFoodData } from '@/lib/aiJson';
import type { FoodInput } from '@/lib/dataStore';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FoodFormModal } from './FoodFormModal';

interface FoodsTabProps {
  profileId: string;
  foods: Food[];
  onCreateFood: (input: FoodInput) => Promise<Food>;
  onUpdateFood: (
    id: string,
    patch: FoodInput,
    options?: FoodUpdateOptions,
  ) => Promise<void>;
  onDeleteFood: (id: string) => Promise<void>;
  onUseFoodInMeal: (foodId: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function FoodsTab({
  profileId,
  foods,
  onCreateFood,
  onUpdateFood,
  onDeleteFood,
  onUseFoodInMeal,
  onNotify,
}: FoodsTabProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('Tous');
  const [typeFilter, setTypeFilter] = useState<'all' | 'solid' | 'drink'>('all');
  const [sort, setSort] = useState<FoodSortOption>('az');
  const [showCategoryFilters, setShowCategoryFilters] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [modalFood, setModalFood] = useState<Food | null>(null);
  const [modalAiData, setModalAiData] = useState<ParsedAiFoodData | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Food | null>(null);

  const filteredFoods = useMemo(
    () =>
      filterAndSortFoods(foods, {
        query: search,
        category: categoryFilter,
        foodType: typeFilter,
        sort,
      }),
    [foods, search, categoryFilter, typeFilter, sort],
  );

  const openCreateModal = (aiData: ParsedAiFoodData | null = null) => {
    setModalMode('create');
    setModalFood(null);
    setModalAiData(aiData);
    setModalOpen(true);
  };

  const openEditModal = (food: Food) => {
    setModalMode('edit');
    setModalFood(food);
    setModalAiData(null);
    setModalOpen(true);
  };

  const handlePasteJsonFromEmpty = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const parsed = parseAiFoodJson(text);
      if (parsed.ok) {
        openCreateModal(parsed.data);
        onNotify('JSON analysé ! Vérifiez puis enregistrez.', 'success');
        return;
      }
      openCreateModal(null);
      onNotify(
        "Collez votre JSON avec le bouton « Coller l'aliment ».",
        'error',
      );
    } catch {
      openCreateModal(null);
      onNotify(
        "Utilisez le bouton « Coller l'aliment » dans le formulaire.",
        'error',
      );
    }
  };

  const hasCategoryFilter = categoryFilter !== 'Tous';
  const hasActiveFilters =
    Boolean(search.trim()) || hasCategoryFilter || typeFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* 1. En-tête : titre seul puis bouton pleine largeur */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-[var(--text-primary)]">
          Catalogue d&apos;Aliments
        </h2>
        <button
          type="button"
          onClick={() => openCreateModal(null)}
          className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#10b981] text-base font-semibold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-[0.99]"
        >
          <Plus className="h-5 w-5" />
          Nouvel aliment
        </button>
      </div>

      {/* 2. Recherche & ligne de filtres compacte */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un aliment..."
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] py-2.5 pl-9 pr-3 text-[16px] text-[var(--text-primary)] placeholder-zinc-400 outline-none focus:border-[#10b981] dark:placeholder-zinc-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <div className="grid shrink-0 grid-cols-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-0.5">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'solid', label: 'Solide' },
                { id: 'drink', label: 'Liquide' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  typeFilter === opt.id
                    ? 'bg-zinc-200 text-[var(--text-primary)] dark:bg-zinc-800'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as FoodSortOption)}
            aria-label="Trier les aliments"
            className="ml-auto min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 py-1.5 text-[11px] font-medium text-zinc-800 outline-none focus:border-[#10b981] dark:text-zinc-200"
          >
            <option value="az">A → Z</option>
            <option value="recent">Plus récents</option>
            <option value="kcal_asc">Kcal ↑</option>
            <option value="kcal_desc">Kcal ↓</option>
            <option value="protein_desc">Protéines ↓</option>
          </select>

          <button
            type="button"
            onClick={() => setShowCategoryFilters((prev) => !prev)}
            aria-label="Filtrer par catégorie"
            aria-expanded={showCategoryFilters}
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${
              hasCategoryFilter || showCategoryFilters
                ? 'border-[#10b981]/60 bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {hasCategoryFilter && (
              <span
                aria-hidden="true"
                className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#10b981]"
              />
            )}
          </button>
        </div>

        {showCategoryFilters && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {['Tous', ...FOOD_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                  categoryFilter === cat
                    ? 'border-[#10b981] bg-[#10b981] text-black'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3. Liste compacte de 2 lignes par aliment / États vides */}
      {foods.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-emerald-700 dark:text-[#10b981]">
            <Apple className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Aucun aliment dans le catalogue
          </p>
          <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">
            Ajoutez vos aliments habituels pour les partager entre les 2 profils
            et composer vos repas plus vite.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => openCreateModal(null)}
              className="inline-flex items-center gap-1.5 rounded-2xl bg-[#10b981] px-4 py-2.5 text-xs font-bold text-black"
            >
              <Plus className="h-4 w-4" />
              Créer un premier aliment
            </button>
            <button
              type="button"
              onClick={handlePasteJsonFromEmpty}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-zinc-800 hover:border-[var(--border-strong)] dark:text-zinc-200"
            >
              <ClipboardPaste className="h-4 w-4 text-sky-700 dark:text-[#38bdf8]" />
              Coller un JSON
            </button>
          </div>
        </div>
      ) : filteredFoods.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)] px-6 py-10 text-center">
          <p className="text-xs text-[var(--text-secondary)]">
            Aucun aliment ne correspond à votre recherche ou à vos filtres.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('Tous');
                setTypeFilter('all');
              }}
              className="mt-3 rounded-xl bg-zinc-200 px-3 py-1.5 text-[11px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200"
            >
              Réinitialiser les filtres
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredFoods.map((food) => {
            const isDrink = food.food_type === 'drink';
            const defaultBadge = formatFoodDefaultBadge(food);
            const refLabel =
              food.ref_basis === 'per_unit'
                ? '/unité'
                : isDrink
                  ? '/100ml'
                  : '/100g';

            return (
              <article
                key={food.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3.5 shadow-sm dark:shadow-none"
              >
                {/* Ligne 1 : Nom + portion par défaut | + Repas + crayon + poubelle */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 break-words pt-0.5">
                    <span className="break-words text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                      {food.name}
                    </span>
                    {defaultBadge && (
                      <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                        {defaultBadge}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onUseFoodInMeal(food.id)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-emerald-200/80 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100/80 active:scale-95 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Repas
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(food)}
                      title="Modifier"
                      aria-label={`Modifier ${food.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-zinc-200 hover:text-[var(--text-primary)] dark:hover:bg-zinc-800"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(food)}
                      title="Supprimer"
                      aria-label={`Supprimer ${food.name}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Ligne 2 : Macros compactes sur toute la largeur */}
                <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium leading-relaxed tabular-nums">
                  <span className="whitespace-nowrap text-red-600 dark:text-[#ef4444]">
                    {formatNumber(food.calories, 0)} kcal
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap text-sky-700 dark:text-[#38bdf8]">
                    {formatNumber(food.protein, 1)}g P
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap">
                    <span className="text-cyan-700 dark:text-cyan-400">
                      {formatNumber(food.carbs, 1)}g G
                    </span>{' '}
                    <span className="text-rose-600 dark:text-[#f43f5e]">
                      ({formatNumber(food.sugars, 1)}g suc.)
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap">
                    <span className="text-yellow-700 dark:text-yellow-400">
                      {formatNumber(food.fat, 1)}g L
                    </span>{' '}
                    <span className="text-orange-600 dark:text-[#f97316]">
                      ({formatNumber(food.saturated_fat, 1)}g sat.)
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span className="whitespace-nowrap text-[var(--text-muted)]">
                    {refLabel}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <FoodFormModal
        open={modalOpen}
        mode={modalMode}
        profileId={profileId}
        initialFood={modalFood}
        initialAiData={modalAiData}
        onClose={() => setModalOpen(false)}
        onCreate={async (input) => {
          await onCreateFood(input);
          onNotify(`« ${input.name} » ajouté au catalogue partagé.`, 'success');
        }}
        onUpdate={onUpdateFood}
        onDelete={async (id) => {
          await onDeleteFood(id);
          onNotify('Aliment supprimé du catalogue partagé.', 'success');
        }}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Supprimer cet aliment ?"
        description={`« ${deleteTarget?.name ?? ''} » sera supprimé du catalogue partagé. Les repas et recettes existants conservent leurs valeurs enregistrées.`}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          await onDeleteFood(target.id);
          onNotify('Aliment supprimé du catalogue partagé.', 'success');
        }}
      />
    </div>
  );
}
