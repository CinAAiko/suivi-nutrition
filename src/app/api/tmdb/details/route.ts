import { NextRequest, NextResponse } from 'next/server';
import { mapTmdbDetails, type TmdbMediaType } from '@/lib/tmdb/mapper';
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

function needsEnglishFallback(
  frRaw: Record<string, unknown>,
  mediaType: TmdbMediaType,
): boolean {
  const overview =
    typeof frRaw.overview === 'string' ? frRaw.overview.trim() : '';
  if (!overview) return true;

  if (mediaType === 'tv' && Array.isArray(frRaw.seasons)) {
    return frRaw.seasons.some((season) => {
      if (!season || typeof season !== 'object') return false;
      const obj = season as Record<string, unknown>;
      const seasonNumber =
        typeof obj.season_number === 'number' ? obj.season_number : 0;
      const posterPath =
        typeof obj.poster_path === 'string' ? obj.poster_path.trim() : '';
      return seasonNumber > 0 && !posterPath;
    });
  }

  return false;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tmdbId = parsePositiveId(searchParams.get('id'));
  const mediaType = parseMediaType(searchParams.get('type'));

  if (!tmdbId) {
    return NextResponse.json(
      { error: 'Paramètre "id" invalide (entier positif attendu).' },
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
    const endpoint = `/${mediaType}/${tmdbId}`;
    const frRaw = await tmdbFetch<Record<string, unknown>>(endpoint, {
      language: 'fr-FR',
      append_to_response: 'credits,images',
      include_image_language: 'fr,en,null',
    });

    let enRaw: Record<string, unknown> | null = null;
    if (needsEnglishFallback(frRaw, mediaType)) {
      try {
        enRaw = await tmdbFetch<Record<string, unknown>>(endpoint, {
          language: 'en-US',
        });
      } catch {
        // Fallback EN is best-effort; keep French payload if unavailable
        enRaw = null;
      }
    }

    const item = mapTmdbDetails(frRaw, mediaType, enRaw);
    return NextResponse.json({ item });
  } catch (err) {
    if (err instanceof TmdbServerError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: 'Erreur interne lors de la récupération des détails TMDB.' },
      { status: 500 },
    );
  }
}
