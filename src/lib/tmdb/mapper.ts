import type { DvdMediaType } from '@/lib/dvd/types';

export const TMDB_IMAGE_BASE_W185 = 'https://image.tmdb.org/t/p/w185';
export const TMDB_IMAGE_BASE_W500 = 'https://image.tmdb.org/t/p/w500';

export type TmdbMediaType = 'movie' | 'tv';

export type TmdbMatchStatus =
  | 'idle'
  | 'loading'
  | 'matched'
  | 'ambiguous'
  | 'not_found'
  | 'error';

export interface TmdbSearchCandidate {
  tmdb_id: number;
  media_type: TmdbMediaType;
  title_fr: string;
  title_original: string | null;
  year: number | null;
  poster_url: string | null;
  overview: string | null;
}

export interface TmdbSeasonDraft {
  season_number: number;
  episode_count: number;
  year: number | null;
  poster_url: string | null;
}

export interface TmdbMappedItem {
  tmdb_id: number;
  media_type: DvdMediaType;
  title_fr: string;
  title_original: string | null;
  year: number | null;
  director: string | null;
  cast_members: string[];
  genres: string[];
  duration_min: number | null;
  languages: string[];
  synopsis: string | null;
  poster_url: string | null;
  seasons: TmdbSeasonDraft[];
}

export interface TmdbPosterImage {
  iso_639_1?: string | null;
  file_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  width?: number;
  height?: number;
}

export interface TmdbNormalizedPoster {
  file_path: string;
  iso_639_1: string | null;
  vote_average: number;
  vote_count: number;
  width: number;
  height: number;
  thumb_url: string;
  preview_url: string;
}

export interface TmdbPosterLanguageOption {
  code: string;
  label: string;
  count: number;
}

export interface TmdbImagesResponse {
  posters: TmdbNormalizedPoster[];
  languages: TmdbPosterLanguageOption[];
  error?: string;
}

const MAX_CAST_MEMBERS = 15;

function toNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toPositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  return null;
}

function extractYearFromDate(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})/.exec(value.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  if (!Number.isFinite(year) || year < 1880 || year > 2100) return null;
  return year;
}

function normalizeTitleForCompare(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTmdbPosterUrl(
  posterPath: string | null | undefined,
): string | null {
  const cleaned = toNonEmptyString(posterPath);
  if (!cleaned) return null;
  if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
    return cleaned;
  }
  const normalizedPath = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  return `${TMDB_IMAGE_BASE_W500}${normalizedPath}`;
}

export function formatLanguageLabelFr(isoCode: string): string {
  const cleaned = isoCode.trim().toLowerCase();
  if (!cleaned) return '';

  try {
    const displayNames = new Intl.DisplayNames(['fr'], { type: 'language' });
    const resolved = displayNames.of(cleaned);
    if (resolved && resolved.trim()) {
      const text = resolved.trim();
      if (text.toLowerCase() === cleaned) {
        return cleaned.toUpperCase();
      }
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
  } catch {
    // Fallback below if runtime rejects an unusual language tag
  }

  return cleaned.toUpperCase();
}

function sortPostersByQuality(posters: readonly TmdbPosterImage[]): TmdbPosterImage[] {
  return [...posters].sort((a, b) => {
    const countDiff = (b.vote_count ?? 0) - (a.vote_count ?? 0);
    if (countDiff !== 0) return countDiff;
    return (b.vote_average ?? 0) - (a.vote_average ?? 0);
  });
}

export function pickPreferredPosterPath(
  defaultPosterPath: string | null | undefined,
  posters?: ReadonlyArray<TmdbPosterImage> | null,
): string | null {
  if (Array.isArray(posters) && posters.length > 0) {
    const valid = posters.filter(
      (p) => typeof p.file_path === 'string' && p.file_path.trim().length > 0,
    );

    const frPosters = sortPostersByQuality(
      valid.filter((p) => (p.iso_639_1 ?? '').toLowerCase() === 'fr'),
    );
    if (frPosters[0]?.file_path) return frPosters[0].file_path.trim();

    const enPosters = sortPostersByQuality(
      valid.filter((p) => (p.iso_639_1 ?? '').toLowerCase() === 'en'),
    );
    if (enPosters[0]?.file_path) return enPosters[0].file_path.trim();
  }

  return toNonEmptyString(defaultPosterPath);
}

export function mapTmdbSearchResult(
  raw: Record<string, unknown>,
  mediaType: TmdbMediaType,
): TmdbSearchCandidate {
  const tmdbId =
    typeof raw.id === 'number' && Number.isFinite(raw.id) ? Math.round(raw.id) : 0;

  const titleFr =
    (mediaType === 'tv'
      ? toNonEmptyString(raw.name) ?? toNonEmptyString(raw.original_name)
      : toNonEmptyString(raw.title) ?? toNonEmptyString(raw.original_title)) ?? '';

  const titleOriginal =
    mediaType === 'tv'
      ? toNonEmptyString(raw.original_name)
      : toNonEmptyString(raw.original_title);

  const year =
    mediaType === 'tv'
      ? extractYearFromDate(raw.first_air_date)
      : extractYearFromDate(raw.release_date);

  return {
    tmdb_id: tmdbId,
    media_type: mediaType,
    title_fr: titleFr,
    title_original: titleOriginal,
    year,
    poster_url: buildTmdbPosterUrl(
      typeof raw.poster_path === 'string' ? raw.poster_path : null,
    ),
    overview: toNonEmptyString(raw.overview),
  };
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const trimmed = val.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function mapTmdbDetails(
  raw: Record<string, unknown>,
  mediaType: TmdbMediaType,
  fallbackEnRaw?: Record<string, unknown> | null,
): TmdbMappedItem {
  const tmdbId =
    typeof raw.id === 'number' && Number.isFinite(raw.id) ? Math.round(raw.id) : 0;

  const titleFr =
    (mediaType === 'tv'
      ? toNonEmptyString(raw.name) ??
        toNonEmptyString(raw.original_name) ??
        toNonEmptyString(fallbackEnRaw?.name)
      : toNonEmptyString(raw.title) ??
        toNonEmptyString(raw.original_title) ??
        toNonEmptyString(fallbackEnRaw?.title)) ?? '';

  const titleOriginal =
    mediaType === 'tv'
      ? toNonEmptyString(raw.original_name)
      : toNonEmptyString(raw.original_title);

  const year =
    mediaType === 'tv'
      ? extractYearFromDate(raw.first_air_date)
      : extractYearFromDate(raw.release_date);

  // Credits & Director / Creators
  const creditsObj =
    raw.credits && typeof raw.credits === 'object'
      ? (raw.credits as Record<string, unknown>)
      : null;

  let director: string | null = null;
  if (mediaType === 'movie') {
    const crew = Array.isArray(creditsObj?.crew) ? creditsObj.crew : [];
    const directors = dedupeStrings(
      crew
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            (entry as Record<string, unknown>).job === 'Director',
        )
        .map((entry) => toNonEmptyString(entry.name) ?? '')
        .filter(Boolean),
    );
    director = directors.length > 0 ? directors.join(', ') : null;
  } else {
    const createdBy = Array.isArray(raw.created_by) ? raw.created_by : [];
    const creators = dedupeStrings(
      createdBy
        .filter(
          (entry): entry is Record<string, unknown> =>
            Boolean(entry) && typeof entry === 'object',
        )
        .map((entry) => toNonEmptyString(entry.name) ?? '')
        .filter(Boolean),
    );
    director = creators.length > 0 ? creators.join(', ') : null;
  }

  // Cast ordered by billing order (ascending), limited to 15
  const rawCast = Array.isArray(creditsObj?.cast) ? creditsObj.cast : [];
  const sortedCast = rawCast
    .filter(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry) && typeof entry === 'object',
    )
    .map((entry, idx) => ({
      name: toNonEmptyString(entry.name),
      order:
        typeof entry.order === 'number' && Number.isFinite(entry.order)
          ? entry.order
          : Number.MAX_SAFE_INTEGER,
      idx,
    }))
    .filter((entry): entry is { name: string; order: number; idx: number } =>
      Boolean(entry.name),
    )
    .sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.idx - b.idx;
    });

  const castMembers = dedupeStrings(sortedCast.map((entry) => entry.name)).slice(
    0,
    MAX_CAST_MEMBERS,
  );

  // Genres
  const rawGenres = Array.isArray(raw.genres) ? raw.genres : [];
  const genres = dedupeStrings(
    rawGenres
      .filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) && typeof entry === 'object',
      )
      .map((entry) => toNonEmptyString(entry.name) ?? '')
      .filter(Boolean),
  );

  // Duration
  let durationMin: number | null = null;
  if (mediaType === 'movie') {
    durationMin = toPositiveInt(raw.runtime);
  } else {
    const runTimes = Array.isArray(raw.episode_run_time) ? raw.episode_run_time : [];
    for (const rt of runTimes) {
      const valid = toPositiveInt(rt);
      if (valid) {
        durationMin = valid;
        break;
      }
    }
    if (!durationMin && raw.last_episode_to_air && typeof raw.last_episode_to_air === 'object') {
      durationMin = toPositiveInt(
        (raw.last_episode_to_air as Record<string, unknown>).runtime,
      );
    }
  }

  // Languages (from original_language ISO code -> French capitalized label)
  const originalLang = toNonEmptyString(raw.original_language);
  const formattedLang = originalLang ? formatLanguageLabelFr(originalLang) : '';
  const languages = formattedLang ? [formattedLang] : [];

  // Synopsis (FR priority, EN fallback)
  const synopsis =
    toNonEmptyString(raw.overview) ?? toNonEmptyString(fallbackEnRaw?.overview);

  // Poster (FR priority -> EN -> default poster_path)
  const imagesObj =
    raw.images && typeof raw.images === 'object'
      ? (raw.images as Record<string, unknown>)
      : null;
  const posters = Array.isArray(imagesObj?.posters)
    ? (imagesObj.posters as TmdbPosterImage[])
    : null;
  const preferredPosterPath = pickPreferredPosterPath(
    typeof raw.poster_path === 'string' ? raw.poster_path : null,
    posters,
  );
  const posterUrl = buildTmdbPosterUrl(preferredPosterPath);

  // Seasons (TV only, season_number > 0)
  let seasons: TmdbSeasonDraft[] = [];
  if (mediaType === 'tv') {
    const rawSeasons = Array.isArray(raw.seasons) ? raw.seasons : [];
    const fallbackSeasons = Array.isArray(fallbackEnRaw?.seasons)
      ? fallbackEnRaw.seasons
      : [];
    const enSeasonPosterByNumber = new Map<number, string>();
    for (const s of fallbackSeasons) {
      if (!s || typeof s !== 'object') continue;
      const obj = s as Record<string, unknown>;
      const num = toPositiveInt(obj.season_number);
      const path = toNonEmptyString(obj.poster_path);
      if (num && path) enSeasonPosterByNumber.set(num, path);
    }

    seasons = rawSeasons
      .filter(
        (s): s is Record<string, unknown> =>
          Boolean(s) && typeof s === 'object',
      )
      .map((s) => {
        const seasonNumber = toPositiveInt(s.season_number);
        if (!seasonNumber) return null;
        const episodeCount = Math.max(1, toPositiveInt(s.episode_count) ?? 1);
        const seasonYear = extractYearFromDate(s.air_date);
        const seasonPosterPath =
          toNonEmptyString(s.poster_path) ??
          enSeasonPosterByNumber.get(seasonNumber) ??
          null;
        return {
          season_number: seasonNumber,
          episode_count: episodeCount,
          year: seasonYear,
          poster_url: buildTmdbPosterUrl(seasonPosterPath),
        } satisfies TmdbSeasonDraft;
      })
      .filter((s): s is TmdbSeasonDraft => s !== null)
      .sort((a, b) => a.season_number - b.season_number);
  }

  return {
    tmdb_id: tmdbId,
    media_type: mediaType === 'tv' ? 'series' : 'movie',
    title_fr: titleFr,
    title_original: titleOriginal,
    year,
    director,
    cast_members: castMembers,
    genres,
    duration_min: durationMin,
    languages,
    synopsis,
    poster_url: posterUrl,
    seasons,
  };
}

export function evaluateTmdbConfidence(
  input: {
    title_fr: string;
    title_original?: string | null;
    year?: number | null;
  },
  candidate: Pick<TmdbSearchCandidate, 'title_fr' | 'title_original' | 'year'>,
): 'matched' | 'ambiguous' {
  const inputTitles = [input.title_fr, input.title_original ?? '']
    .map(normalizeTitleForCompare)
    .filter(Boolean);
  const candidateTitles = [candidate.title_fr, candidate.title_original ?? '']
    .map(normalizeTitleForCompare)
    .filter(Boolean);

  if (inputTitles.length === 0 || candidateTitles.length === 0) {
    return 'ambiguous';
  }

  const titleMatch = inputTitles.some((t) => candidateTitles.includes(t));
  if (!titleMatch) {
    return 'ambiguous';
  }

  if (
    typeof input.year === 'number' &&
    Number.isFinite(input.year) &&
    typeof candidate.year === 'number' &&
    Number.isFinite(candidate.year)
  ) {
    if (Math.abs(input.year - candidate.year) > 1) {
      return 'ambiguous';
    }
  }

  return 'matched';
}

const TMDB_IMAGE_PATH_RE = /^https?:\/\/image\.tmdb\.org\/t\/p\/[^/]+(\/[^?#]+)/i;

export function extractTmdbFilePath(url: string | null | undefined): string | null {
  const cleaned = toNonEmptyString(url);
  if (!cleaned) return null;
  const match = TMDB_IMAGE_PATH_RE.exec(cleaned);
  return match ? match[1] : null;
}

export function isSamePosterUrl(
  urlA: string | null | undefined,
  urlB: string | null | undefined,
): boolean {
  const a = toNonEmptyString(urlA);
  const b = toNonEmptyString(urlB);
  if (!a || !b) return false;
  const pathA = extractTmdbFilePath(a);
  const pathB = extractTmdbFilePath(b);
  if (pathA && pathB) return pathA === pathB;
  return a === b;
}

function toFiniteNonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}

function toFiniteIntNonNegative(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : 0;
}

export function mapTmdbImagesResponse(
  raw: Record<string, unknown>,
): TmdbImagesResponse {
  const rawPosters = Array.isArray(raw.posters) ? raw.posters : [];
  const seenPaths = new Set<string>();
  const posters: TmdbNormalizedPoster[] = [];

  for (const entry of rawPosters) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const rawPath = toNonEmptyString(obj.file_path);
    if (!rawPath) continue;
    const filePath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    if (seenPaths.has(filePath)) continue;
    seenPaths.add(filePath);

    const rawLang = toNonEmptyString(obj.iso_639_1);
    const iso = rawLang ? rawLang.toLowerCase() : null;

    posters.push({
      file_path: filePath,
      iso_639_1: iso,
      vote_average: toFiniteNonNegative(obj.vote_average),
      vote_count: toFiniteIntNonNegative(obj.vote_count),
      width: toFiniteIntNonNegative(obj.width),
      height: toFiniteIntNonNegative(obj.height),
      thumb_url: `${TMDB_IMAGE_BASE_W185}${filePath}`,
      preview_url: `${TMDB_IMAGE_BASE_W500}${filePath}`,
    });
  }

  posters.sort((a, b) => {
    const avgDiff = b.vote_average - a.vote_average;
    if (avgDiff !== 0) return avgDiff;
    const countDiff = b.vote_count - a.vote_count;
    if (countDiff !== 0) return countDiff;
    return b.width * b.height - a.width * a.height;
  });

  const countsByCode = new Map<string, number>();
  for (const poster of posters) {
    const code = poster.iso_639_1 ?? 'null';
    countsByCode.set(code, (countsByCode.get(code) ?? 0) + 1);
  }

  const getBaseName = (code: string): string =>
    code === 'null' ? 'Sans texte' : formatLanguageLabelFr(code);

  const getPriorityRank = (code: string): number => {
    if (code === 'fr') return 0;
    if (code === 'en') return 1;
    if (code === 'null') return 2;
    return 3;
  };

  const languages: TmdbPosterLanguageOption[] = Array.from(
    countsByCode.entries(),
  )
    .map(([code, count]) => ({
      code,
      baseName: getBaseName(code),
      count,
    }))
    .sort((a, b) => {
      const rankDiff = getPriorityRank(a.code) - getPriorityRank(b.code);
      if (rankDiff !== 0) return rankDiff;
      return a.baseName.localeCompare(b.baseName, 'fr', {
        sensitivity: 'base',
      });
    })
    .map(({ code, baseName, count }) => ({
      code,
      label: `${baseName} (${count})`,
      count,
    }));

  return { posters, languages };
}

export function selectInitialPosterLanguage(
  languages: ReadonlyArray<TmdbPosterLanguageOption>,
): { code: string; fallbackToEnglish: boolean } {
  if (languages.some((l) => l.code === 'fr')) {
    return { code: 'fr', fallbackToEnglish: false };
  }
  if (languages.some((l) => l.code === 'en')) {
    return { code: 'en', fallbackToEnglish: true };
  }
  if (languages.some((l) => l.code === 'null')) {
    return { code: 'null', fallbackToEnglish: false };
  }
  if (languages.length > 0) {
    return { code: languages[0].code, fallbackToEnglish: false };
  }
  return { code: 'all', fallbackToEnglish: false };
}
