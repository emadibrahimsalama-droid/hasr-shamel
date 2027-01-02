// The owner's side of one-session-per-account: a bell that counts the accounts
// that signed in again while another session was live, and a list that names
// the account, the device and the time.

import { useEffect, useState } from 'react';
import { supabase } from '../data/supabase';
import { fetchSigninEvents, markSigninEventsSeen, type SigninEvent } from '../data/sessions';

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function SigninBell() {
  const [events, setEvents] = useState<SigninEvent[]>([]);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  async function reload() {
    try {
      setEvents(await fetchSigninEvents(30));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    void reload();
    if (!supabase) return;
    const channel = supabase
      .channel('signin-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'signin_events' }, () => {
        void reload();
      })
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, []);

  const unseen = events.filter((event) => !event.seen_at);

  async function openList() {
    setOpen(true);
    const ids = unseen.map((event) => event.id);
    if (ids.length > 0) {
      try {
        await markSigninEventsSeen(ids);
        setEvents((current) =>
          current.map((event) => (ids.includes(event.id) ? { ...event, seen_at: new Date().toISOString() } : event)),
        );
      } catch {
        /* the badge stays until the next successful read */
      }
    }
  }

  return (
    <>
      <button
        type="button"
        className={unseen.length > 0 ? 'hz-account-out hz-bell is-new' : 'hz-account-out hz-bell'}
        onClick={() => void openList()}
        title="إشعارات الدخول"
      >
        إشعارات الدخول{unseen.length > 0 ? ` (${unseen.length})` : ''}
      </button>
      {open && (
        <div className="hz-notice-wrap" role="dialog" aria-label="إشعارات الدخول">
          <div className="hz-notice-box">
            <div className="hz-notice-head">
              <span>إشعارات الدخول</span>
              <button type="button" className="hz-account-out" onClick={() => setOpen(false)}>
                إغلاق
              </button>
            </div>
            <p className="hz-notice-note">
              لما حسابك يدخل من جهاز جديد، السطر ده بيقول مين دخل وامتى. الأجهزة التانية بتفضل مفتوحة زي ما هي — لو عايز تقفلها، فيه «اخرج من الأجهزة التانية» في حسابي.
            </p>
            {failed && <p className="hz-notice-empty">مش قادر أجيب الإشعارات دلوقتي.</p>}
            {!failed && events.length === 0 && <p className="hz-notice-empty">مفيش دخول من جهاز تاني لحد دلوقتي.</p>}
            {events.map((event) => (
              <div className="hz-notice-row" key={event.id}>
                <span className="hz-notice-account">{event.account || 'حساب'}</span>
                <span className="hz-notice-text">
                  دخل من جهاز تاني{event.device ? ` (${event.device})` : ''} · {when(event.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
