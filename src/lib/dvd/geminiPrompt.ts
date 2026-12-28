import {
  DVD_FORMATS,
  type DvdFormat,
  type DvdMediaType,
  type DvdSeasonInput,
} from './types';

export interface ParsedGeminiDvdItem {
  media_type: DvdMediaType;
  title_fr: string;
  title_original: string | null;
  year: number | null;
  director: string | null;
  cast_members: string[];
  genres: string[];
  duration_min: number | null;
  format: DvdFormat;
  languages: string[];
  synopsis: string | null;
  seasons: DvdSeasonInput[];
  is_exact: boolean;
  note?: string | null;
}

export const DVD_GEMINI_PROMPT = `Tu es un assistant spécialisé dans l'inventaire de DVD, Blu-ray et séries TV.
Les métadonnées complètes (affiche, réalisateur, acteurs, genres, durée, synopsis, saisons) seront récupérées automatiquement via TMDB.
Analyse la liste ou la photo que je te donne et retourne UNIQUEMENT un objet JSON valide (aucun texte avant ou après, pas de commentaire, pas de bloc markdown) respectant STRICTEMENT cette structure :

{
  "items": [
    {
      "media_type": "movie",
      "title_fr": "Titre français exact",
      "title_original": "Titre original",
      "year": 2010,
      "format": "DVD",
      "note": null
    }
  ]
}

Règles strictes :
- media_type : STRICTEMENT "movie" (film) ou "series" (série TV).
- title_fr : titre français officiel (obligatoire).
- title_original : titre original ou null si identique/inconnu.
- year : année de sortie (entier, ou null si inconnue). Pour une série, année de début.
- format : STRICTEMENT l'une de ces valeurs : "DVD", "Blu-ray", "4K", "Coffret", "Numérique" (mets "DVD" si non précisé).
- note : courte note physique ou d'édition visible (ex. "Édition collector", "Coffret saison 1 à 3", "Steelbook") ou null.
- INTERDICTION ABSOLUE : n'ajoute JAMAIS de champ poster_url ni aucune URL d'image.

Titres ou description à analyser : `;

function toOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function toPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(',', '.');
    if (!cleaned) return null;
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed);
  }
  return null;
}

function normalizeFormat(value: unknown): DvdFormat {
  if (typeof value !== 'string') return 'DVD';
  const normalized = value.trim().toLowerCase();
  const exact = DVD_FORMATS.find((f) => f.toLowerCase() === normalized);
  if (exact) return exact;
  if (normalized.includes('4k') || normalized.includes('uhd')) return '4K';
  if (normalized.includes('blu') || normalized.includes('bd')) return 'Blu-ray';
  if (normalized.includes('coffret') || normalized.includes('box')) return 'Coffret';
  if (
    normalized.includes('num') ||
    normalized.includes('stream') ||
    normalized.includes('digital')
  ) {
    return 'Numérique';
  }
  return 'DVD';
}

function normalizeSeasons(
  rawSeasons: unknown,
  mediaType: DvdMediaType,
): DvdSeasonInput[] {
  if (mediaType !== 'series' || !Array.isArray(rawSeasons)) return [];
  const byNumber = new Map<number, DvdSeasonInput>();
  for (let i = 0; i < rawSeasons.length; i += 1) {
    const entry = rawSeasons[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const seasonNumber = toPositiveInt(obj.season_number) ?? i + 1;
    const episodeCount = toPositiveInt(obj.episode_count) ?? 1;
    const year = toPositiveInt(obj.year);
    const validYear = year !== null && year >= 1880 && year <= 2100 ? year : null;
    byNumber.set(seasonNumber, {
      season_number: seasonNumber,
      episode_count: episodeCount,
      year: validYear,
      poster_url: null,
      location_id: null,
      shelf_level: null,
      presence_status: null,
      loaned_to: null,
      loaned_at: null,
    });
  }
  return Array.from(byNumber.values()).sort(
    (a, b) => a.season_number - b.season_number,
  );
}

export function parseDvdGeminiJson(
  raw: string,
): { ok: true; items: ParsedGeminiDvdItem[] } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Le texte JSON est vide.' };
  }

  let candidate = trimmed;
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch) {
    candidate = fenceMatch[1].trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return {
      ok: false,
      error: 'JSON invalide. Vérifiez que le texte copié est complet.',
    };
  }

  let rawItems: unknown[];
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.items)) {
      rawItems = obj.items;
    } else if (typeof obj.title_fr === 'string') {
      rawItems = [obj];
    } else {
      return {
        ok: false,
        error: 'Structure attendue : { "items": [ ... ] }.',
      };
    }
  } else {
    return {
      ok: false,
      error: 'Structure attendue : { "items": [ ... ] }.',
    };
  }

  if (rawItems.length === 0) {
    return { ok: false, error: 'Aucun élément trouvé dans "items".' };
  }

  const items: ParsedGeminiDvdItem[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return {
        ok: false,
        error: `Élément #${i + 1} invalide (objet attendu).`,
      };
    }
    const obj = entry as Record<string, unknown>;
    const titleFr = toOptionalString(obj.title_fr);
    if (!titleFr) {
      return {
        ok: false,
        error: `Élément #${i + 1} : le champ "title_fr" est obligatoire.`,
      };
    }

    const mediaType: DvdMediaType =
      obj.media_type === 'series' ? 'series' : 'movie';
    const rawYear = toPositiveInt(obj.year);
    const year =
      rawYear !== null && rawYear >= 1880 && rawYear <= 2100 ? rawYear : null;

    items.push({
      media_type: mediaType,
      title_fr: titleFr,
      title_original: toOptionalString(obj.title_original),
      year,
      director: toOptionalString(obj.director),
      cast_members: toStringArray(obj.cast_members),
      genres: toStringArray(obj.genres),
      duration_min: toPositiveInt(obj.duration_min),
      format: normalizeFormat(obj.format),
      languages: toStringArray(obj.languages),
      synopsis: toOptionalString(obj.synopsis),
      seasons: normalizeSeasons(obj.seasons, mediaType),
      is_exact: typeof obj.is_exact === 'boolean' ? obj.is_exact : false,
      note: toOptionalString(obj.note),
    });
  }

  return { ok: true, items };
}
