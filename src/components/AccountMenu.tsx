// The account corner: one button, one panel.
//
// The links used to sit in a row of small text under the logo, which read as a
// cramped line on a phone. The warehouse button stays out because it is used
// every day; everything about the account lives behind one menu, and the menu
// button carries the count of sign-in notices the owner has not seen yet.

import { useEffect, useState } from 'react';
import { supabase } from '../data/supabase';
import {
  endOtherSessions,
  fetchOpenSessions,
  fetchSigninEvents,
  markSigninEventsSeen,
  mySessionId,
  type OpenSession,
  type SigninEvent,
} from '../data/sessions';
import { BRAND } from '../brand';

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(date);
}

export function AccountMenu({
  email,
  state,
  isOwner,
  canOwner,
  onPassword,
  onOwner,
  onAudit,
  onSignOut,
}: {
  email: string;
  state: string;
  isOwner: boolean;
  canOwner: boolean;
  onPassword: () => void;
  onOwner: () => void;
  onAudit?: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState(false);
  const [events, setEvents] = useState<SigninEvent[]>([]);
  const [failed, setFailed] = useState(false);
  // the devices open beside this one; several at once is normal now
  const [devices, setDevices] = useState<OpenSession[]>([]);
  const [askOthers, setAskOthers] = useState(false);
  const [othersMsg, setOthersMsg] = useState('');

  async function reload() {
    if (!isOwner) return;
    try {
      setEvents(await fetchSigninEvents(30));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchOpenSessions(mySessionId())
      .then((list) => alive && setDevices(list))
      .catch(() => alive && setDevices([]));
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!isOwner) return;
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
  }, [isOwner]);

  const unseen = events.filter((event) => !event.seen_at);
  const others = devices.filter((device) => !device.is_current).length;

  async function openNotices() {
    setNotices(true);
    setOpen(false);
    const ids = unseen.map((event) => event.id);
    if (ids.length > 0) {
      try {
        await markSigninEventsSeen(ids);
        setEvents((current) => current.map((event) => (ids.includes(event.id) ? { ...event, seen_at: new Date().toISOString() } : event)));
      } catch {
        /* the badge stays until the next successful read */
      }
    }
  }

  return (
    <div className="hz-account">
      <button
        type="button"
        className={open ? 'hz-account-btn is-open' : 'hz-account-btn'}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="حسابي"
      >
        <span className="hz-account-btn-label">حسابي</span>
        <span className="hz-account-btn-bars" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {unseen.length > 0 && <span className="hz-badge">{unseen.length}</span>}
      </button>

      {open && (
        <>
          <div className="hz-account-scrim" onClick={() => setOpen(false)} />
          <div className="hz-account-panel" role="menu">
            <div className="hz-account-head">
              <span className="hz-account-mail" dir="ltr">{email}</span>
              {state && <span className="hz-account-state">{state}</span>}
            </div>
            {isOwner && (
              <button type="button" className="hz-account-item" role="menuitem" onClick={() => void openNotices()}>
                <span>إشعارات الدخول</span>
                {unseen.length > 0 && <span className="hz-account-count">{unseen.length}</span>}
              </button>
            )}
            {isOwner && (
              <button type="button" className="hz-account-item" role="menuitem" onClick={() => { setOpen(false); onPassword(); }}>
                كلمة السر
              </button>
            )}
            {canOwner && (
              <button type="button" className="hz-account-item" role="menuitem" onClick={() => { setOpen(false); onOwner(); }}>
                لوحة المالك
              </button>
            )}
            {onAudit && (
              <button type="button" className="hz-account-item" role="menuitem" onClick={() => { setOpen(false); onAudit(); }}>
                قفل الأسعار وسجل التدقيق
              </button>
            )}
            <button
              type="button"
              className="hz-account-item"
              role="menuitem"
              onClick={() => {
                setOthersMsg('');
                setAskOthers(true);
              }}
            >
              <span>اخرج من الأجهزة التانية</span>
              {others > 0 && <span className="hz-account-count">{others}</span>}
            </button>
            {askOthers && (
              <div className="hz-account-confirm" role="alertdialog" aria-label="تأكيد الخروج من الأجهزة التانية">
                <p>
                  {others > 0
                    ? `هتقفل ${others === 1 ? 'جهاز واحد تاني' : `${others} أجهزة تانية`} مفتوحة على حسابك. الجهاز اللي إنت عليه دلوقتي هيفضل مفتوح.`
                    : 'مفيش أجهزة تانية مفتوحة على حسابك دلوقتي — إنت على جهاز واحد بس.'}
                </p>
                <div className="hz-account-confirm-actions">
                  {others > 0 && (
                    <button
                      type="button"
                      className="hz-account-confirm-yes"
                      onClick={() => {
                        void endOtherSessions(mySessionId())
                          .then((count) => {
                            setAskOthers(false);
                            setOthersMsg(count > 0 ? `اتقفلت ${count} جلسة على أجهزة تانية.` : 'مفيش أجهزة تانية كانت مفتوحة.');
                            void fetchOpenSessions(mySessionId()).then(setDevices).catch(() => {});
                          })
                          .catch(() => setOthersMsg('مش قادر أقفل الجلسات دلوقتي — حاول تاني.'));
                      }}
                    >
                      أيوه، اقفلهم
                    </button>
                  )}
                  <button type="button" className="hz-account-confirm-no" onClick={() => setAskOthers(false)}>
                    رجعني
                  </button>
                </div>
              </div>
            )}
            {othersMsg && <p className="hz-account-msg" role="status">{othersMsg}</p>}
            <button type="button" className="hz-account-item is-exit" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }}>
              خروج
            </button>
            <div className="hz-account-foot">
              <span>النسخة</span>
              <bdi dir="ltr">{BRAND.build}</bdi>
            </div>
          </div>
        </>
      )}

      {notices && (
        <div className="hz-notice-wrap" role="dialog" aria-label="إشعارات الدخول">
          <div className="hz-notice-box">
            <div className="hz-notice-head">
              <span>إشعارات الدخول</span>
              <button type="button" className="hz-account-out" onClick={() => setNotices(false)}>إغلاق</button>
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
    </div>
  );
}
