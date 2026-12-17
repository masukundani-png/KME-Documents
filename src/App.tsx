import { useEffect, useState } from 'react';
import { FolderOpen, LayoutDashboard, LogOut } from 'lucide-react';
import { SUITE_APPS, type SuiteUser } from './lib/kmeSuite';
import { signOut, useSession } from './session';
import { SuiteSignIn } from './components/SuiteSignIn';
import { LibraryView, Overview } from './components/Views';
import { shareWithSuite, startLive, useDb, useSyncError } from './store';
import type { View } from './types';

const NAV: { id: View; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'library', label: 'Library', icon: FolderOpen },
];

function Workspace({ user }: { user: SuiteUser }) {
  const db = useDb();
  const [view, setView] = useState<View>('overview');
  // Make sure KME BI has this workspace's documents as soon as someone is signed in.
  useEffect(() => {
    shareWithSuite();
    return startLive();
  }, []);
  const syncError = useSyncError();
  const title = NAV.find((n) => n.id === view)?.label ?? '';
  return (
    <div className="bg-spatial-canvas min-h-screen text-slate-100 lg:flex">
      <aside className="surface-panel shrink-0 border-r border-slate-800 p-4 lg:sticky lg:top-0 lg:h-screen lg:w-60">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-violet-500 font-bold text-slate-950">K</div>
          <div><p className="font-display text-base font-bold tracking-[0.25em] text-white">KME</p><p className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-600">Documents</p></div>
        </div>
        <nav aria-label="Documents sections" className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map((n) => (
            <button key={n.id} type="button" onClick={() => setView(n.id)} aria-current={view === n.id ? 'page' : undefined}
              className={`flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm cursor-pointer ${view === n.id ? 'bg-sky-400/15 text-sky-300' : 'text-slate-300 hover:bg-slate-800'}`}>
              <n.icon className="h-4 w-4" />{n.label}
            </button>
          ))}
        </nav>
        <div className="mt-5 hidden lg:block">
          <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.18em] text-slate-500">KME apps</p>
          {SUITE_APPS.filter((a) => a.key !== 'documents').map((a) => (
            <a key={a.key} href={a.href} className="block rounded-md px-3 py-1.5 text-sm text-slate-400 hover:bg-slate-800 hover:text-white">{a.name}</a>
          ))}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 sm:px-8">
          <h1 className="font-display text-xl font-semibold text-white">{title}</h1>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-400 sm:inline">{user.name}</span>
            <button type="button" onClick={signOut} title="Sign out of all KME apps" aria-label="Sign out" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        {syncError && <p role="alert" className="border-b border-rose-500/30 bg-rose-500/10 px-5 py-2 text-sm text-rose-200 sm:px-8">Not saved: {syncError}</p>}
        <main className="mx-auto w-full max-w-[1240px] px-5 py-6 sm:px-8">
          {view === 'overview' && <Overview db={db} onGo={setView} />}
          {view === 'library' && <LibraryView db={db} />}
        </main>
      </div>
    </div>
  );
}

/** KME Inventory sits behind the shared KME sign-in. */
export default function App() {
  const { user, ready } = useSession();
  if (!ready) return <div className="min-h-screen bg-[#05070C]" aria-busy="true" />;
  if (!user) return <SuiteSignIn appName="Documents" />;
  return <Workspace user={user} />;
}
