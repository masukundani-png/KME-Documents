import { useState, type FormEvent } from 'react'
import { ArrowRight, Hexagon } from 'lucide-react'
import { DEMO_ACCOUNTS, SUITE_APPS } from '../lib/kmeSuite'
import { liveMode } from '../lib/supabase'
import { signInAsDemo, signInWith } from '../session'

/** What each app says on its sign-in screen. Keep in step with the other KME repos. */
const COPY: Record<string, { eyebrow: string; headline: string; blurb: string }> = {
  CRM: { eyebrow: 'Customers · Deals · Pipeline', headline: 'Every deal and customer in one place.', blurb: 'Track accounts and deals through the pipeline, and see what is likely to close.' },
  Inventory: { eyebrow: 'Stock · Orders · Loans', headline: 'Know what you have, and where it is.', blurb: 'Stock levels, reorder points, purchase orders and equipment on loan, with every movement recorded.' },
  Procurement: { eyebrow: 'Suppliers · Approvals · Orders', headline: 'Buy with approval, and see what you owe.', blurb: 'Requisitions, purchase orders and goods received, with approval limits that cannot be skipped.' },
  Support: { eyebrow: 'Tickets · Complaints · Requests', headline: 'Answer customers inside the deadline.', blurb: 'Every ticket has an owner and a deadline, so nothing sits unanswered.' },
  Payroll: { eyebrow: 'Pay runs · Tax · Approval', headline: 'Run payroll with a second pair of eyes.', blurb: 'Monthly pay runs with tax and UIF worked out, approved by the Owner before anyone is paid.' },
  Documents: { eyebrow: 'Versions · Approval · Review dates', headline: 'One current version of every document.', blurb: 'Keep every version, approve before it is final, and be reminded when a review is due.' },
  BI: { eyebrow: 'Cash · Sales · Delivery · People', headline: 'The whole business on one screen.', blurb: 'Live figures from every KME app, with alerts when a measure crosses a limit.' },
}

function Reticles() {
  const c = 'absolute h-3 w-3 border-sky-500'
  return (
    <>
      <span aria-hidden className={`${c} -left-px -top-px border-l border-t`} />
      <span aria-hidden className={`${c} -right-px -top-px border-r border-t`} />
      <span aria-hidden className={`${c} -bottom-px -left-px border-b border-l`} />
      <span aria-hidden className={`${c} -bottom-px -right-px border-b border-r`} />
    </>
  )
}

/** Shared KME sign-in screen. One sign-in works in every KME app. Styled like the KME Projects landing page. */
export function SuiteSignIn({ appName, onSignedIn }: { appName: string; onSignedIn?: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const copy = COPY[appName] ?? { eyebrow: 'KME business suite', headline: `Sign in to KME ${appName}.`, blurb: 'One sign-in covers every KME app.' }

  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const msg = await signInWith(email, password)
    setBusy(false)
    if (msg) setError(msg)
    else onSignedIn?.()
  }

  const field =
    'w-full h-11 rounded-md bg-[#0A0E17] border border-slate-800 px-3 text-sm text-slate-100 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400'
  const label = 'block font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400 mb-1.5'

  return (
    <div className="bg-architectural-grid flex min-h-screen flex-col bg-[#05070C] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#080B12]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap">KME {appName}</span>
          <a href="#signin" className="shrink-0 whitespace-nowrap rounded-md bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400">
            Sign in
          </a>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-14 lg:grid-cols-12 lg:py-20">
        <section className="lg:col-span-7">
          <p className="mb-5 flex items-center gap-2 font-mono text-xs tracking-wide text-sky-400">
            <Hexagon className="h-4 w-4" aria-hidden />
            {copy.eyebrow}
          </p>
          <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl">{copy.headline}</h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-400">{copy.blurb}</p>

          <form id="signin" onSubmit={submit} noValidate className="mt-8 max-w-sm">
            <label htmlFor="suite-email" className={label}>Email</label>
            <input id="suite-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} mb-4`} />
            <label htmlFor="suite-password" className={label}>Password</label>
            <input id="suite-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} mb-4`} />
            {error && <p role="alert" className="mb-3 text-sm text-rose-300">{error}</p>}
            <button type="submit" disabled={busy} className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-md bg-sky-500 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400">
              Sign in <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
            {!liveMode && (
              <button type="button" onClick={() => { signInAsDemo(); onSignedIn?.() }} className="mt-4 cursor-pointer text-sm text-sky-400 underline underline-offset-4 hover:text-sky-300">
                Try the demo (no sign-in required)
              </button>
            )}
          </form>

          {!liveMode && <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-500">Demo accounts</p>}
          {!liveMode && <div className="mt-2 space-y-1 text-xs text-slate-400">
            {DEMO_ACCOUNTS.map((a) => (
              <p key={a.email}>
                <button type="button" onClick={() => { setEmail(a.email); setPassword(a.password); setError(null) }} className="cursor-pointer text-sky-300 hover:underline">{a.email}</button>
                {' '}/ {a.password} · {a.role}
              </p>
            ))}
          </div>}
        </section>

        <aside className="relative rounded-lg border border-slate-800 bg-[#0A0E17]/95 p-6 backdrop-blur-md lg:col-span-5">
          <Reticles />
          <p className="font-mono text-xs text-slate-400">KME business suite</p>
          <p className="mt-1 font-display text-sm font-semibold text-white">One sign-in, every app</p>
          <div className="mt-4 border-t border-slate-800">
            {SUITE_APPS.map((a) => (
              <a key={a.key} href={a.href} className="flex items-baseline justify-between gap-3 border-b border-slate-800 py-2.5 text-sm text-slate-200 hover:text-white">
                <span>{a.name}</span>
                <span className="truncate font-mono text-[11px] text-slate-500">{a.short}</span>
              </a>
            ))}
          </div>
          <p className="mt-4 font-mono text-[11px] text-sky-400">{liveMode ? 'Signed-in accounts · data kept on the server' : 'Shared sign-in · fictional demo data kept in this browser'}</p>
        </aside>
      </main>
    </div>
  )
}
