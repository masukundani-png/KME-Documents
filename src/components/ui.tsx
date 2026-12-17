import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const inputCls =
  'w-full px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-[#070B13] border border-slate-800 rounded-lg focus:outline-none focus:border-sky-400';
export const primaryBtn =
  'inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 rounded-lg hover:bg-sky-300 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const ghostBtn =
  'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';

export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 mb-1.5">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input,select,button')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 px-4 py-[8vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className="surface-card w-full max-w-md rounded-2xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted';
const TONES: Record<Tone, string> = {
  good: 'border-emerald-500/40 text-emerald-300',
  warn: 'border-amber-500/50 text-amber-300',
  bad: 'border-rose-500/50 text-rose-300',
  info: 'border-sky-500/50 text-sky-300',
  muted: 'border-slate-600 text-slate-400',
};
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[11px] ${TONES[tone]}`}>{children}</span>;
}

export const money = (n: number) => `R${Math.round(n).toLocaleString('en-ZA')}`;
export const when = (iso: string) => new Date(iso).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' });

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mt-3 text-sm text-rose-300">
      {error}
    </p>
  ) : null;
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="surface-panel rounded-xl p-10 text-center">
      <p className="text-base font-semibold text-white">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">{body}</p>
      {children && <div className="mt-4 flex justify-center gap-2">{children}</div>}
    </div>
  );
}
