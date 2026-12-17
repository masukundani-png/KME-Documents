import { describe, expect, it } from 'vitest';
import { addVersion, changeStatus, createDoc, deleteDoc, type Result } from '../src/documents';
import { fromRows, persist, type Client, type Query } from '../src/remote';
import { emptyDb } from '../src/seed';
import type { Actor, Db } from '../src/types';

type Call = { table: string; op: string; arg?: unknown; eq?: string };
function fake(calls: Call[], failTable?: string): Client {
  return {
    from(table: string) {
      let call: Call = { table, op: 'select' };
      const q = {} as Record<string, unknown>;
      const self = q as unknown as Query;
      q.insert = (arg: unknown) => ((call = { table, op: 'insert', arg }), self);
      q.update = (arg: unknown) => ((call = { table, op: 'update', arg }), self);
      q.delete = () => ((call = { table, op: 'delete' }), self);
      q.eq = (_c: string, v: string) => ((call.eq = v), self);
      q.then = (res: (v: unknown) => unknown) => {
        calls.push(call);
        return Promise.resolve(res({ data: null, error: failTable === table && call.op !== 'delete' ? { message: 'refused by database' } : null }));
      };
      return self;
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          calls.push({ table: 'storage', op: 'upload', arg: path });
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: 'https://x/y' }, error: null }),
      }),
    },
  };
}
const ok = (r: Result): Db => {
  if (!r.ok) throw new Error(r.error);
  return r.db;
};
const owner: Actor = { name: 'Naledi Owner', role: 'Owner' };
const meta = { title: 'Policy', category: 'Policy' as const, tags: ['hr'], confidential: false };

describe('documents remote persist', () => {
  it('creates a text document: row, then first version', async () => {
    const next = ok(createDoc(emptyDb(), meta, { note: '', text: 'hello', size: 5 }, 'Naledi Owner'));
    const calls: Call[] = [];
    await persist(fake(calls), emptyDb(), next);
    expect(calls.map((c) => `${c.table}:${c.op}`)).toEqual(['documents:insert', 'document_versions:insert']);
    const row = calls[0].arg as Record<string, unknown>;
    expect(row).not.toHaveProperty('status');
    expect(row).not.toHaveProperty('owner_id');
  });

  it('uploads a file under the document folder before recording the version', async () => {
    const next = ok(createDoc(emptyDb(), meta, { note: '', fileName: 'a b.txt', dataUrl: 'data:text/plain;base64,aGk=', size: 2 }, 'Naledi Owner'));
    const calls: Call[] = [];
    await persist(fake(calls), emptyDb(), next);
    const id = next.docs[0].id;
    expect(calls.map((c) => `${c.table}:${c.op}`)).toEqual(['documents:insert', 'storage:upload', 'document_versions:insert']);
    expect(String(calls[1].arg).startsWith(`${id}/`)).toBe(true);
    expect((calls[2].arg as { storage_path: string }).storage_path).toBe(calls[1].arg);
  });

  it('does not send a status change together with a new version', async () => {
    const a = ok(createDoc(emptyDb(), meta, { note: '', text: 'v1', size: 2 }, 'Sipho Manager'));
    const id = a.docs[0].id;
    const b = ok(changeStatus(a, id, 'In review', owner));
    const c = ok(changeStatus(b, id, 'Approved', owner));
    const d = ok(addVersion(c, id, { note: 'x', text: 'v2', size: 2 }, owner));
    const calls: Call[] = [];
    await persist(fake(calls), c, d);
    expect(calls.map((x) => `${x.table}:${x.op}`)).toEqual(['document_versions:insert']);
  });

  it('sends a status change and a delete', async () => {
    const a = ok(createDoc(emptyDb(), meta, { note: '', text: 'v1', size: 2 }, 'Sipho Manager'));
    const id = a.docs[0].id;
    const b = ok(changeStatus(a, id, 'In review', owner));
    const calls: Call[] = [];
    await persist(fake(calls), a, b);
    expect(calls[0]).toMatchObject({ table: 'documents', op: 'update', arg: { status: 'In review' }, eq: id });
    const gone = ok(deleteDoc(a, id, owner));
    const calls2: Call[] = [];
    await persist(fake(calls2), a, gone);
    expect(calls2[0]).toMatchObject({ table: 'documents', op: 'delete', eq: id });
  });

  it('removes the document again when its content is refused', async () => {
    const next = ok(createDoc(emptyDb(), meta, { note: '', text: 'hello', size: 5 }, 'Naledi Owner'));
    const calls: Call[] = [];
    await expect(persist(fake(calls, 'document_versions'), emptyDb(), next)).rejects.toThrow('refused by database');
    expect(calls.at(-1)).toMatchObject({ table: 'documents', op: 'delete' });
  });
});

describe('fromRows', () => {
  it('maps rows to the app model', () => {
    const db = fromRows(
      [{ id: 'd', title: 'T', category: 'Policy', owner_id: 'u', tags: [], status: 'Draft', confidential: true, review_by: null, linked_to: null, created_at: 'a', updated_at: 'b' }],
      [{ document_id: 'd', number: 1, created_by: 'u', created_at: 'a', note: 'n', body_text: 'hi', file_name: null, storage_path: null, size: 2 }],
      [{ document_id: 'd', by_id: 'u', at: 'a', action: 'Created' }],
      [{ id: 'u', name: 'Naledi Owner' }],
    );
    expect(db.docs[0].owner).toBe('Naledi Owner');
    expect(db.docs[0].versions[0].by).toBe('Naledi Owner');
    expect(db.docs[0].audit[0].action).toBe('Created');
  });
});
