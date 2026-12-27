import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase';

export const BACKUP_PAGE_SIZE = 1000;
export const BACKUP_CHUNK_SIZE = 300;

export interface TransferQueryResult<T = Record<string, unknown>> {
  data: T[] | null;
  error: unknown;
}

export interface TransferSelectBuilderLike<T = Record<string, unknown>> {
  order(column: string, options?: { ascending?: boolean }): TransferSelectBuilderLike<T>;
  range(from: number, to: number): PromiseLike<TransferQueryResult<T>>;
}

export interface TransferDeleteFilterLike {
  neq(column: string, value: string): PromiseLike<{ error: unknown }>;
}

export interface TransferTableLike {
  select(
    columns?: string,
    options?: { count?: 'exact'; head?: boolean },
  ): TransferSelectBuilderLike & PromiseLike<{ count: number | null; error: unknown }>;
  insert(values: readonly object[]): PromiseLike<{ error: unknown }>;
  upsert(
    values: readonly object[],
    options?: { onConflict?: string },
  ): PromiseLike<{ error: unknown }>;
  delete(): TransferDeleteFilterLike;
}

export interface TransferClientLike {
  from(table: string): TransferTableLike;
}

export interface FetchAllRowsOptions {
  client?: SupabaseClient | TransferClientLike;
  pageSize?: number;
}

export interface ChunkWriteOptions {
  client?: SupabaseClient | TransferClientLike;
  onChunkProgress?: (done: number, total: number) => void;
}

function resolveTransferClient(
  override?: SupabaseClient | TransferClientLike,
): TransferClientLike {
  const client = override ?? getSupabaseClient();
  if (!client) {
    throw new Error('Supabase n’est pas configuré.');
  }
  return client as unknown as TransferClientLike;
}

export function chunkArray<T>(
  rows: readonly T[],
  chunkSize: number = BACKUP_CHUNK_SIZE,
): T[][] {
  if (rows.length === 0) return [];
  const safeSize = Math.max(1, Math.floor(chunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += safeSize) {
    chunks.push(rows.slice(i, i + safeSize));
  }
  return chunks;
}

/**
 * Fetches every row from a Supabase table using deterministic ordering and
 * `.range(from, to)` pagination so tables exceeding 1,000 rows are never
 * silently truncated.
 */
export async function fetchAllRows<T = Record<string, unknown>>(
  table: string,
  orderColumns: readonly string[] = ['id'],
  options?: FetchAllRowsOptions,
): Promise<T[]> {
  const sb = resolveTransferClient(options?.client);
  const pageSize = Math.max(1, Math.floor(options?.pageSize ?? BACKUP_PAGE_SIZE));
  const cols = orderColumns.length > 0 ? orderColumns : ['id'];

  const all: T[] = [];
  let from = 0;

  while (true) {
    let query = sb.from(table).select('*') as TransferSelectBuilderLike<T>;
    for (const col of cols) {
      query = query.order(col, { ascending: true });
    }
    const to = from + pageSize - 1;
    const { data, error } = await query.range(from, to);
    if (error) throw error;

    const batch = Array.isArray(data) ? data : [];
    all.push(...batch);

    if (batch.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return all;
}

/**
 * Inserts rows in bounded batches to avoid timeouts or oversized payloads.
 */
export async function insertInChunks<T extends object>(
  table: string,
  rows: readonly T[],
  chunkSize: number = BACKUP_CHUNK_SIZE,
  options?: ChunkWriteOptions,
): Promise<number> {
  if (rows.length === 0) return 0;
  const sb = resolveTransferClient(options?.client);
  const chunks = chunkArray(rows, chunkSize);
  let done = 0;

  for (const chunk of chunks) {
    const { error } = await sb.from(table).insert(chunk);
    if (error) throw error;
    done += chunk.length;
    options?.onChunkProgress?.(done, rows.length);
  }

  return done;
}

function buildConflictKey(row: object, columns: readonly string[]): string {
  const rec = row as Record<string, unknown>;
  return JSON.stringify(columns.map((col) => rec[col] ?? null));
}

/**
 * Deduplicates rows by the conflict columns (last entry wins) so Postgres
 * never rejects a batch with "ON CONFLICT DO UPDATE command cannot affect
 * row a second time".
 */
function deduplicateByConflict<T extends object>(
  rows: readonly T[],
  conflictColumns: readonly string[],
): T[] {
  if (conflictColumns.length === 0) return [...rows];
  const byKey = new Map<string, T>();
  for (const row of rows) {
    byKey.set(buildConflictKey(row, conflictColumns), row);
  }
  return Array.from(byKey.values());
}

/**
 * Upserts rows in bounded batches using the specified conflict target
 * (e.g. "id", "profile_id,local_date", "item_id,season_number").
 */
export async function upsertInChunks<T extends object>(
  table: string,
  rows: readonly T[],
  onConflict: string = 'id',
  chunkSize: number = BACKUP_CHUNK_SIZE,
  options?: ChunkWriteOptions,
): Promise<number> {
  if (rows.length === 0) return 0;
  const sb = resolveTransferClient(options?.client);
  const conflictColumns = onConflict
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const uniqueRows = deduplicateByConflict(rows, conflictColumns);
  const chunks = chunkArray(uniqueRows, chunkSize);
  let done = 0;

  for (const chunk of chunks) {
    const { error } = await sb.from(table).upsert(chunk, { onConflict });
    if (error) throw error;
    done += chunk.length;
    options?.onChunkProgress?.(done, uniqueRows.length);
  }

  return done;
}
