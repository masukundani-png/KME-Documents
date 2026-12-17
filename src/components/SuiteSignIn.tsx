import { useState, type FormEvent } from 'react'
import { DEMO_ACCOUNTS, SUITE_APPS, signIn, signInDemo, type SuiteUser } from '../lib/kmeSuite'

/** Shared KME sign-in screen. One sign-in works in every KME app. */
export function SuiteSignIn({ appName, onSignedIn }: { appName: string; onSignedIn: (u: SuiteUser) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const u = signIn(email, password)
    if (u) onSignedIn(u)
    else setError('That email and password do not match a demo account.')
  }

  const field =
    'w-full h-[46px] rounded-xl bg-[#0a0b0d] border border-slate-800 px-4 text-slate-100 placeholder:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400'
  const label = 'block font-mono text-[11px] uppercase tracking-[0.2em] text-slate-400 mb-2'

  return (
    <div
      className="min-h-screen text-slate-100 flex items-start justify-center px-4 py-[8vh]"
      style={{
        background:
          'radial-gradient(60% 50% at 0% 0%, rgba(13,77,89,0.45), transparent 70%), radial-gradient(50% 45% at 100% 0%, rgba(48,32,110,0.4), transparent 70%), #03060d',
      }}
    >
      <div className="w-full max-w-[480px] rounded-3xl border border-slate-800 bg-[#0f1013] p-10 shadow-2xl shadow-black/60">
        <div className="flex items-center gap-4 mb-7">
          <div className="w-[50px] h-[50px] rounded-2xl bg-gradient-to-br from-sky-400 to-violet-500 flex items-center justify-center text-slate-950 font-bold text-lg">
            K
          </div>
          <div>
            <p className="text-xl font-bold tracking-[0.3em] text-white">KME</p>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-600">
              {appName} · sign in to your workspace
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-400 mb-6">
          One sign-in covers every KME app: {SUITE_APPS.map((a) => a.name).join(', ')}. Demo accounts use fictional
          data kept in this browser.
        </p>

        <form onSubmit={submit} noValidate>
          <label htmlFor="suite-email" className={label}>
            Email
          </label>
          <input
            id="suite-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={`${field} mb-6`}
          />
          <label htmlFor="suite-password" className={label}>
            Password
          </label>
          <input
            id="suite-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${field} mb-5`}
          />
          {error && (
            <p role="alert" className="mb-4 text-sm text-rose-300">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="w-full h-[50px] rounded-xl bg-gradient-to-r from-teal-600 to-violet-700 text-white font-semibold hover:brightness-110 transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
          >
            Sign in
          </button>
        </form>

        <button
          type="button"
          onClick={() => onSignedIn(signInDemo())}
          className="mt-4 w-full h-[50px] rounded-xl bg-sky-400 text-slate-950 font-semibold hover:bg-sky-300 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        >
          Enter demo mode
        </button>

        <div className="mt-6 rounded-xl border border-slate-800 bg-[#0a0b0d] px-4 py-3 text-xs text-slate-400">
          <p className="font-mono uppercase tracking-[0.18em] text-slate-500 mb-2">Demo accounts</p>
          {DEMO_ACCOUNTS.map((a) => (
            <p key={a.email}>
              <button
                type="button"
                onClick={() => {
                  setEmail(a.email)
                  setPassword(a.password)
                  setError(null)
                }}
                className="text-sky-300 hover:underline cursor-pointer"
              >
                {a.email}
              </button>{' '}
              / {a.password} · {a.role}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}
