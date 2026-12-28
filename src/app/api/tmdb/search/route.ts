import { NextRequest, NextResponse } from 'next/server';
import {
  mapTmdbSearchResult,
  type TmdbMediaType,
} from '@/lib/tmdb/mapper';
import { tmdbFetch, TmdbServerError } from '@/lib/tmdb/server';

export const revalidate = 86400;

const MAX_RESULTS = 8;

function parseMediaType(raw: string | null): TmdbMediaType | null {
  if (!raw || raw === 'movie') return 'movie';
  if (raw === 'tv' || raw === 'series') return 'tv';
  return null;
}

function parseYear(raw: string | null): number | null {
  if (!raw || !raw.trim()) return null;
  if (!/^\d{4}$/.test(raw.trim())) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 1880 || parsed > 2100) return null;
  return parsed;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const query = (searchParams.get('q') ?? '').trim();
  const mediaType = parseMediaType(searchParams.get('type'));
  const year = parseYear(searchParams.get('year'));

  if (!query) {
    return NextResponse.json(
      { error: 'Paramètre de recherche "q" manquant.' },
      { status: 400 },
    );
  }
  if (!mediaType) {
    return NextResponse.json(
      { error: 'Paramètre "type" invalide (attendu : "movie" ou "tv").' },
      { status: 400 },
    );
  }

  try {
    const endpoint = mediaType === 'tv' ? '/search/tv' : '/search/movie';
    const params: Record<string, string | number | boolean> = {
      query,
      language: 'fr-FR',
      include_adult: false,
    };
    if (year !== null) {
      if (mediaType === 'tv') {
        params.first_air_date_year = year;
      } else {
        params.year = year;
      }
    }

    const data = await tmdbFetch<{ results?: unknown[] }>(endpoint, params);
    const rawResults = Array.isArray(data.results) ? data.results : [];
    const results = rawResults
      .filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry),
      )
      .slice(0, MAX_RESULTS)
      .map((entry) => mapTmdbSearchResult(entry, mediaType))
      .filter((entry) => entry.tmdb_id > 0 && entry.title_fr.length > 0);

    return NextResponse.json({ results });
  } catch (err) {
    if (err instanceof TmdbServerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Erreur interne lors de la recherche TMDB.' },
      { status: 500 },
    );
  }
}
