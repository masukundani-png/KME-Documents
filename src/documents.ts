import { isLive, makeId } from './ids';
import { CATEGORIES, MAX_FILE_BYTES, MAX_LIVE_FILE_BYTES, type Actor, type Category, type Db, type Doc, type Status, type Version } from './types';

/** Pure document rules. Every function returns a new Db or an error message; nothing here touches storage. */
export type Result = { ok: true; db: Db } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const iso = (d: Date) => d.toISOString();
const today = (now = new Date()) => now.toISOString().slice(0, 10);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const canSee = (d: Doc, a: Actor) => !d.confidential || a.role === 'Owner';
export const visible = (db: Db, a: Actor) => db.docs.filter((d) => canSee(d, a));
export const latest = (d: Doc): Version => d.versions[d.versions.length - 1];
export const isDueForReview = (d: Doc, now = new Date()) => d.status !== 'Archived' && !!d.reviewBy && d.reviewBy < today(now);

const find = (db: Db, id: string) => db.docs.find((d) => d.id === id);
const patch = (db: Db, id: string, fn: (d: Doc) => Doc): Db => ({ ...db, docs: db.docs.map((d) => (d.id === id ? fn(d) : d)) });
const log = (d: Doc, by: string, action: string, now: Date): Doc => ({ ...d, audit: [...d.audit, { at: iso(now), by, action }], updatedAt: iso(now) });

export interface Content {
  note: string;
  text?: string;
  fileName?: string;
  dataUrl?: string;
  size: number;
}
export const maxFileBytes = () => (isLive() ? MAX_LIVE_FILE_BYTES : MAX_FILE_BYTES);
function checkContent(c: Content): string | null {
  if (c.dataUrl) {
    if (!c.fileName) return 'The file has no name.';
    if (c.size > maxFileBytes()) return isLive() ? `That file is ${Math.round(c.size / 1000)} KB. The limit is ${maxFileBytes() / 1000} KB.` : `That file is ${Math.round(c.size / 1000)} KB. The demo accepts up to ${MAX_FILE_BYTES / 1000} KB because files are kept in your browser.`;
    return null;
  }
  if (!c.text?.trim()) return 'Choose a file or write some text.';
  return null;
}

export interface DocInput {
  title: string;
  category: Category;
  tags: string[];
  confidential: boolean;
  reviewBy?: string;
  linkedTo?: string;
}
function checkMeta(i: DocInput): string | null {
  if (!i.title.trim()) return 'Give the document a title.';
  if (!CATEGORIES.includes(i.category)) return 'Choose a category.';
  if (i.reviewBy && !DATE.test(i.reviewBy)) return 'The review date does not look right.';
  return null;
}
const cleanTags = (t: string[]) => [...new Set(t.map((x) => x.trim().toLowerCase()).filter(Boolean))];

export function createDoc(db: Db, i: DocInput, c: Content, by: string, now = new Date()): Result {
  const err = checkMeta(i) ?? checkContent(c);
  if (err) return fail(err);
  const seq = db.seq + 1;
  const v: Version = { number: 1, by, at: iso(now), note: c.note.trim() || 'First version', text: c.text?.trim(), fileName: c.fileName, dataUrl: c.dataUrl, size: c.size };
  const d: Doc = {
    id: makeId('DOC', seq), title: i.title.trim(), category: i.category, owner: by, tags: cleanTags(i.tags), status: 'Draft', confidential: i.confidential,
    reviewBy: i.reviewBy || undefined, linkedTo: i.linkedTo?.trim() || undefined, versions: [v], audit: [{ at: iso(now), by, action: 'Created' }], createdAt: iso(now), updatedAt: iso(now),
  };
  return { ok: true, db: { ...db, seq, docs: [d, ...db.docs] } };
}

export function updateMeta(db: Db, id: string, i: DocInput, by: Actor, now = new Date()): Result {
  const d = find(db, id);
  if (!d || !canSee(d, by)) return fail('Document not found.');
  if (d.status === 'Archived') return fail('Restore an archived document before editing it.');
  const err = checkMeta(i);
  if (err) return fail(err);
  if (i.confidential !== d.confidential && by.role !== 'Owner') return fail('Only the Owner can change whether a document is confidential.');
  return { ok: true, db: patch(db, id, (x) => log({ ...x, title: i.title.trim(), category: i.category, tags: cleanTags(i.tags), confidential: i.confidential, reviewBy: i.reviewBy || undefined, linkedTo: i.linkedTo?.trim() || undefined }, by.name, 'Edited details', now)) };
}

/** A new version of an approved document sends it back to draft, so the changes get approved too. */
export function addVersion(db: Db, id: string, c: Content, by: Actor, now = new Date()): Result {
  const d = find(db, id);
  if (!d || !canSee(d, by)) return fail('Document not found.');
  if (d.status === 'Archived') return fail('Restore an archived document before adding a version.');
  if (d.status === 'In review') return fail('This document is in review. Send it back to draft first.');
  const err = checkContent(c);
  if (err) return fail(err);
  const v: Version = { number: latest(d).number + 1, by: by.name, at: iso(now), note: c.note.trim() || 'Updated', text: c.text?.trim(), fileName: c.fileName, dataUrl: c.dataUrl, size: c.size };
  return { ok: true, db: patch(db, id, (x) => log({ ...x, versions: [...x.versions, v], status: 'Draft' }, by.name, `Added version ${v.number}${x.status === 'Approved' ? ' (approval withdrawn)' : ''}`, now)) };
}

const NEXT: Record<Status, Status[]> = { Draft: ['In review', 'Archived'], 'In review': ['Approved', 'Draft'], Approved: ['Archived'], Archived: ['Draft'] };
export const nextStatuses = (s: Status): Status[] => NEXT[s];

/** Approval is the Owner's call, and never the person who wrote the latest version. */
export function changeStatus(db: Db, id: string, to: Status, by: Actor, now = new Date()): Result {
  const d = find(db, id);
  if (!d || !canSee(d, by)) return fail('Document not found.');
  if (!NEXT[d.status].includes(to)) return fail(`A ${d.status.toLowerCase()} document cannot move to ${to.toLowerCase()}.`);
  if (to === 'Approved') {
    if (by.role !== 'Owner') return fail('Only the Owner can approve a document.');
    if (latest(d).by === by.name) return fail('You wrote the latest version, so someone else must approve it.');
  }
  return { ok: true, db: patch(db, id, (x) => log({ ...x, status: to }, by.name, to === 'Draft' && d.status === 'Archived' ? 'Restored' : `Moved to ${to.toLowerCase()}`, now)) };
}

export function deleteDoc(db: Db, id: string, by: Actor): Result {
  const d = find(db, id);
  if (!d || !canSee(d, by)) return fail('Document not found.');
  if (d.status !== 'Draft') return fail('Only a draft can be deleted. Archive anything else.');
  if (d.versions.length > 1) return fail('A document with several versions is kept for the record. Archive it instead.');
  return { ok: true, db: { ...db, docs: db.docs.filter((x) => x.id !== id) } };
}

export function matches(d: Doc, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [d.title, d.category, d.owner, d.linkedTo ?? '', ...d.tags, latest(d).text ?? ''].some((x) => x.toLowerCase().includes(s));
}

export function totals(db: Db, a: Actor, now = new Date()) {
  const docs = visible(db, a);
  const count = (s: Status) => docs.filter((d) => d.status === s).length;
  return { total: docs.length, draft: count('Draft'), inReview: count('In review'), approved: count('Approved'), archived: count('Archived'), dueForReview: docs.filter((d) => isDueForReview(d, now)).length, confidential: docs.filter((d) => d.confidential).length };
}
