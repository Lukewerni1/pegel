// Konten + Speichern in der Cloud über Supabase. Ohne Konfiguration läuft Pegel im Gastmodus (nur dieses Gerät).
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { get, replace, onSave, State } from './store';

const BASE = (import.meta as any).env?.BASE_URL || './';
let sb: SupabaseClient | null = null;
export const auth = { user: null as User | null, ready: false, configured: false, plan: 'gratis' as string, syncing: false, lastSync: 0, err: '' };
const L = new Set<() => void>();
export function onAuth(f: () => void) { L.add(f); return () => L.delete(f); }
const ping = () => L.forEach(f => f());

export async function initCloud() {
  try {
    const cfg: any = await fetch(`${BASE}config.json`, { cache: 'no-store' }).then(r => r.ok ? r.json() : {});
    if (cfg.supabaseUrl && cfg.supabaseAnonKey) {
      sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
      auth.configured = true;
      const { data } = await sb.auth.getSession(); auth.user = data.session?.user ?? null;
      sb.auth.onAuthStateChange((_e, s) => { const was = auth.user?.id; auth.user = s?.user ?? null; ping(); if (auth.user && auth.user.id !== was) pull(); });
      if (auth.user) await pull();
    }
  } catch (e: any) { auth.err = e?.message || String(e); }
  auth.ready = true; ping();
}
export async function signUp(email: string, pw: string) {
  if (!sb) throw new Error('Konten sind noch nicht eingerichtet.');
  const { error, data } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.href.split('#')[0] } });
  if (error) throw new Error(de(error.message));
  return data.session ? 'ok' : 'confirm';
}
export async function signIn(email: string, pw: string) {
  if (!sb) throw new Error('Konten sind noch nicht eingerichtet.');
  const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw new Error(de(error.message));
}
export async function resetPw(email: string) {
  if (!sb) throw new Error('Konten sind noch nicht eingerichtet.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] }); if (error) throw new Error(de(error.message));
}
export async function signOut() { await sb?.auth.signOut(); auth.user = null; ping(); }
function de(m: string) {
  if (/invalid login/i.test(m)) return 'E-Mail oder Passwort falsch.';
  if (/already registered/i.test(m)) return 'Diese E-Mail ist schon registriert.';
  if (/password should be|weak password|pwned|leaked/i.test(m)) return 'Das Passwort ist zu schwach oder taucht in bekannten Datenlecks auf. Bitte wähle ein anderes.';
  if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche. Bitte warte ein paar Minuten.';
  if (/email not confirmed/i.test(m)) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).';
  return m;
}
/** Stand aus der Cloud holen: der neuere gewinnt */
async function pull() {
  if (!sb || !auth.user) return;
  auth.syncing = true; ping();
  const { data, error } = await sb.from('pegel_state').select('data, updated_at, plan').eq('user_id', auth.user.id).maybeSingle();
  if (error) auth.err = error.message;
  else if (data?.data && (data.data as State).updated > get().updated) replace(data.data as State);
  else await push(get());
  if (data?.plan) auth.plan = data.plan;
  auth.syncing = false; auth.lastSync = Date.now(); ping();
}
let pushT: any = 0;
async function push(s: State) {
  if (!sb || !auth.user) return;
  const { error } = await sb.from('pegel_state').upsert({ user_id: auth.user.id, data: s, updated_at: new Date().toISOString() });
  auth.err = error ? error.message : ''; auth.lastSync = Date.now(); ping();
}
onSave.add(s => { if (!auth.user) return; clearTimeout(pushT); pushT = setTimeout(() => push(s), 2500); });
