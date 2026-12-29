import { del, get, set, update } from "idb-keyval";
import type { LeadSheetSong } from "../../types/index.ts";
import { PRESET_SONGS } from "./presets.ts";
import { validateScoreDocument } from "../score/validation.ts";
import type { ScoreDocument } from "../../types/score.ts";

const SONGBOOK_STORAGE_KEY = "accordion_songbook_records";
const SONGBOOK_QUARANTINE_KEY = "accordion_songbook_quarantine";
const SONGBOOK_SCHEMA_VERSION = 2;
const MAX_SONGBOOK_BYTES = 10 * 1024 * 1024;
const SOURCE_ASSET_KEY_PREFIX = "accordion_score_source_";
const DERIVED_CACHE_KEY_PREFIX = "accordion_score_derived_";

// In-memory fallback for non-IndexedDB environments (e.g. headless unit tests)
const memoryStore = new Map<string, unknown>();
// Ephemeral photo sources intentionally never enter IndexedDB. They remain available only for
// the current tab/session so a just-imported guided photo can be played before a reload.
const ephemeralScoreAssets = new Map<string, Blob>();

interface SongbookEnvelope {
  version: number;
  songs: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeScore(value: unknown): ScoreDocument | undefined {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.source)) return undefined;
  const candidate = value as unknown as ScoreDocument;
  try {
    const result = validateScoreDocument(candidate);
    return result.valid ? candidate : undefined;
  } catch {
    // Imported JSON is untrusted; malformed nested values must be quarantined, not crash reads.
    return undefined;
  }
}

/** Normalize legacy and current song records without mutating the input. */
export function normalizeSongRecord(value: unknown): LeadSheetSong | undefined {
  if (!isRecord(value)) return undefined;
  if (typeof value.id !== "string" || !value.id.trim() || typeof value.title !== "string") {
    return undefined;
  }
  if (typeof value.rawText !== "string" || !Array.isArray(value.lines)) return undefined;
  if (value.lines.length > 100_000) return undefined;
  const capoRaw = typeof value.capoFret === "number" && Number.isFinite(value.capoFret)
    ? value.capoFret
    : typeof value.capo === "number" && Number.isFinite(value.capo)
    ? value.capo
    : 0;
  const capoFret = ((Math.trunc(capoRaw) % 12) + 12) % 12;
  const updatedAt = typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt)
    ? value.updatedAt
    : Date.now();
  const createdAt = typeof value.createdAt === "number" && Number.isFinite(value.createdAt)
    ? value.createdAt
    : updatedAt;
  let score: ScoreDocument | undefined;
  if (value.score !== undefined) {
    score = normalizeScore(value.score);
    if (!score) return undefined;
  }
  return {
    ...(value as unknown as LeadSheetSong),
    id: value.id,
    title: value.title,
    capoFret,
    capo: capoFret,
    rawText: value.rawText,
    lines: value.lines as LeadSheetSong["lines"],
    score,
    createdAt,
    updatedAt,
  };
}

function unwrapSongs(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray(value.songs)) return value.songs;
  return [];
}

async function quarantine(records: unknown[]): Promise<void> {
  if (records.length === 0) return;
  const existing = isIndexedDbAvailable()
    ? await get<unknown[]>(SONGBOOK_QUARANTINE_KEY) || []
    : (memoryStore.get(SONGBOOK_QUARANTINE_KEY) as unknown[] | undefined) || [];
  const bounded = [...existing, ...records].slice(-100);
  if (isIndexedDbAvailable()) await set(SONGBOOK_QUARANTINE_KEY, bounded);
  else memoryStore.set(SONGBOOK_QUARANTINE_KEY, bounded);
}

function storedRows(stored: unknown) {
  if (stored === undefined) return [];
  if (Array.isArray(stored)) return stored as unknown[];
  if (
    isRecord(stored) && Array.isArray(stored.songs) &&
    (stored.version === undefined || stored.version === 1 ||
      stored.version === SONGBOOK_SCHEMA_VERSION)
  ) {
    return stored.songs as unknown[];
  }
  throw new Error("Unrecognized songbook format. Your library has been left untouched.");
}

function readableSongs(rows: unknown[]) {
  return rows.map(normalizeSongRecord).filter((song): song is LeadSheetSong => !!song);
}

/** Work on the raw rows in a single IndexedDB transaction. A second tab's
 * save cannot overwrite a concurrent import. Leave unrelated legacy rows,
 * including records this version cannot display, exactly as received. */
async function changeRows(change: (rows: unknown[]) => unknown[]): Promise<unknown[]> {
  let rows: unknown[] = [];
  const apply = (stored: unknown): SongbookEnvelope => {
    rows = change(storedRows(stored));
    return {
      ...(isRecord(stored) && !Array.isArray(stored) ? stored : {}),
      version: SONGBOOK_SCHEMA_VERSION,
      songs: rows,
    };
  };
  if (isIndexedDbAvailable()) await update<unknown>(SONGBOOK_STORAGE_KEY, apply);
  else memoryStore.set(SONGBOOK_STORAGE_KEY, apply(memoryStore.get(SONGBOOK_STORAGE_KEY)));
  return rows;
}

function rowId(row: unknown) {
  return isRecord(row) && typeof row.id === "string" ? row.id : undefined;
}

function isIndexedDbAvailable(): boolean {
  return typeof globalThis !== "undefined" &&
    typeof (globalThis as unknown as { indexedDB?: unknown }).indexedDB !== "undefined";
}

/**
 * Fetch all saved lead sheets from IndexedDB or memory fallback
 */
export async function getSongs(): Promise<LeadSheetSong[]> {
  const stored = isIndexedDbAvailable()
    ? await get<unknown>(SONGBOOK_STORAGE_KEY)
    : memoryStore.get(SONGBOOK_STORAGE_KEY);
  return readableSongs(storedRows(stored));
}

/**
 * Fetch a single lead sheet by ID
 */
export async function getSong(id: string): Promise<LeadSheetSong | undefined> {
  const songs = await getSongs();
  return songs.find((s) => s.id === id);
}

/**
 * Save or update a song in IndexedDB
 */
export async function saveSong(song: LeadSheetSong): Promise<LeadSheetSong[]> {
  const updated = normalizeSongRecord({
    ...song,
    updatedAt: Date.now(),
    createdAt: song.createdAt || Date.now(),
  });
  if (!updated) throw new Error("This sheet could not be saved. Check the source and try again.");
  const result = await changeRows((rows) => {
    const index = rows.findIndex((row) => rowId(row) === song.id);
    if (index < 0) return [updated, ...rows];
    const next = rows.slice();
    next[index] = updated;
    return next;
  });
  return readableSongs(result);
}

/** Remove only the selected entry and any image with no remaining owner. */
export async function deleteSong(id: string): Promise<LeadSheetSong[]> {
  let assetId: string | undefined;
  const rows = await changeRows((rows) => {
    const source = normalizeSongRecord(rows.find((row) => rowId(row) === id))?.score?.source;
    if (source?.kind === "photo") assetId = source.assetId;
    return rows.filter((row) => rowId(row) !== id);
  });
  const shared = assetId && rows.some((row) =>
    isRecord(row) && isRecord(row.score) &&
    isRecord(row.score.source) && row.score.source.assetId === assetId
  );
  if (assetId && !shared) await deleteScoreAsset(assetId);
  await deleteScoreDerivedCaches(id);
  return readableSongs(rows);
}

/** Add the bundled presets only to an empty book or by explicit request. */
export async function initPresets(force = false): Promise<LeadSheetSong[]> {
  if (!force) {
    const songs = await getSongs();
    if (songs.length) return songs;
  }
  const presetIds = new Set(PRESET_SONGS.map((song) => song.id));
  const rows = await changeRows((rows) => {
    if (rows.length && !force) return rows;
    return [...PRESET_SONGS, ...rows.filter((row) => !presetIds.has(rowId(row) ?? ""))];
  });
  return readableSongs(rows);
}

/**
 * Export entire songbook as JSON string
 */
export async function exportSongbook(): Promise<string> {
  const songs = await getSongs();
  return JSON.stringify(
    {
      version: SONGBOOK_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      sourcePolicy: "photo-assets-are-references-only",
      songs,
    },
    null,
    2,
  );
}

/**
 * Import a JSON songbook string, merging with or replacing current songs
 */
export async function importSongbook(
  jsonString: string,
  mode: "merge" | "replace" = "merge",
): Promise<LeadSheetSong[]> {
  if (new TextEncoder().encode(jsonString).byteLength > MAX_SONGBOOK_BYTES) {
    throw new Error("Invalid songbook JSON: file exceeds the 10 MiB import limit.");
  }
  const parsed = JSON.parse(jsonString);
  const rawSongs = unwrapSongs(parsed);
  const incomingSongs: LeadSheetSong[] = [];
  const invalid: unknown[] = [];
  for (const raw of rawSongs) {
    const normalized = normalizeSongRecord(raw);
    if (normalized) incomingSongs.push(normalized);
    else invalid.push(raw);
  }

  if (!incomingSongs.length) {
    throw new Error("Invalid songbook JSON: No valid songs found.");
  }
  if (invalid.length) {
    await quarantine(invalid);
    throw new Error(`Invalid songbook JSON: ${invalid.length} malformed record(s) rejected.`);
  }

  const result = await changeRows((rows) => {
    if (mode === "replace") return incomingSongs;
    const merged = rows.slice();
    const positions = new Map(rows.map((row, i) => [rowId(row), i]));
    for (const song of incomingSongs) {
      const index = positions.get(song.id);
      if (index === undefined) {
        positions.set(song.id, merged.length);
        merged.push(song);
      } else merged[index] = song;
    }
    return merged;
  });
  return readableSongs(result);
}

/**
 * Clear storage (useful in tests)
 */
export async function clearSongbook(): Promise<void> {
  if (isIndexedDbAvailable()) {
    await del(SONGBOOK_STORAGE_KEY);
    await del(SONGBOOK_QUARANTINE_KEY);
  } else {
    memoryStore.delete(SONGBOOK_STORAGE_KEY);
    memoryStore.delete(SONGBOOK_QUARANTINE_KEY);
  }
}

/** Remove an opted-in photo source asset when its owning score is deleted. */
export async function deleteScoreAsset(assetId: string): Promise<void> {
  if (!assetId.trim()) return;
  ephemeralScoreAssets.delete(assetId);
  const key = `${SOURCE_ASSET_KEY_PREFIX}${assetId}`;
  if (isIndexedDbAvailable()) await del(key);
  else memoryStore.delete(key);
}

/** Keep a photo available for the current session without persisting its bytes. */
export function registerEphemeralScoreAsset(assetId: string, blob: Blob): void {
  if (!assetId.trim()) throw new Error("Photo asset ID is required.");
  if (typeof Blob === "undefined" || !(blob instanceof Blob) || blob.size === 0) {
    throw new Error("Photo asset must be a non-empty Blob.");
  }
  ephemeralScoreAssets.set(assetId, blob);
}

/** Persist an opted-in original photo outside the songbook JSON envelope. */
export async function saveScoreAsset(assetId: string, blob: Blob): Promise<void> {
  if (!assetId.trim()) throw new Error("Photo asset ID is required.");
  if (
    typeof Blob === "undefined" || !(blob instanceof Blob) || blob.size === 0 ||
    blob.size > 10 * 1024 * 1024
  ) {
    throw new Error("Photo asset must be between 1 byte and 10 MiB.");
  }
  const key = `${SOURCE_ASSET_KEY_PREFIX}${assetId}`;
  if (isIndexedDbAvailable()) await set(key, blob);
  else memoryStore.set(key, blob);
}

/** Read an opted-in original photo; missing assets are an expected recoverable state. */
export async function getScoreAsset(assetId: string): Promise<Blob | undefined> {
  if (!assetId.trim()) return undefined;
  const ephemeral = ephemeralScoreAssets.get(assetId);
  if (ephemeral) return ephemeral;
  const key = `${SOURCE_ASSET_KEY_PREFIX}${assetId}`;
  if (isIndexedDbAvailable()) return await get<Blob>(key);
  return memoryStore.get(key) as Blob | undefined;
}

/** Remove score-derived caches while leaving shared model artifacts untouched. */
export async function deleteScoreDerivedCaches(songId: string): Promise<void> {
  if (!songId.trim()) return;
  const key = `${DERIVED_CACHE_KEY_PREFIX}${songId}`;
  if (isIndexedDbAvailable()) await del(key);
  else memoryStore.delete(key);
}
