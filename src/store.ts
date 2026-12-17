import { useSyncExternalStore } from 'react';
import { publish, type DocumentsShare } from './lib/kmeSuite';
import { setLiveIds } from './ids';
import { liveMode, supabase } from './lib/supabase';
import { fetchAll, persist as persistRemote, signedUrl, type Client } from './remote';
import { getUser } from './session';
import { latest, type Result } from './documents';
import { emptyDb, sampleDb } from './seed';
import type { Actor, Db } from './types';

setLiveIds(liveMode);

const KEY = 'kme-documents:v1';
const listeners = new Set<() => void>();
let cache: Db | null = null;

function load(): Db {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...emptyDb(), ...(JSON.parse(raw) as Db) } : emptyDb();
  } catch {
    cache = emptyDb();
  }
  return cache;
}

/** Saves to browser storage. Returns false when the browser has no room left, so the change can be refused. */
function persist(db: Db): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    return true;
  } catch {
    return false;
  }
}

function commit(db: Db): string | null {
  if (liveMode) {
    cache = db;
    listeners.forEach((l) => l());
    shareWithSuite(db);
    return null;
  }
  if (!persist(db)) return 'Browser storage is full, so this was not saved. Remove a document or use a smaller file.';
  cache = db;
  listeners.forEach((l) => l());
  shareWithSuite(db);
  return null;
}

/** Publishes document details (never file contents) so other KME apps can see status and review dates. Confidential documents are left out. */
export function shareWithSuite(db: Db = load()): void {
  const share: DocumentsShare = {
    documents: db.docs.filter((d) => !d.confidential).map((d) => ({
      id: d.id, title: d.title, category: d.category, status: d.status, version: latest(d).number, updatedAt: d.updatedAt, reviewBy: d.reviewBy, linkedTo: d.linkedTo,
    })),
  };
  publish('documents', share, 'KME Documents');
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener('storage', onStorage);
  };
};

// ---- Live mode (Supabase) ----
let syncError: string | null = null;
let queue: Promise<void> = Promise.resolve();
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
const client = supabase as unknown as Client | null;

async function refresh(): Promise<void> {
  if (!client) return;
  try {
    const r = await fetchAll(client);
    cache = r.db;
    listeners.forEach((l) => l());
    shareWithSuite(r.db);
  } catch (e) {
    syncError = e instanceof Error ? e.message : 'Could not load data';
    listeners.forEach((l) => l());
  }
}

/** Start loading from the server once someone is signed in, and keep the data fresh while the app is open. */
export function startLive(): () => void {
  if (!supabase || !client) return () => {};
  void refresh();
  const soon = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refresh(), 400);
  };
  const channel = supabase.channel('documents-changes');
  for (const table of ['documents', 'document_versions', 'document_events']) channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
  channel.subscribe();
  return () => void supabase?.removeChannel(channel);
}

function saveRemote(prev: Db, next: Db): void {
  if (!client) return;
  syncError = null;
  queue = queue.then(async () => {
    try {
      await persistRemote(client, prev, next);
    } catch (e) {
      syncError = e instanceof Error ? e.message : 'Could not save';
    }
    await refresh(); // success: pick up server-set fields; failure: roll back to what the server holds
  });
}

export const useSyncError = (): string | null => useSyncExternalStore(subscribe, () => syncError);

/** Opens a stored file through a short-lived link. Returns an error message or null. */
export async function downloadFile(path: string, name: string): Promise<string | null> {
  if (!client) return 'File storage is not connected.';
  try {
    const url = await signedUrl(client, path);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.target = '_blank';
    a.rel = 'noopener';
    a.click();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'Could not download the file.';
  }
}

export const useDb = (): Db => useSyncExternalStore(subscribe, load);

/** Role comes from the signed-in KME account. */
export function actor(): Actor {
  const u = getUser();
  return { name: u?.name ?? 'Unknown user', role: u?.role === 'Owner' ? 'Owner' : 'Manager' };
}

/** Runs a pure rule against the current data and saves the result. Returns an error message or null. */
export function run(fn: (db: Db, by: Actor) => Result): string | null {
  const r = fn(load(), actor());
  if (!r.ok) return r.error;
  const prev = load();
  const err = commit(r.db);
  if (!err && liveMode) saveRemote(prev, r.db);
  return err;
}

export const loadSample = () => (liveMode ? null : commit(sampleDb()));
export const clearAll = () => (liveMode ? null : commit(emptyDb()));
