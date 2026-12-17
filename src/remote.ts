import type { AuditEvent, Category, Db, Doc, Status, Version } from './types';

/** Reads and writes Supabase. The pure rules in documents.ts decide what is allowed; the database enforces it again. */
export interface Profile {
  id: string;
  name: string;
}
export interface Query<T = unknown> extends PromiseLike<{ data: T | null; error: { message: string } | null }> {
  select(cols?: string): Query<T>;
  order(col: string, o?: { ascending: boolean }): Query<T>;
  eq(col: string, v: string): Query<T>;
  insert(rows: object | object[]): Query<T>;
  update(row: object): Query<T>;
  delete(): Query<T>;
}
export interface Storage {
  from(bucket: string): {
    upload(path: string, body: Blob, opts?: { contentType?: string }): PromiseLike<{ error: { message: string } | null }>;
    createSignedUrl(path: string, seconds: number): PromiseLike<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
  };
}
export interface Client {
  from(table: string): Query;
  storage: Storage;
}

interface DocRow { id: string; title: string; category: Category; owner_id: string | null; tags: string[]; status: Status; confidential: boolean; review_by: string | null; linked_to: string | null; created_at: string; updated_at: string }
interface VersionRow { document_id: string; number: number; created_by: string | null; created_at: string; note: string; body_text: string | null; file_name: string | null; storage_path: string | null; size: number }
interface EventRow { document_id: string; by_id: string | null; at: string; action: string }

export function fromRows(docs: DocRow[], versions: VersionRow[], events: EventRow[], profiles: Profile[]): Db {
  const name = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? 'Unknown user';
  return {
    seq: 0,
    docs: docs.map((d): Doc => ({
      id: d.id, title: d.title, category: d.category, owner: name(d.owner_id), tags: d.tags ?? [], status: d.status, confidential: d.confidential,
      reviewBy: d.review_by ?? undefined, linkedTo: d.linked_to ?? undefined, createdAt: d.created_at, updatedAt: d.updated_at,
      versions: versions.filter((v) => v.document_id === d.id).sort((a, b) => a.number - b.number).map((v): Version => ({
        number: v.number, by: name(v.created_by), at: v.created_at, note: v.note, text: v.body_text ?? undefined, fileName: v.file_name ?? undefined, storagePath: v.storage_path ?? undefined, size: v.size,
      })),
      audit: events.filter((e) => e.document_id === d.id).sort((a, b) => a.at.localeCompare(b.at)).map((e): AuditEvent => ({ at: e.at, by: name(e.by_id), action: e.action })),
    })),
  };
}

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

export async function fetchAll(c: Client): Promise<{ db: Db; staff: Profile[] }> {
  const get = async <T,>(q: Query): Promise<T> => {
    const { data, error } = await q;
    fail(error);
    return (data ?? []) as T;
  };
  const [docs, versions, events, profiles] = await Promise.all([
    get<DocRow[]>(c.from('documents').select('*').order('created_at', { ascending: false })),
    get<VersionRow[]>(c.from('document_versions').select('*')),
    get<EventRow[]>(c.from('document_events').select('*')),
    get<Profile[]>(c.from('profiles').select('id,name')),
  ]);
  return { db: fromRows(docs, versions, events, profiles), staff: profiles };
}

const safeName = (n: string) => n.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';

/** Uploads the file (when there is one) and records the version. The version number and author are set by the database. */
async function addVersionRow(c: Client, docId: string, v: Version): Promise<void> {
  let storage_path: string | null = null;
  if (v.dataUrl) {
    storage_path = `${docId}/${crypto.randomUUID()}-${safeName(v.fileName ?? 'file')}`;
    const blob = await (await fetch(v.dataUrl)).blob();
    const up = await c.storage.from('documents').upload(storage_path, blob, { contentType: blob.type || 'application/octet-stream' });
    fail(up.error);
  }
  const { error } = await c.from('document_versions').insert({
    document_id: docId, note: v.note, body_text: v.text ?? null, file_name: v.fileName ?? null, storage_path, size: v.size,
  });
  fail(error);
}

/** Works out what changed between two copies of the data and sends only that. Throws with the database's message when it refuses. */
export async function persist(c: Client, prev: Db, next: Db): Promise<void> {
  const old = new Map(prev.docs.map((d) => [d.id, d]));
  const kept = new Set(next.docs.map((d) => d.id));

  for (const d of prev.docs) {
    if (!kept.has(d.id)) {
      const { error } = await c.from('documents').delete().eq('id', d.id);
      fail(error);
    }
  }

  for (const d of [...next.docs].reverse()) {
    const o = old.get(d.id);
    if (!o) {
      const { error } = await c.from('documents').insert({
        id: d.id, title: d.title, category: d.category, tags: d.tags, confidential: d.confidential, review_by: d.reviewBy ?? null, linked_to: d.linkedTo ?? null,
      });
      fail(error);
      try {
        for (const v of d.versions) await addVersionRow(c, d.id, v);
      } catch (e) {
        await c.from('documents').delete().eq('id', d.id); // do not leave a document with no content
        throw e;
      }
      continue;
    }
    const newVersions = d.versions.filter((v) => v.number > o.versions.length);
    const change: Record<string, unknown> = {};
    if (d.title !== o.title) change.title = d.title;
    if (d.category !== o.category) change.category = d.category;
    if (d.tags.join('\u0000') !== o.tags.join('\u0000')) change.tags = d.tags;
    if (d.confidential !== o.confidential) change.confidential = d.confidential;
    if ((d.reviewBy ?? null) !== (o.reviewBy ?? null)) change.review_by = d.reviewBy ?? null;
    if ((d.linkedTo ?? null) !== (o.linkedTo ?? null)) change.linked_to = d.linkedTo ?? null;
    // A new version sends an approved document back to draft by itself, on the server.
    if (d.status !== o.status && newVersions.length === 0) change.status = d.status;
    if (Object.keys(change).length) {
      const { error } = await c.from('documents').update(change).eq('id', d.id);
      fail(error);
    }
    for (const v of newVersions) await addVersionRow(c, d.id, v);
  }
}

/** A short-lived link to a stored file. */
export async function signedUrl(c: Client, path: string): Promise<string> {
  const { data, error } = await c.storage.from('documents').createSignedUrl(path, 60);
  fail(error);
  if (!data) throw new Error('Could not create a download link.');
  return data.signedUrl;
}
