// The same lock screen the app shipped with, now backed by real accounts:
// email + password, a create-account path, and a reset by email.

import { useState } from 'react';
import { useAuth } from './AuthProvider';
import { BRAND } from '../brand';
import '../styles/login.css';

type Mode = 'signin' | 'signup' | 'reset';

export function LoginScreen() {
  const { signIn, signUp, resetPassword, configured, kicked, clearKicked } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setError('');
    setNote('');
    if (!email.trim()) {
      setError('اكتب اسم المستخدم أو الإيميل الأول');
      return;
    }
    if (mode !== 'reset' && password.length < 6) {
      setError('كلمة السر 6 حروف على الأقل');
      return;
    }
    if (mode === 'signup' && password !== confirm) {
      setError('التأكيد مش مطابق');
      return;
    }
    setBusy(true);
    clearKicked();
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'signup') {
        const { needsConfirmation } = await signUp(email, password, name);
        if (needsConfirmation) {
          setNote('اتعمل الحساب. افتح الإيميل وأكد الحساب، وبعدها ادخل من هنا.');
          setMode('signin');
        }
      } else {
        await resetPassword(email);
        setNote('بعتنالك لينك تغيير كلمة السر على الإيميل.');
      }
    } catch (err: any) {
      const message = String(err?.message || err);
      setError(
        message === 'SUPABASE_NOT_CONFIGURED'
          ? 'قاعدة البيانات مش متوصلة. راجع إعدادات المشروع.'
          : message === 'Invalid login credentials'
            ? 'اسم المستخدم أو كلمة السر غير صحيحة'
            : message === 'Email not confirmed'
              ? 'لازم تأكد الإيميل الأول من الرسالة اللي وصلتك'
              : message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="hs-lock" dir="rtl">
      <form className="card" onSubmit={submit}>
        <img src={BRAND.logo} alt={BRAND.logoAlt} />
        <div className="t">{BRAND.title}</div>
        <div className="s">{BRAND.owner}</div>
        <div className="c">{BRAND.company}</div>
        <div className="v">الإصدار {BRAND.version}</div>

        {!configured && (
          <div className="err" style={{ minHeight: 0, marginBottom: 10 }}>
            قاعدة البيانات مش متوصلة. راجع إعدادات المشروع.
          </div>
        )}

        {mode === 'signup' && (
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="الاسم"
            autoComplete="name"
            spellCheck={false}
          />
        )}

        <input
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="اسم المستخدم أو الإيميل"
          autoComplete="username"
          inputMode="text"
          dir="ltr"
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
        />

        {mode !== 'reset' && (
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            placeholder="كلمة السر"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            dir="ltr"
          />
        )}

        {mode === 'signup' && (
          <input
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            type="password"
            placeholder="تأكيد كلمة السر"
            autoComplete="new-password"
            dir="ltr"
          />
        )}

        <button type="submit" disabled={busy}>
          {busy ? '...' : mode === 'signin' ? 'دخول' : mode === 'signup' ? 'إنشاء حساب' : 'ابعت لينك التغيير'}
        </button>

        <div className="err">{kicked ? kicked : error}</div>
        {note && <div className="note">{note}</div>}

        <span className="hint">الحسابات بتتعمل من لوحة المالك، ومش بتتفتح من هنا.</span>
        {mode === 'signin' && (
          <span className="lnk" onClick={() => { setMode('reset'); setError(''); setNote(''); }}>
            نسيت كلمة السر
          </span>
        )}
        {mode === 'reset' && (
          <span className="lnk" onClick={() => { setMode('signin'); setError(''); setNote(''); }}>
            رجوع للدخول
          </span>
        )}
      </form>
      <div className="build">
        <span>النسخة</span>
        <bdi dir="ltr">{BRAND.build}</bdi>
      </div>
    </div>
  );
}
