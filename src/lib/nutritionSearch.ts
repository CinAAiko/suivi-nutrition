/**
 * Shared text search utility for /nutrition.
 * Case-, accent-, ligature- (œ/æ), separator-, word-order-, and simple-plural-insensitive.
 */

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-–—_'’(),/.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stemSimplePlural(token: string): string {
  if (token.length > 2 && token.endsWith('s')) {
    return token.slice(0, -1);
  }
  return token;
}

export function tokenizeQuery(text: string): string[] {
  const normalized = normalizeSearchText(text);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean).map(stemSimplePlural);
}

export function matchesAllTokens(target: string, query: string): boolean {
  const queryTokens = tokenizeQuery(query);
  if (queryTokens.length === 0) return true;

  const normalizedTarget = normalizeSearchText(target);
  if (!normalizedTarget) return false;

  const targetTokens = normalizedTarget
    .split(' ')
    .filter(Boolean)
    .map(stemSimplePlural);

  return queryTokens.every(
    (qt) =>
      normalizedTarget.includes(qt) ||
      targetTokens.some((tt) => tt.includes(qt)),
  );
}

export function getSearchRelevanceScore(target: string, query: string): number {
  const normQuery = normalizeSearchText(query);
  const queryTokens = tokenizeQuery(query);
  if (!normQuery || queryTokens.length === 0) return 0;

  const normTarget = normalizeSearchText(target);
  if (!normTarget) return 0;

  const targetRawTokens = normTarget.split(' ').filter(Boolean);
  const targetStemTokens = targetRawTokens.map(stemSimplePlural);

  const allMatch = queryTokens.every(
    (qt) =>
      normTarget.includes(qt) || targetStemTokens.some((tt) => tt.includes(qt)),
  );
  if (!allMatch) return 0;

  const stemmedTargetPhrase = targetStemTokens.join(' ');
  const stemmedQueryPhrase = queryTokens.join(' ');

  if (normTarget === normQuery || stemmedTargetPhrase === stemmedQueryPhrase) {
    return 100;
  }
  if (
    normTarget.startsWith(normQuery) ||
    stemmedTargetPhrase.startsWith(stemmedQueryPhrase)
  ) {
    return 80;
  }
  const allWordPrefixes = queryTokens.every(
    (qt) =>
      targetRawTokens.some((tw) => tw.startsWith(qt)) ||
      targetStemTokens.some((tw) => tw.startsWith(qt)),
  );
  if (allWordPrefixes) {
    return 60;
  }
  return 40;
}
