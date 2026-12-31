import { NextRequest, NextResponse } from 'next/server';
import {
  mapTmdbImagesResponse,
  type TmdbMediaType,
} from '@/lib/tmdb/mapper';
import { tmdbFetch, TmdbServerError } from '@/lib/tmdb/server';

export const revalidate = 86400;

function parseMediaType(raw: string | null): TmdbMediaType | null {
  if (!raw || raw === 'movie') return 'movie';
  if (raw === 'tv' || raw === 'series') return 'tv';
  return null;
}

function parsePositiveId(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tmdbId = parsePositiveId(searchParams.get('id'));
  const mediaType = parseMediaType(searchParams.get('type'));

  if (!tmdbId) {
    return NextResponse.json(
      {
        posters: [],
        languages: [],
        error: 'Paramètre "id" invalide (entier positif attendu).',
      },
      { status: 400 },
    );
  }
  if (!mediaType) {
    return NextResponse.json(
      {
        posters: [],
        languages: [],
        error: 'Paramètre "type" invalide (attendu : "movie" ou "tv").',
      },
      { status: 400 },
    );
  }

  try {
    const raw = await tmdbFetch<Record<string, unknown>>(
      `/${mediaType}/${tmdbId}/images`,
    );
    return NextResponse.json(mapTmdbImagesResponse(raw));
  } catch (err) {
    if (err instanceof TmdbServerError) {
      return NextResponse.json(
        { posters: [], languages: [], error: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json(
      {
        posters: [],
        languages: [],
        error: 'Erreur interne lors de la récupération des affiches TMDB.',
      },
      { status: 500 },
    );
  }
}
