// نسختين مختلفتين: the project is on the device and on the account, and the two
// do not match. Nothing has been written. This panel is the way out: it shows
// what each copy holds, and it takes an explicit choice before anything moves.
//
// The choice is the person's, never the app's. Writing the device's copy over
// the account's is confirmed in words that say so; opening the account's copy
// removes the device's copy from the browser, so it says that too, and it only
// offers it while a copy of the device's work is still set aside.

import { useState } from 'react';
import { fmt, money } from '../lib/calc';
import type { ConflictInfo, ConflictSide } from '../data/useTakeoffProject';

function when(iso: string | null): string {
  if (!iso) return 'مش معروف';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'مش معروف';
  // Latin digits, like every figure in the app; the month stays Arabic
  const locale = 'ar-EG-u-nu-latn';
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date);
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
  return `${day} · ${time}`;
}

/** a figure that keeps its piastres when it has any: two copies can differ by a fraction */
function figure(total: number): string {
  return Number.isInteger(total) ? money(total) : fmt(total, 2);
}

function CopyCard({ title, side, tone }: { title: string; side: ConflictSide; tone: 'device' | 'account' }) {
  return (
    <div className={`hz-conflict-copy is-${tone}`}>
      <span className="hz-conflict-copy-title">{title}</span>
      <span className="hz-conflict-copy-lines">{side.lines === 1 ? 'سطر واحد' : `${side.lines} سطر`}</span>
      <span className="hz-conflict-copy-total">
        <bdi dir="ltr">{figure(side.total)}</bdi> ج.م
      </span>
      <span className="hz-conflict-copy-when">آخر تعديل: {when(side.at)}</span>
    </div>
  );
}

export function ConflictPanel({
  info,
  projectName,
  busy,
  onResolve,
}: {
  info: ConflictInfo;
  projectName?: string;
  busy?: boolean;
  onResolve: (choice: 'device' | 'account') => void;
}) {
  const [choice, setChoice] = useState<'device' | 'account' | null>(null);
  const sameLines = info.device.lines === info.account.lines;
  const sameTotal = Math.abs(info.device.total - info.account.total) < 0.005;

  return (
    <div className="hz-conflict" role="group" aria-label="نسختين مختلفتين للمشروع">
      <div className="hz-conflict-head">
        <span className="hz-conflict-title">
          {projectName ? `«${projectName}» موجود في نسختين مختلفتين` : 'المشروع موجود في نسختين مختلفتين'}
        </span>
        <p className="hz-conflict-hint">
          واحدة على الجهاز وواحدة على حسابك، ومش متطابقين. مفيش حاجة اتكتبت على حسابك، والنسخة اللي تختارها هي اللي
          هتكمّل بيها.
        </p>
        {!sameTotal && (
          <p className="hz-conflict-gap">
            الفرق في الإجمالي: <bdi dir="ltr">{figure(Math.abs(info.device.total - info.account.total))}</bdi> ج.م
            {!sameLines && (
              <>
                {' '}· والفرق في السطور: <bdi dir="ltr">{Math.abs(info.device.lines - info.account.lines)}</bdi> سطر
              </>
            )}
          </p>
        )}
        {sameTotal && !sameLines && (
          <p className="hz-conflict-gap">
            نفس الإجمالي، والفرق في عدد السطور: <bdi dir="ltr">{Math.abs(info.device.lines - info.account.lines)}</bdi> سطر
          </p>
        )}
        {sameLines && sameTotal && (
          <p className="hz-conflict-hint">
            السطور والإجمالي زي بعض في النسختين، والفرق في التفاصيل — يعني تعديل في سطر مش في مجموعه.
          </p>
        )}
      </div>

      <div className="hz-conflict-copies">
        <CopyCard title="نسخة الجهاز (المتصفح)" side={info.device} tone="device" />
        <CopyCard title="نسخة حسابك" side={info.account} tone="account" />
      </div>

      <div className="hz-conflict-actions">
        <button
          type="button"
          className="hz-conflict-btn is-primary"
          disabled={busy}
          onClick={() => setChoice('device')}
        >
          استخدم نسخة الجهاز واكتبها على حسابي
        </button>
        <button
          type="button"
          className="hz-conflict-btn is-secondary"
          disabled={busy || !info.backup}
          onClick={() => setChoice('account')}
        >
          استخدم نسخة الحساب
        </button>
      </div>
      {!info.backup && (
        <p className="hz-conflict-warn">
          مفيش نسخة احتياطية لشغل الجهاز على المتصفح، فمش هينفع نمسحها. اكتب نسخة الجهاز على حسابك، وبعدها عدّل براحتك.
        </p>
      )}

      {choice === 'device' && (
        <div className="hz-conflict-confirm" role="alertdialog" aria-label="تأكيد كتابة نسخة الجهاز">
          <p className="hz-conflict-confirm-text">
            هتكتب نسخة الجهاز على حسابك، والنسخة اللي على حسابك ({figure(info.account.total)} ج.م) هتتشال ويتحل محلها
            نسخة الجهاز ({figure(info.device.total)} ج.م). الخطوة دي مش بترجع.
          </p>
          <div className="hz-conflict-confirm-actions">
            <button type="button" className="hz-conflict-btn is-primary" disabled={busy} onClick={() => onResolve('device')}>
              {busy ? 'بيبعت…' : 'أيوه، اكتب نسخة الجهاز'}
            </button>
            <button type="button" className="hz-conflict-btn is-ghost" disabled={busy} onClick={() => setChoice(null)}>
              لأ، رجعني
            </button>
          </div>
        </div>
      )}

      {choice === 'account' && (
        <div className="hz-conflict-confirm" role="alertdialog" aria-label="تأكيد استخدام نسخة الحساب">
          <p className="hz-conflict-confirm-text">
            هتفتح نسخة الحساب ({figure(info.account.total)} ج.م)، ونسخة الجهاز ({figure(info.device.total)} ج.م) هتتمسح من
            المتصفح. فيه نسخة احتياطية منها على المتصفح من {when(info.device.at)}، وهتتمسح هي كمان بعد الخطوة دي.
          </p>
          <div className="hz-conflict-confirm-actions">
            <button type="button" className="hz-conflict-btn is-danger" disabled={busy} onClick={() => onResolve('account')}>
              {busy ? 'بيغيّر…' : 'أيوه، استخدم نسخة الحساب'}
            </button>
            <button type="button" className="hz-conflict-btn is-ghost" disabled={busy} onClick={() => setChoice(null)}>
              لأ، رجعني
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
