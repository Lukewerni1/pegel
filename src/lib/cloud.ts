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
      sb.auth.onAuthStateChange((_e, s) => { const was = auth.user?.id; auth.user = s?.user ?? null; ping(); if (auth.user && auth.user.id !== was) setTimeout(pull, 0); });   // nicht direkt im Callback (Supabase-Sperre)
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
export async function signOut() { await sb?.auth.signOut(); auth.user = null; localStorage.removeItem(SK); ping(); }
function de(m: string) {
  if (/invalid login/i.test(m)) return 'E-Mail oder Passwort falsch.';
  if (/already registered/i.test(m)) return 'Diese E-Mail ist schon registriert.';
  if (/password should be|weak password|pwned|leaked/i.test(m)) return 'Das Passwort ist zu schwach oder taucht in bekannten Datenlecks auf. Bitte wähle ein anderes.';
  if (/rate limit|too many/i.test(m)) return 'Zu viele Versuche. Bitte warte ein paar Minuten.';
  if (/email not confirmed/i.test(m)) return 'Bitte bestätige zuerst deine E-Mail (Link im Postfach).';
  return m;
}
// Abgleich: Jedes Gerät merkt sich, welchen Cloud-Stand (updated_at) es zuletzt gesehen hat.
// Neues Gerät / Gastmodus: der Cloud-Stand gewinnt (außer die Cloud ist leer und hier wurde schon gehandelt).
// Bekanntes Gerät: hat ein anderes Gerät inzwischen gespeichert, wird der Cloud-Stand übernommen, bevor hier etwas überschrieben wird.
const SK = 'pegel_sync_v1', BK = 'pegel_backup_v1';
type Sync = { uid: string; ver: string };
const getSync = (): Sync | null => { try { return JSON.parse(localStorage.getItem(SK) || 'null'); } catch { return null; } };
const setSync = (ver: string) => { if (auth.user) localStorage.setItem(SK, JSON.stringify({ uid: auth.user.id, ver })); };
const activity = (s: any) => !!s && ((s.positions?.length || 0) + (s.orders?.length || 0) + (s.history?.length || 0) > 0 || Math.abs((s.cash ?? 0) - (s.start ?? 0)) > 1e-6);
const backup = (s: State) => { try { localStorage.setItem(BK, JSON.stringify({ at: Date.now(), s })); } catch { /* voll */ } };
let pending = false, busy: Promise<void> | null = null;
async function remote(full: boolean) {
  return sb!.from('pegel_state').select(full ? 'data, updated_at, plan' : 'updated_at, plan').eq('user_id', auth.user!.id).maybeSingle();
}
/** Stand aus der Cloud holen und sicher zusammenführen */
export function pull() {
  // Höchstens 20 s warten, damit ein hängender Abgleich nicht alle weiteren blockiert
  return busy ??= Promise.race([doPull(), new Promise<void>(r => setTimeout(r, 20000))]).catch(e => { auth.err = e?.message || String(e); }).finally(() => { busy = null; });
}
async function doPull() {
  if (!sb || !auth.user) return;
  auth.syncing = true; ping();
  try {
    const head = await remote(false);
    if (head.error) { auth.err = head.error.message; return; }
    const row: any = head.data, sync = getSync(), mine = sync?.uid === auth.user.id;
    if (row?.plan) auth.plan = row.plan;
    if (!row) { await write(get()); return; }                              // erstes Speichern dieses Kontos
    if (mine && row.updated_at === sync!.ver) { if (pending) await write(get()); return; }   // nichts Neues in der Cloud
    const full = await remote(true);
    if (full.error) { auth.err = full.error.message; return; }
    const cloud = (full.data as any)?.data as State | undefined, local = get();
    let takeCloud: boolean;
    if (!cloud) takeCloud = false;
    else if (mine) takeCloud = !pending || cloud.updated >= local.updated;              // anderes Gerät hat gespeichert
    else if (!activity(local)) takeCloud = true;                                         // neues Gerät: Cloud übernehmen
    else if (!activity(cloud)) takeCloud = false;                                        // leere Cloud, hier wurde schon gehandelt
    else takeCloud = cloud.updated >= local.updated;                                     // beide benutzt: der neuere, der andere wird gesichert
    if (takeCloud) { if (activity(local) && !mine) backup(local); replace(cloud!); pending = false; setSync((full.data as any).updated_at); }
    else { if (cloud && activity(cloud)) backup(cloud); await write(local); }
  } finally { auth.syncing = false; auth.lastSync = Date.now(); ping(); }
}
async function write(s: State) {
  const { data, error } = await sb!.from('pegel_state').upsert({ user_id: auth.user!.id, data: s, updated_at: new Date().toISOString() }).select('updated_at').single();
  auth.err = error ? error.message : ''; auth.lastSync = Date.now();
  if (!error) { pending = false; setSync((data as any).updated_at); }
  ping();
}
/** Vor dem letzten Abgleich verdrängter Stand (falls vorhanden) */
export function backupInfo(): { at: number; pos: number; hist: number } | null {
  try { const b = JSON.parse(localStorage.getItem(BK) || 'null'); return b?.s ? { at: b.at, pos: b.s.positions?.length || 0, hist: b.s.history?.length || 0 } : null; } catch { return null; }
}
export function restoreBackup() {
  const b = JSON.parse(localStorage.getItem(BK) || 'null'); if (!b?.s) return;
  backup(get()); replace({ ...b.s, updated: Date.now() }); pending = true; if (auth.user) write(get());
}
let pushT: any = 0;
/** Lokale Änderung speichern: vorher prüfen, ob ein anderes Gerät inzwischen gespeichert hat */
async function push() { if (!sb || !auth.user) return; pending = true; await pull(); }
// Beim Zurückkehren in die App und alle 15 Sekunden nachsehen, ob ein anderes Gerät etwas geändert hat
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && auth.user) pull(); });
  addEventListener('focus', () => { if (auth.user) pull(); }); addEventListener('online', () => { if (auth.user) pull(); });
  setInterval(() => { if (auth.user && document.visibilityState === 'visible') pull(); }, 15000);   // kurze Abfrage nur des Zeitstempels – die Daten werden nur bei Änderung geladen
}
onSave.add(() => { if (!auth.user) return; pending = true; clearTimeout(pushT); pushT = setTimeout(push, 2500); });
