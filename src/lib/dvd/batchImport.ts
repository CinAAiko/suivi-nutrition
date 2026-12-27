import { findProbableDuplicate } from './domain';
import type { ParsedGeminiDvdItem } from './geminiPrompt';
import type { DvdItem, DvdItemInput, DvdOwnershipType } from './types';

export interface DvdBatchCommonSettings {
  ownership_type: DvdOwnershipType;
  source_note: string;
  location_id: string;
  shelf_level: number | null;
}

export interface DvdBatchItemDraft {
  key: string;
  selected: boolean;
  input: DvdItemInput;
  hasCustomLocation: boolean;
  duplicateTitle: string | null;
}

function formatDuplicateLabel(dup: DvdItem | null): string | null {
  if (!dup) return null;
  return `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}`;
}

export function parsedGeminiToDvdItemInput(
  parsed: ParsedGeminiDvdItem,
  defaults: DvdBatchCommonSettings,
): DvdItemInput {
  const isPhysical = defaults.ownership_type === 'physical';
  return {
    media_type: parsed.media_type,
    ownership_type: defaults.ownership_type,
    source_note: isPhysical ? null : defaults.source_note.trim() || null,
    title_fr: parsed.title_fr,
    title_original: parsed.title_original,
    year: parsed.year,
    director: parsed.director,
    cast_members: [...parsed.cast_members],
    genres: [...parsed.genres],
    duration_min: parsed.duration_min,
    format:
      !isPhysical && parsed.format === 'DVD' ? 'Numérique' : parsed.format,
    languages: [...parsed.languages],
    synopsis: parsed.synopsis,
    poster_url: null,
    tmdb_id: null,
    barcode: null,
    location_id: isPhysical ? defaults.location_id || null : null,
    shelf_level:
      isPhysical && defaults.location_id && defaults.shelf_level && defaults.shelf_level >= 1
        ? defaults.shelf_level
        : null,
    shelf_order: null,
    presence_status: 'on_shelf',
    loaned_to: null,
    loaned_at: null,
    is_exact: parsed.is_exact,
    note: null,
    seasons: parsed.media_type === 'series' ? parsed.seasons.map((s) => ({ ...s })) : [],
  };
}

export function createBatchDraftsFromGemini(
  parsedItems: ParsedGeminiDvdItem[],
  existingItems: DvdItem[],
  defaults: DvdBatchCommonSettings,
): DvdBatchItemDraft[] {
  return parsedItems.map((parsed, idx) => {
    const input = parsedGeminiToDvdItemInput(parsed, defaults);
    const dup = findProbableDuplicate(
      { title_fr: input.title_fr, year: input.year },
      existingItems,
    );
    return {
      key: `${idx}-${parsed.title_fr}-${parsed.year ?? 'na'}`,
      selected: !dup,
      input,
      hasCustomLocation: false,
      duplicateTitle: formatDuplicateLabel(dup),
    };
  });
}

export function applyBatchCommonSettings(
  drafts: DvdBatchItemDraft[],
  nextSettings: DvdBatchCommonSettings,
): DvdBatchItemDraft[] {
  const isPhysical = nextSettings.ownership_type === 'physical';
  return drafts.map((draft) => {
    if (draft.hasCustomLocation) {
      return draft;
    }
    const nextInput: DvdItemInput = {
      ...draft.input,
      ownership_type: nextSettings.ownership_type,
      source_note: isPhysical ? null : nextSettings.source_note.trim() || null,
      location_id: isPhysical ? nextSettings.location_id || null : null,
      shelf_level:
        isPhysical &&
        nextSettings.location_id &&
        nextSettings.shelf_level &&
        nextSettings.shelf_level >= 1
          ? nextSettings.shelf_level
          : null,
      presence_status: isPhysical ? draft.input.presence_status : 'on_shelf',
      format:
        !isPhysical && draft.input.format === 'DVD'
          ? 'Numérique'
          : draft.input.format,
    };
    return { ...draft, input: nextInput };
  });
}

function differsFromCommonSettings(
  input: DvdItemInput,
  common: DvdBatchCommonSettings,
): boolean {
  if (input.ownership_type !== common.ownership_type) return true;
  if (common.ownership_type === 'streaming_only') {
    return (input.source_note ?? '').trim() !== common.source_note.trim();
  }
  const commonLoc = common.location_id || null;
  const inputLoc = input.location_id || null;
  if (inputLoc !== commonLoc) return true;
  const commonLevel = commonLoc ? common.shelf_level : null;
  const inputLevel = inputLoc ? input.shelf_level : null;
  return inputLevel !== commonLevel;
}

export function updateBatchDraftItem(
  drafts: DvdBatchItemDraft[],
  key: string,
  nextInput: DvdItemInput,
  currentCommonSettings: DvdBatchCommonSettings,
  existingItems: DvdItem[],
): DvdBatchItemDraft[] {
  return drafts.map((draft) => {
    if (draft.key !== key) return draft;
    const dup = findProbableDuplicate(
      { title_fr: nextInput.title_fr, year: nextInput.year },
      existingItems,
    );
    const hasCustomLocation =
      draft.hasCustomLocation ||
      differsFromCommonSettings(nextInput, currentCommonSettings);
    return {
      ...draft,
      input: nextInput,
      hasCustomLocation,
      duplicateTitle: formatDuplicateLabel(dup),
    };
  });
}
