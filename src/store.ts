import { useSyncExternalStore } from 'react';
import { getUser, publish, type DocumentsShare } from './lib/kmeSuite';
import { latest, type Result } from './documents';
import { emptyDb, sampleDb } from './seed';
import type { Actor, Db } from './types';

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
  return commit(r.db);
}

export const loadSample = () => commit(sampleDb());
export const clearAll = () => commit(emptyDb());
