import { describe, expect, it } from 'vitest';
import { addVersion, canSee, changeStatus, createDoc, deleteDoc, isDueForReview, latest, matches, totals, updateMeta, visible, type Content, type DocInput, type Result } from '../src/documents';
import { emptyDb } from '../src/seed';
import { MAX_FILE_BYTES, type Actor, type Db } from '../src/types';

const ok = (r: Result): Db => {
  if (!r.ok) throw new Error(r.error);
  return r.db;
};
const owner: Actor = { name: 'Naledi Owner', role: 'Owner' };
const manager: Actor = { name: 'Sipho Manager', role: 'Manager' };
const t0 = new Date('2026-03-10T09:00:00Z');
const meta = (o: Partial<DocInput> = {}): DocInput => ({ title: 'Policy', category: 'Policy', tags: [], confidential: false, ...o });
const text = (t = 'Hello'): Content => ({ note: '', text: t, size: t.length });
const one = (o: Partial<DocInput> = {}) => ok(createDoc(emptyDb(), meta(o), text(), 'Sipho Manager', t0));

describe('creating', () => {
  it('needs a title, a valid date and content', () => {
    expect(createDoc(emptyDb(), meta({ title: ' ' }), text(), 'A')).toMatchObject({ ok: false });
    expect(createDoc(emptyDb(), meta({ reviewBy: '10/03/2026' }), text(), 'A')).toMatchObject({ ok: false });
    expect(createDoc(emptyDb(), meta(), { note: '', size: 0 }, 'A')).toMatchObject({ ok: false });
  });
  it('refuses oversized files with a clear message', () => {
    const r = createDoc(emptyDb(), meta(), { note: '', fileName: 'a.pdf', dataUrl: 'data:x', size: MAX_FILE_BYTES + 1 }, 'A');
    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toContain('KB');
  });
  it('starts as a draft at version 1 with an audit entry, and tidies tags', () => {
    const d = one({ tags: [' HR ', 'hr', ''] }).docs[0];
    expect(d).toMatchObject({ status: 'Draft', owner: 'Sipho Manager', tags: ['hr'] });
    expect(d.versions).toHaveLength(1);
    expect(d.audit[0].action).toBe('Created');
  });
});

describe('versions', () => {
  it('numbers versions and keeps the old ones', () => {
    const db = ok(addVersion(one(), 'DOC-1', text('v2'), manager, t0));
    expect(db.docs[0].versions.map((v) => v.number)).toEqual([1, 2]);
    expect(latest(db.docs[0]).text).toBe('v2');
  });
  it('a new version withdraws approval', () => {
    let db = ok(changeStatus(one(), 'DOC-1', 'In review', manager));
    db = ok(changeStatus(db, 'DOC-1', 'Approved', owner));
    db = ok(addVersion(db, 'DOC-1', text('v2'), manager));
    expect(db.docs[0].status).toBe('Draft');
    expect(db.docs[0].audit.at(-1)?.action).toContain('approval withdrawn');
  });
  it('cannot add while in review or archived', () => {
    const inReview = ok(changeStatus(one(), 'DOC-1', 'In review', manager));
    expect(addVersion(inReview, 'DOC-1', text(), manager)).toMatchObject({ ok: false });
    const archived = ok(changeStatus(one(), 'DOC-1', 'Archived', manager));
    expect(addVersion(archived, 'DOC-1', text(), manager)).toMatchObject({ ok: false });
  });
});

describe('approval', () => {
  const review = () => ok(changeStatus(one(), 'DOC-1', 'In review', manager));
  it('only the Owner approves, and not the author', () => {
    expect(changeStatus(review(), 'DOC-1', 'Approved', manager)).toMatchObject({ ok: false });
    expect(changeStatus(review(), 'DOC-1', 'Approved', { name: 'Sipho Manager', role: 'Owner' })).toMatchObject({ ok: false });
    expect(ok(changeStatus(review(), 'DOC-1', 'Approved', owner)).docs[0].status).toBe('Approved');
  });
  it('cannot skip review', () => {
    expect(changeStatus(one(), 'DOC-1', 'Approved', owner)).toMatchObject({ ok: false });
  });
  it('archived can be restored to draft', () => {
    let db = ok(changeStatus(one(), 'DOC-1', 'Archived', manager));
    db = ok(changeStatus(db, 'DOC-1', 'Draft', manager));
    expect(db.docs[0].status).toBe('Draft');
    expect(db.docs[0].audit.at(-1)?.action).toBe('Restored');
  });
});

describe('confidential documents', () => {
  const db = ok(createDoc(one(), meta({ title: 'Secret', confidential: true }), text(), 'Naledi Owner', t0));
  it('are hidden from managers', () => {
    expect(visible(db, manager)).toHaveLength(1);
    expect(visible(db, owner)).toHaveLength(2);
    expect(canSee(db.docs[0], manager)).toBe(false);
  });
  it('cannot be changed by a manager who cannot see them', () => {
    expect(changeStatus(db, 'DOC-3', 'In review', manager)).toMatchObject({ ok: false });
    expect(addVersion(db, 'DOC-3', text(), manager)).toMatchObject({ ok: false });
    expect(deleteDoc(db, 'DOC-3', manager)).toMatchObject({ ok: false });
  });
  it('only the Owner can flip the flag', () => {
    expect(updateMeta(one(), 'DOC-1', meta({ confidential: true }), manager)).toMatchObject({ ok: false });
    expect(ok(updateMeta(one(), 'DOC-1', meta({ confidential: true }), owner)).docs[0].confidential).toBe(true);
  });
  it('are left out of the totals for managers', () => {
    expect(totals(db, manager).total).toBe(1);
    expect(totals(db, owner).confidential).toBe(1);
  });
});

describe('delete, search, review', () => {
  it('only a single-version draft can be deleted', () => {
    expect(ok(deleteDoc(one(), 'DOC-1', manager)).docs).toHaveLength(0);
    expect(deleteDoc(ok(addVersion(one(), 'DOC-1', text(), manager)), 'DOC-1', manager)).toMatchObject({ ok: false });
    expect(deleteDoc(ok(changeStatus(one(), 'DOC-1', 'In review', manager)), 'DOC-1', manager)).toMatchObject({ ok: false });
  });
  it('searches title, tags, link and text', () => {
    const d = one({ tags: ['popia'], linkedTo: 'PO-0009', title: 'Procedure' }).docs[0];
    for (const q of ['proced', 'POPIA', 'po-0009', 'hello', '']) expect(matches(d, q)).toBe(true);
    expect(matches(d, 'zebra')).toBe(false);
  });
  it('flags documents past their review date, not archived ones', () => {
    const d = one({ reviewBy: '2026-03-01' }).docs[0];
    expect(isDueForReview(d, t0)).toBe(true);
    expect(isDueForReview({ ...d, reviewBy: '2026-04-01' }, t0)).toBe(false);
    expect(isDueForReview({ ...d, status: 'Archived' }, t0)).toBe(false);
  });
});
