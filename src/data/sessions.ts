// A session per device, all of them open at once.
//
// Emad works from a phone and a laptop; being thrown out of one because the
// other opened is a nuisance, not a safeguard. Every device registers its own
// row in active_sessions and keeps it. Nothing closes another device on its own:
// the person can end the other sessions from «حسابي» when they mean to, and the
// owner can still end one from the owner page. A sign-in from a device that has
// not been seen before is still recorded, so the notice stays.

import { supabase, isConfigured } from './supabase';

const SESSION_KEY = 'hasr-shamel-session';
const DEVICE_KEY = 'hasr-shamel-device';

export function mySessionId(): string {
  let id = window.localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    window.localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

// A device id that survives a reinstall.
//
// A random value in local storage was the obvious choice, but the storage belongs
// to the app package: installing a new APK over the old one, or clearing the
// app's data, wipes it and every sign-in then looks like a brand new device. So
// the id is derived from signals the device reports about itself and stays the
// same after the storage is gone. Two identical phones on the same browser
// version would share it, which is the trade for surviving a reinstall.
function fingerprint(): string {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const parts = [
    nav.userAgent || '',
    (nav as any).platform || '',
    (nav.languages && nav.languages.length ? nav.languages.join(',') : nav.language) || '',
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
    String(nav.hardwareConcurrency || 0),
    String(nav.deviceMemory || 0),
    String(nav.maxTouchPoints || 0),
    String(window.screen ? window.screen.colorDepth : 0),
  ];
  const text = parts.join('|');
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return `fp${hash.toString(36)}`;
}

export function deviceId(): string {
  const derived = fingerprint();
  try {
    window.localStorage.setItem(DEVICE_KEY, derived);
  } catch {
    /* private mode: the derived id still works */
  }
  return derived;
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const kind = /iPhone|iPad|Android|Mobile/i.test(ua) ? 'موبايل' : 'كمبيوتر';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'متصفح';
  return `${kind} · ${browser}`;
}

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

// Register this device's session. Nothing is taken from another device; the
// database only notes whether this device has been seen before.
export async function startSession(sessionId: string): Promise<{ replaced: boolean; deviceSeen: boolean }> {
  const { data, error } = await client().rpc('start_session', {
    p_session_id: sessionId,
    p_device: deviceLabel(),
    p_device_id: deviceId(),
  });
  if (error) throw error;
  const result = (data || {}) as { replaced?: boolean; device_seen?: boolean };
  // `replaced` is always false now; it is read so an older database still answers
  return { replaced: Boolean(result.replaced), deviceSeen: Boolean(result.device_seen) };
}

export async function sessionAlive(sessionId: string): Promise<boolean> {
  const { data, error } = await client().rpc('my_session_alive', { p_session_id: sessionId });
  if (error) throw error;
  return Boolean(data);
}

/** end every other device, keep this one: the button in «حسابي» */
export async function endOtherSessions(sessionId: string): Promise<number> {
  const { data, error } = await client().rpc('end_other_sessions', { p_session_id: sessionId });
  if (error) throw error;
  return Number(data) || 0;
}

export interface OpenSession {
  session_id: string;
  device: string | null;
  device_id: string | null;
  signed_in_at: string;
  updated_at: string;
  is_current: boolean;
}

/** which devices are open now, newest first */
export async function fetchOpenSessions(sessionId: string): Promise<OpenSession[]> {
  const { data, error } = await client().rpc('my_sessions', { p_session_id: sessionId });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as OpenSession[];
}

export async function endSession(sessionId: string): Promise<void> {
  if (!supabase || !isConfigured) return;
  await supabase.rpc('end_session', { p_session_id: sessionId });
}

// Why this copy of the app is closing itself: the person ended this device, or
// the owner ended it from the owner page. Another device signing in is no longer
// a reason.
export type SessionEnd = 'ended';

// Live watch: this device closes only when its own row goes away.
export function watchSession(userId: string, sessionId: string, onEnd: (reason: SessionEnd) => void): () => void {
  if (!supabase || !isConfigured) return () => {};
  const channel = supabase
    .channel(`session-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'active_sessions', filter: `user_id=eq.${userId}` },
      (payload: any) => {
        // the row that disappeared has to be this device's own session: other
        // devices come and go beside it now, and that is not this one's business
        if (payload?.eventType === 'DELETE') {
          const gone = payload?.old?.session_id;
          if (!gone || gone === sessionId) onEnd('ended');
        }
      },
    )
    .subscribe();
  return () => {
    void supabase?.removeChannel(channel);
  };
}

export interface SigninEvent {
  id: string;
  account: string | null;
  device: string | null;
  device_id: string | null;
  created_at: string;
  seen_at: string | null;
}

export async function fetchSigninEvents(limit = 20): Promise<SigninEvent[]> {
  const { data, error } = await client()
    .from('signin_events')
    .select('id, account, device, device_id, created_at, seen_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as SigninEvent[];
}

export async function markSigninEventsSeen(ids: string[]): Promise<void> {
  if (!supabase || !isConfigured || ids.length === 0) return;
  await supabase.from('signin_events').update({ seen_at: new Date().toISOString() }).in('id', ids);
}

// Where the owner wants to hear about a takeover. "in_app" is built in; set it
// to "telegram" here and the same events are picked up by the report script
// instead, with no new build.
export async function fetchNotifyChannel(): Promise<string> {
  try {
    const { data, error } = await client()
      .from('app_settings')
      .select('value')
      .eq('key', 'signin_notify_channel')
      .maybeSingle();
    if (error) throw error;
    return String((data as { value?: string } | null)?.value || 'in_app');
  } catch {
    return 'in_app';
  }
}
