import { createDoc, changeStatus, type Result } from './documents';
import type { Db } from './types';

export const emptyDb = (): Db => ({ docs: [], seq: 0 });
const inDays = (n: number, now: Date) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Fictional documents so the app can be explored straight away. */
export function sampleDb(now = new Date()): Db {
  let db = emptyDb();
  const step = (r: Result) => {
    if (r.ok) db = r.db;
  };
  const text = (t: string) => ({ note: 'First version', text: t, size: t.length });
  step(createDoc(db, { title: 'Leave policy', category: 'Policy', tags: ['hr', 'leave'], confidential: false, reviewBy: inDays(90, now) }, text('Full-time staff get 15 days of annual leave a year. Requests go to the line manager at least two weeks ahead.'), 'Pieter van Wyk', now));
  step(createDoc(db, { title: 'Dell supply agreement', category: 'Contract', tags: ['supplier'], confidential: false, reviewBy: inDays(-10, now), linkedTo: 'PO-0009' }, text('Dell South Africa supplies laptops on 30-day terms. Renewal is due each January.'), 'Pieter van Wyk', now));
  step(createDoc(db, { title: 'Executive pay review', category: 'HR', tags: ['pay'], confidential: true }, text('Draft proposal for next year\'s executive pay. Owner only.'), 'Pieter van Wyk', now));
  step(createDoc(db, { title: 'Data protection procedure', category: 'Policy', tags: ['popia'], confidential: false, reviewBy: inDays(200, now) }, text('How we collect, store and delete personal information.'), 'Pieter van Wyk', now));
  const owner = { name: 'Naledi Owner', role: 'Owner' as const };
  step(changeStatus(db, 'DOC-4', 'In review', owner, now));
  return db;
}
