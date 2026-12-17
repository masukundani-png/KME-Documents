import { useEffect, useState } from 'react';
import { getUser as demoUser, onSessionChange as demoOnChange, signIn as demoSignIn, signInDemo, signOut as demoSignOut, type SuiteUser } from './lib/kmeSuite';
import { liveMode, supabase } from './lib/supabase';

/**
 * Sign-in for this app. With Supabase keys set it uses real accounts (Supabase Auth) and reads the person's name and role
 * from the `profiles` table. Without keys it falls back to the shared demo sign-in kept in browser storage.
 */
let current: SuiteUser | null = liveMode ? null : demoUser();
let ready = !liveMode;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function loadProfile(userId: string, email: string): Promise<SuiteUser | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('name,role').eq('id', userId).maybeSingle();
  if (error || !data) return null; // no profile row means no access
  return { email, name: data.name as string, role: data.role as string };
}

if (supabase) {
  const apply = async (session: { user: { id: string; email?: string } } | null) => {
    current = session ? await loadProfile(session.user.id, session.user.email ?? '') : null;
    ready = true;
    emit();
  };
  void supabase.auth.getSession().then(({ data }) => apply(data.session));
  // Never await Supabase calls inside this callback (it can deadlock the client); defer instead.
  supabase.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => void apply(session), 0);
  });
} else {
  demoOnChange(() => {
    current = demoUser();
    emit();
  });
}

export const getUser = (): SuiteUser | null => current;

/** Returns null on success, or a message to show. */
export async function signInWith(email: string, password: string): Promise<string | null> {
  if (!supabase) {
    return demoSignIn(email, password) ? null : 'That email and password do not match a demo account.';
  }
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) return 'Wrong email or password, or your account has no access yet.';
  // onAuthStateChange loads the profile; wait for it so a missing profile is reported here.
  for (let i = 0; i < 40 && !current; i++) await new Promise((r) => setTimeout(r, 100));
  if (!current) {
    await supabase.auth.signOut();
    return 'Wrong email or password, or your account has no access yet.';
  }
  return null;
}

export const signInAsDemo = (): void => {
  signInDemo();
};

export async function signOut(): Promise<void> {
  if (supabase) await supabase.auth.signOut();
  else demoSignOut();
}

/** Current user plus whether the first session check has finished. */
export function useSession(): { user: SuiteUser | null; ready: boolean } {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return { user: current, ready };
}
