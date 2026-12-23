'use client';

import { useMemo, useState } from 'react';
import {
  Apple,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  CupSoda,
  Pencil,
  Plus,
  Search,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { Food, FoodSortOption, FoodUpdateOptions } from '@/types';
import { FOOD_CATEGORIES } from '@/lib/constants';
import {
  extractMacros,
  filterAndSortFoods,
  formatFoodDefaultBadge,
} from '@/lib/nutrition';
import { parseAiFoodJson, type ParsedAiFoodData } from '@/lib/aiJson';
import type { FoodInput } from '@/lib/dataStore';
import { MacroSummaryRow } from '@/components/MacroSummaryRow';
import { SugarSourceBadge } from '@/components/SugarSourceSelector';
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
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [modalFood, setModalFood] = useState<Food | null>(null);
  const [modalDuplicateSuffix, setModalDuplicateSuffix] = useState(false);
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

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const openCreateModal = (aiData: ParsedAiFoodData | null = null) => {
    setModalMode('create');
    setModalFood(null);
    setModalDuplicateSuffix(false);
    setModalAiData(aiData);
    setModalOpen(true);
  };

  const openEditModal = (food: Food) => {
    setModalMode('edit');
    setModalFood(food);
    setModalDuplicateSuffix(false);
    setModalAiData(null);
    setModalOpen(true);
  };

  const openDuplicateModal = (food: Food) => {
    setModalMode('create');
    setModalFood(food);
    setModalDuplicateSuffix(true);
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
        "Collez votre JSON avec le bouton « Coller & Remplir JSON ».",
        'error',
      );
    } catch {
      openCreateModal(null);
      onNotify(
        "Utilisez le bouton « Coller & Remplir JSON » dans le formulaire.",
        'error',
      );
    }
  };

  const hasActiveFilters =
    Boolean(search.trim()) || categoryFilter !== 'Tous' || typeFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* 1. En-tête */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white">
            Catalogue d&apos;Aliments
          </h2>
          <span className="mt-1 inline-flex items-center rounded-full border border-[#27272a] bg-[#121216] px-2.5 py-0.5 text-[10px] font-medium text-zinc-400">
            {foods.length} aliment{foods.length > 1 ? 's' : ''} · Partagé famille
          </span>
        </div>
        <button
          type="button"
          onClick={() => openCreateModal(null)}
          className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-[#10b981] px-3.5 py-2 text-xs font-bold text-black shadow-lg shadow-[#10b981]/20 transition active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Nouvel aliment
        </button>
      </div>

      {/* 2. Recherche, filtres et tri */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un aliment..."
            className="w-full rounded-2xl border border-[#27272a] bg-[#121216] py-2.5 pl-9 pr-3 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#10b981]"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {['Tous', ...FOOD_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                categoryFilter === cat
                  ? 'border-[#10b981] bg-[#10b981] text-black'
                  : 'border-[#27272a] bg-[#121216] text-zinc-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 rounded-xl border border-[#27272a] bg-[#121216] p-0.5">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'solid', label: 'Solide' },
                { id: 'drink', label: 'Boisson' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  typeFilter === opt.id
                    ? 'bg-zinc-800 text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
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
            className="rounded-xl border border-[#27272a] bg-[#121216] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 outline-none focus:border-[#10b981]"
          >
            <option value="az">A → Z</option>
            <option value="recent">Plus récents</option>
            <option value="kcal_asc">Kcal ↑</option>
            <option value="kcal_desc">Kcal ↓</option>
            <option value="protein_desc">Protéines ↓</option>
          </select>
        </div>
      </div>

      {/* 3. Liste des aliments / États vides */}
      {foods.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#27272a] bg-[#121216] px-6 py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10b981]/15 text-[#10b981]">
            <Apple className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-white">
            Aucun aliment dans le catalogue
          </p>
          <p className="mt-1 max-w-xs text-xs text-zinc-400">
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
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[#27272a] bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
            >
              <ClipboardPaste className="h-4 w-4 text-[#38bdf8]" />
              Coller un JSON
            </button>
          </div>
        </div>
      ) : filteredFoods.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#27272a] bg-[#121216] px-6 py-10 text-center">
          <p className="text-xs text-zinc-400">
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
              className="mt-3 rounded-xl bg-zinc-800 px-3 py-1.5 text-[11px] font-semibold text-zinc-200"
            >
              Réinitialiser les filtres
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredFoods.map((food) => {
            const isExpanded = expandedIds.has(food.id);
            const isDrink = food.food_type === 'drink';
            const defaultBadge = formatFoodDefaultBadge(food);
            const refLabel =
              food.ref_basis === 'per_unit'
                ? '/ unité'
                : isDrink
                  ? '/ 100ml'
                  : '/ 100g';

            return (
              <article
                key={food.id}
                onClick={() => toggleExpand(food.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleExpand(food.id);
                  }
                }}
                className="cursor-pointer space-y-3 rounded-3xl border border-[#27272a] bg-[#121216] p-4 transition hover:border-zinc-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-white">
                        {food.name}
                      </h3>
                      {defaultBadge && (
                        <span className="shrink-0 rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-[10px] font-medium tabular-nums text-zinc-300">
                          {defaultBadge}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isDrink
                            ? 'bg-[#22d3ee]/15 text-[#22d3ee]'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {isDrink ? (
                          <CupSoda className="h-3 w-3" />
                        ) : (
                          <Utensils className="h-3 w-3" />
                        )}
                        {isDrink ? 'Boisson' : 'Solide'}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full border border-[#27272a] bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                        {refLabel}
                      </span>
                      {(isExpanded || food.sugars > 0) && (
                        <SugarSourceBadge source={food.sugar_source} short={!isExpanded} />
                      )}
                      {food.categories.map((cat) => (
                        <span
                          key={cat}
                          className="rounded-full bg-[#10b981]/10 px-2 py-0.5 text-[10px] font-medium text-[#10b981]"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  </div>

                  <span className="mt-0.5 shrink-0 rounded-lg p-1 text-zinc-500">
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </div>

                {/* 4 macros principales, ou les 8 quand la carte est dépliée */}
                <MacroSummaryRow
                  macros={extractMacros(food)}
                  showAll={isExpanded}
                  sugarSource={food.sugar_source}
                />

                {/* Actions */}
                <div
                  className="flex items-center gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onUseFoodInMeal(food.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#10b981] py-2 text-xs font-bold text-black transition active:scale-[0.99]"
                  >
                    <Utensils className="h-3.5 w-3.5" />
                    Ajouter au repas
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(food)}
                    title="Modifier"
                    aria-label={`Modifier ${food.name}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-950 text-zinc-300 hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openDuplicateModal(food)}
                    title="Dupliquer"
                    aria-label={`Dupliquer ${food.name}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-950 text-zinc-300 hover:text-white"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(food)}
                    title="Supprimer"
                    aria-label={`Supprimer ${food.name}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-zinc-950 text-red-400 hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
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
        duplicateNameSuffix={modalDuplicateSuffix}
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
