const TMDB_API_BASE = 'https://api.themoviedb.org/3';

export class TmdbServerError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'TmdbServerError';
    this.status = status;
  }
}

export interface TmdbRequestConfig {
  url: string;
  headers: Record<string, string>;
  authMode: 'bearer' | 'api_key';
}

export function buildTmdbRequestConfig(
  path: string,
  params: Record<string, string | number | boolean | null | undefined>,
  apiKey: string,
): TmdbRequestConfig {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${TMDB_API_BASE}${normalizedPath}`);
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    url.searchParams.set(key, String(value));
  }

  const trimmedKey = apiKey.trim();
  const isV4BearerToken =
    trimmedKey.startsWith('eyJ') || trimmedKey.length > 40;

  if (isV4BearerToken) {
    headers.Authorization = `Bearer ${trimmedKey}`;
    return { url: url.toString(), headers, authMode: 'bearer' };
  }

  url.searchParams.set('api_key', trimmedKey);
  return { url: url.toString(), headers, authMode: 'api_key' };
}

export async function tmdbFetch<T = Record<string, unknown>>(
  path: string,
  params: Record<string, string | number | boolean | null | undefined> = {},
): Promise<T> {
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!apiKey) {
    throw new TmdbServerError(
      'Clé TMDB_API_KEY non configurée côté serveur. Vous pouvez continuer en saisie manuelle.',
      503,
    );
  }

  const { url, headers } = buildTmdbRequestConfig(path, params, apiKey);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers,
      next: { revalidate: 86400 },
    });
  } catch {
    throw new TmdbServerError(
      'Impossible de contacter l’API TMDB pour le moment.',
      502,
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new TmdbServerError(
        'Clé TMDB_API_KEY invalide ou refusée par TMDB.',
        502,
      );
    }
    if (response.status === 404) {
      throw new TmdbServerError('Fiche introuvable sur TMDB.', 404);
    }
    if (response.status === 429) {
      throw new TmdbServerError(
        'Trop de requêtes envoyées à TMDB. Réessaie dans un instant.',
        429,
      );
    }
    throw new TmdbServerError(
      `Erreur TMDB (HTTP ${response.status}).`,
      502,
    );
  }

  return (await response.json()) as T;
}
