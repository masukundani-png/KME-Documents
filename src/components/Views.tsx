import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, FilePlus, Lock } from 'lucide-react';
import { addVersion, canSee, changeStatus, createDoc, deleteDoc, isDueForReview, latest, matches, maxFileBytes, nextStatuses, totals, updateMeta, visible, type Content } from '../documents';
import { actor, clearAll, downloadFile, loadSample, run } from '../store';
import { liveMode } from '../lib/supabase';
import { CATEGORIES, type Category, type Db, type Doc, type Status, type View } from '../types';
import { EmptyState, ErrorLine, Field, Modal, Pill, ghostBtn, inputCls, primaryBtn, when, type Tone } from './ui';

const tone: Record<Status, Tone> = { Draft: 'warn', 'In review': 'info', Approved: 'good', Archived: 'muted' };
const th = 'px-3 py-2 text-left font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400';
const td = 'px-3 py-3 text-sm text-slate-200 align-top';
const kb = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)} KB` : `${n} B`);

function Stat({ label, value, sub, tone: t }: { label: string; value: number; sub?: string; tone?: 'warn' | 'bad' }) {
  return (
    <div className="surface-panel rounded-xl p-4">
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${t === 'bad' ? 'text-rose-300' : t === 'warn' ? 'text-amber-300' : 'text-white'}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export function Overview({ db, onGo }: { db: Db; onGo: (v: View) => void }) {
  const me = actor();
  const t = totals(db, me);
  if (!db.docs.length)
    return (
      <EmptyState title="No documents yet" body="Add your first document, or load sample data to look around.">
        <button type="button" className={primaryBtn} onClick={() => onGo('library')}>Open the library</button>
        {!liveMode && <button type="button" className={ghostBtn} onClick={loadSample}>Load sample data</button>}
      </EmptyState>
    );
  const due = visible(db, me).filter((d) => isDueForReview(d));
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Documents" value={t.total} sub={`${t.archived} archived`} />
        <Stat label="Waiting for approval" value={t.inReview} tone={t.inReview ? 'warn' : undefined} sub={me.role === 'Owner' ? 'You can approve these' : 'The Owner approves'} />
        <Stat label="Overdue for review" value={t.dueForReview} tone={t.dueForReview ? 'bad' : undefined} />
        <Stat label="Approved" value={t.approved} sub={`${t.draft} still draft`} />
      </div>
      <section className="surface-panel rounded-xl p-4">
        <h2 className="mb-2 text-sm font-semibold text-white">Needs a review</h2>
        {due.length === 0 && <p className="text-sm text-slate-500">Nothing is overdue.</p>}
        {due.map((d) => <div key={d.id} className="flex justify-between border-t border-slate-800 py-2 text-sm first:border-t-0"><span className="text-slate-200">{d.title}</span><span className="text-rose-300">review was due {d.reviewBy}</span></div>)}
      </section>
      <p className="text-xs text-slate-500">{me.role === 'Owner' ? `${t.confidential} confidential document(s) are visible to you only. ` : 'Confidential documents are visible to the Owner only. '}{liveMode ? 'Files are kept in private server storage. ' : 'Files stay in your browser in this demo. '}Titles, status and review dates (never contents or confidential documents) are shared with other KME apps. {!liveMode && <button type="button" onClick={clearAll} className="underline hover:text-slate-300 cursor-pointer">Clear all data</button>}</p>
    </div>
  );
}

function readFile(f: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error('Could not read the file.'));
    r.readAsDataURL(f);
  });
}

/** Picks a file or takes typed text. Reports the chosen content through onChange. */
function ContentPicker({ onChange, setErr }: { onChange: (c: Omit<Content, 'note'> | null) => void; setErr: (e: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const pick = async (f?: File) => {
    if (!f) return;
    if (f.size > maxFileBytes()) {
      setErr(`That file is ${kb(f.size)}. ${liveMode ? 'The limit is' : 'The demo accepts up to'} ${maxFileBytes() / 1000} KB${liveMode ? '.' : ' because files are kept in your browser.'}`);
      if (ref.current) ref.current.value = '';
      onChange(null);
      setName('');
      return;
    }
    setErr(null);
    setName(f.name);
    onChange({ fileName: f.name, dataUrl: await readFile(f), size: f.size });
  };
  return (
    <div className="space-y-2">
      <Field label={`File (up to ${maxFileBytes() / 1000} KB)`}>{(id) => <input id={id} ref={ref} type="file" className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border file:border-slate-700 file:bg-transparent file:px-3 file:py-1.5 file:text-slate-200" onChange={(e) => void pick(e.target.files?.[0])} />}</Field>
      {name && <p className="text-xs text-slate-400">Selected: {name}</p>}
    </div>
  );
}

function NewDocModal({ onClose }: { onClose: () => void }) {
  const me = actor();
  const [f, setF] = useState({ title: '', category: 'Policy' as Category, tags: '', reviewBy: '', linkedTo: '', confidential: false, text: '', note: '' });
  const [file, setFile] = useState<Omit<Content, 'note'> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const content: Content = file ? { ...file, note: f.note } : { note: f.note, text: f.text, size: f.text.length };
    const m = run((d, by) => createDoc(d, { title: f.title, category: f.category, tags: f.tags.split(','), confidential: f.confidential, reviewBy: f.reviewBy || undefined, linkedTo: f.linkedTo }, content, by.name));
    if (m) setErr(m);
    else onClose();
  };
  return (
    <Modal title="New document" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Title">{(id) => <input id={id} className={inputCls} value={f.title} onChange={(e) => set('title', e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">{(id) => <select id={id} className={inputCls} value={f.category} onChange={(e) => set('category', e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}</Field>
          <Field label="Review by">{(id) => <input id={id} type="date" className={inputCls} value={f.reviewBy} onChange={(e) => set('reviewBy', e.target.value)} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tags" hint="Separate with commas.">{(id) => <input id={id} className={inputCls} value={f.tags} onChange={(e) => set('tags', e.target.value)} />}</Field>
          <Field label="Linked record" hint="For example PO-0009.">{(id) => <input id={id} className={inputCls} value={f.linkedTo} onChange={(e) => set('linkedTo', e.target.value)} />}</Field>
        </div>
        <ContentPicker onChange={setFile} setErr={setErr} />
        {!file && <Field label="Or write the text here">{(id) => <textarea id={id} rows={3} className={inputCls} value={f.text} onChange={(e) => set('text', e.target.value)} />}</Field>}
        {me.role === 'Owner' && <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={f.confidential} onChange={(e) => set('confidential', e.target.checked)} />Confidential: only the Owner can see it</label>}
        <ErrorLine error={err} />
        <div className="flex justify-end gap-2 pt-2"><button type="button" className={ghostBtn} onClick={onClose}>Cancel</button><button type="submit" className={primaryBtn}>Save document</button></div>
      </form>
    </Modal>
  );
}

function DocModal({ id, db, onClose }: { id: string; db: Db; onClose: () => void }) {
  const me = actor();
  const d = db.docs.find((x) => x.id === id);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<Omit<Content, 'note'> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!d || !canSee(d, me)) return null;
  const v = latest(d);
  const addNew = (e: FormEvent) => {
    e.preventDefault();
    const content: Content = file ? { ...file, note } : { note, text, size: text.length };
    const m = run((db2, by) => addVersion(db2, d.id, content, by));
    setErr(m);
    if (!m) { setText(''); setNote(''); setFile(null); }
  };
  const go = (s: Status) => setErr(run((db2, by) => changeStatus(db2, d.id, s, by)));
  return (
    <Modal title={d.title} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2"><Pill tone={tone[d.status]}>{d.status}</Pill><Pill tone="muted">{d.category}</Pill>{d.confidential && <Pill tone="bad">Confidential</Pill>}{isDueForReview(d) && <Pill tone="bad">Review overdue</Pill>}</div>
        <p className="text-slate-400">Owner {d.owner}{d.reviewBy ? ` · review by ${d.reviewBy}` : ''}{d.linkedTo ? ` · linked to ${d.linkedTo}` : ''}{d.tags.length ? ` · ${d.tags.join(', ')}` : ''}</p>
        <div className="rounded-lg border border-slate-700 p-3">
          <p className="mb-1 text-xs text-slate-400">Version {v.number} by {v.by}, {when(v.at)}: {v.note}</p>
          {v.text && <p className="whitespace-pre-wrap text-slate-200">{v.text}</p>}
          {v.storagePath && <button type="button" className={ghostBtn} onClick={() => void downloadFile(v.storagePath as string, v.fileName ?? 'file').then((m) => m && setErr(m))}><Download className="h-3.5 w-3.5" />Download {v.fileName} ({kb(v.size)})</button>}
          {v.dataUrl && <a href={v.dataUrl} download={v.fileName} className={`${ghostBtn} no-underline`}><Download className="h-3.5 w-3.5" />Download {v.fileName} ({kb(v.size)})</a>}
        </div>
        <div className="flex flex-wrap gap-2">
          {nextStatuses(d.status).map((s) => <button key={s} type="button" className={s === 'Approved' ? primaryBtn : ghostBtn} onClick={() => go(s)}>{d.status === 'Archived' ? 'Restore to draft' : d.status === 'In review' && s === 'Draft' ? 'Send back to draft' : s === 'In review' ? 'Send for review' : s === 'Approved' ? 'Approve' : 'Archive'}</button>)}
          {d.status === 'Draft' && d.versions.length === 1 && <button type="button" className={ghostBtn} onClick={() => { const m = run((db2, by) => deleteDoc(db2, d.id, by)); setErr(m); if (!m) onClose(); }}>Delete</button>}
        </div>
        <ErrorLine error={err} />
        {(d.status === 'Draft' || d.status === 'Approved') && (
          <form onSubmit={addNew} className="space-y-2 border-t border-slate-800 pt-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">Add a new version{d.status === 'Approved' ? ' (withdraws approval)' : ''}</p>
            <ContentPicker onChange={setFile} setErr={setErr} />
            {!file && <textarea aria-label="New version text" rows={2} className={inputCls} placeholder="Or write the new text" value={text} onChange={(e) => setText(e.target.value)} />}
            <input aria-label="What changed" className={inputCls} placeholder="What changed?" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex justify-end"><button type="submit" className={primaryBtn}>Save new version</button></div>
          </form>
        )}
        <div className="border-t border-slate-800 pt-3">
          <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">History</p>
          <div className="max-h-40 space-y-1 overflow-y-auto text-xs text-slate-400">
            {[...d.audit].reverse().map((a, i) => <p key={i}>{when(a.at)} · {a.by} · {a.action}</p>)}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function LibraryView({ db }: { db: Db }) {
  const me = actor();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'All' | Category>('All');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const rows = useMemo(() => visible(db, me).filter((d) => (cat === 'All' || d.category === cat) && matches(d, q)), [db, me, q, cat]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Search documents" className={`${inputCls} !w-64`} placeholder="Search title, tag, text or linked record" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Category" className={`${inputCls} !w-40`} value={cat} onChange={(e) => setCat(e.target.value as 'All' | Category)}><option>All</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        <span className="flex-1" />
        <button type="button" className={primaryBtn} onClick={() => setAdding(true)}><FilePlus className="h-3.5 w-3.5" />New document</button>
      </div>
      {rows.length === 0 ? <EmptyState title="No documents here" body={db.docs.length ? 'Nothing matches that search.' : 'Add contracts, policies and reports. Each change is kept as a new version.'} /> : (
        <div className="surface-panel overflow-x-auto rounded-xl">
          <table className="w-full min-w-[720px]">
            <thead><tr className="border-b border-slate-800"><th className={th}>Document</th><th className={th}>Version</th><th className={th}>Status</th><th className={th}>Review by</th><th className={th}>Updated</th></tr></thead>
            <tbody>
              {rows.map((d: Doc) => (
                <tr key={d.id} className="border-b border-slate-800/60 last:border-0 hover:bg-slate-900/50">
                  <td className={td}><button type="button" onClick={() => setOpenId(d.id)} className="inline-flex items-center gap-1.5 text-left font-medium text-white hover:text-sky-300 cursor-pointer">{d.confidential && <Lock className="h-3 w-3 text-rose-300" aria-label="Confidential" />}{d.title}</button><p className="text-xs text-slate-500">{d.category}{d.linkedTo ? ` · ${d.linkedTo}` : ''}</p></td>
                  <td className={td}>v{latest(d).number}</td>
                  <td className={td}><Pill tone={tone[d.status]}>{d.status}</Pill></td>
                  <td className={td}>{d.reviewBy ? <span className={isDueForReview(d) ? 'text-rose-300' : ''}>{d.reviewBy}</span> : <span className="text-slate-500">–</span>}</td>
                  <td className={td}>{when(d.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <NewDocModal onClose={() => setAdding(false)} />}
      {openId && <DocModal id={openId} db={db} onClose={() => setOpenId(null)} />}
    </div>
  );
}
