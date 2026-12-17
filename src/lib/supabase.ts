import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * Live mode needs both values. Without them the app runs in demo mode on browser storage.
 * The anon key is public by design: what people can do is decided by the database's row-level security, not by hiding the key.
 * Never put a service_role key in a browser app.
 */
export const supabase = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
export const liveMode = supabase !== null;
