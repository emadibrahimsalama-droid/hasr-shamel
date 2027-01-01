// أوامر التغيير: رقم وتاريخ وبيان ومبلغ، وحالة (معتمد / معلق / مرفوض).
//
// الأمر المعتمد بيزوّد أو يخصم في قيمة العقد، فبيتكتب سطره في تغييرات قيمة العقد
// اللي شاشة التكلفة بتحسب عليها الربح (0036). المعلق بيتسجل وبيتعرض، ومش بيحرّك
// السعر لحد ما يتعتمد، والمرفوض بيشيل سطره لو كان معتمد قبله.

import { useEffect, useMemo, useState } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import { listCostProjects } from '../data/cost';
import {
  addVariation,
  decideVariation,
  deleteVariation,
  fetchVariations,
  STATUS_LABEL,
  type Variation,
  type VariationBook,
  type VariationStatus,
} from '../data/variations';
import { arError } from '../lib/errors';

function moneyText(value: number | null | undefined): string {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function signedText(value: number | null | undefined): string {
  const n = Number(value) || 0;
  return `${n > 0 ? '+' : ''}${moneyText(n)}`;
}

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseAmount(text: string): number {
  const value = Number(String(text).replace(/[,٬\s]/g, '').replace('٫', '.'));
  return Number.isFinite(value) ? value : 0;
}

export function VariationsView({ onClose }: { onClose: () => void }) {
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [openId, setOpenId] = useState('');
  const [book, setBook] = useState<VariationBook | null>(null);
  const [busy, setBusy] = useState('');

  async function loadProjects() {
    try {
      setProjects(await listCostProjects());
      setError('');
    } catch (problem: any) {
      setError(arError(problem));
    } finally {
      setLoading(false);
    }
  }

  async function loadOne(id: string) {
    setBusy('open');
    try {
      setBook(await fetchVariations(id));
      setError('');
    } catch (problem: any) {
      setBook(null);
      setError(arError(problem));
    }
    setBusy('');
  }

  useEffect(() => {
    void loadProjects();
  }, []);

  function open(projectId: string) {
    setOpenId(projectId);
    setBook(null);
    setNote('');
    void loadOne(projectId);
  }

  async function afterChange(message: string) {
    setNote(message);
    if (openId) await loadOne(openId);
  }

  const projectName = useMemo(() => projects.find((row) => row.id === openId)?.name || 'المشروع', [projects, openId]);

  if (loading) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">أوامر التغيير</span>
            <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
          </div>
          <p className="hz-hint">بيحمّل المشاريع...</p>
        </div>
      </FileCard>
    );
  }

  if (openId) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <div>
              <span className="hz-owner-title">{projectName}</span>
              <span className="hz-owner-org">أوامر التغيير — المعتمد بيحرّك قيمة العقد</span>
            </div>
            <FileButton variant="ghost" onClick={() => { setOpenId(''); setBook(null); setNote(''); }}>رجوع للمشاريع</FileButton>
          </div>

          {error && <p className="hz-note is-warn">{error}</p>}
          {note && <p className="hz-note">{note}</p>}
          {busy === 'open' && <p className="hz-hint">بيجيب أوامر التغيير...</p>}

          {book && (
            <>
              <div className="hz-wh-summary">
                <div className="hz-wh-stat">
                  <span>إجمالي المعتمد</span>
                  <b dir="ltr">{signedText(book.approved_total)}</b>
                </div>
                <div className="hz-wh-stat">
                  <span>إجمالي المعلق</span>
                  <b dir="ltr">{signedText(book.pending_total)}</b>
                </div>
                <div className="hz-wh-stat">
                  <span>إجمالي المرفوض</span>
                  <b dir="ltr">{signedText(book.rejected_total)}</b>
                </div>
                <div className="hz-wh-stat">
                  <span>عدد الأوامر</span>
                  <b dir="ltr">{book.count}</b>
                </div>
              </div>
              <p className="hz-hint">
                المعتمد بس هو اللي داخل في قيمة العقد والربح. المعلق بيتسجل ومستني قرار، والمرفوض مش بيأثر على حاجة.
              </p>

              <VariationList book={book} onChanged={afterChange} busy={busy} setBusy={setBusy} />

              <VariationForm projectId={openId} nextSeq={(book.rows[0]?.seq || 0) + 1} onChanged={afterChange} busy={busy} setBusy={setBusy} />
            </>
          )}
        </div>
      </FileCard>
    );
  }

  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">أوامر التغيير</span>
            <span className="hz-owner-org">اختر المشروع</span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
        </div>
        {error && <p className="hz-note is-warn">{error}</p>}
        {projects.length === 0 && <p className="hz-hint">مفيش مشاريع لسه.</p>}
        {projects.length > 0 && (
          <div className="hz-cost-table is-list">
            <div className="hz-cost-head">
              <span>المشروع</span>
              <span>—</span>
              <span>—</span>
              <span>—</span>
              <span>—</span>
            </div>
            {projects.map((row) => (
              <button type="button" className="hz-cost-row is-link" key={row.id} onClick={() => open(row.id)}>
                <span className="hz-cost-cell is-name">{row.name}</span>
                <span className="hz-cost-cell" />
                <span className="hz-cost-cell" />
                <span className="hz-cost-cell" />
                <span className="hz-cost-cell" />
              </button>
            ))}
          </div>
        )}
        <p className="hz-hint">افتح المشروع عشان تشوف أوامر التغيير بتاعته وتعتمد أو ترفض.</p>
      </div>
    </FileCard>
  );
}

function VariationList({
  book,
  onChanged,
  busy,
  setBusy,
}: {
  book: VariationBook;
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  const rows = book.rows || [];

  async function decide(row: Variation, status: VariationStatus) {
    setBusy(`decide-${row.id}`);
    try {
      await decideVariation(row.id, status);
      await onChanged(
        status === 'approved'
          ? `اتعتمد أمر التغيير رقم ${row.seq}: ${signedText(row.amount)} ج.م دخلت في قيمة العقد`
          : status === 'rejected'
            ? `اترفض أمر التغيير رقم ${row.seq}، وشيلنا أثره من قيمة العقد`
            : `أمر التغيير رقم ${row.seq} رجع معلق`,
      );
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  async function remove(row: Variation) {
    setBusy(`del-${row.id}`);
    try {
      await deleteVariation(row.id);
      await onChanged(`اتحذف أمر التغيير رقم ${row.seq}`);
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <span className="hz-label">الأوامر</span>
      {rows.length === 0 && <p className="hz-hint">مفيش أوامر تغيير للمشروع ده لسه.</p>}
      {rows.length > 0 && (
        <div className="hz-cost-entries">
          {rows.map((row) => (
            <div className="hz-cost-entry" key={row.id}>
              <div className="hz-cost-entry-head">
                <span className="hz-cost-entry-label">أمر تغيير {row.seq} · {row.title}</span>
                <b dir="ltr">{signedText(row.amount)}</b>
              </div>
              <div className="hz-cost-entry-meta">
                <span className={`hz-var-state is-${row.status}`}>{STATUS_LABEL[row.status]}</span>
                <span dir="ltr">{row.issued_on}</span>
                {row.note && <span>{row.note}</span>}
                {row.decided_by_email && row.decided_at && <span>قرار: {row.decided_by_email} · {row.decided_at.slice(0, 10)}</span>}
              </div>
              <div className="hz-cost-entry-meta">
                {row.status !== 'approved' && (
                  <FileButton variant="primary" disabled={busy === `decide-${row.id}`} onClick={() => void decide(row, 'approved')}>اعتمد</FileButton>
                )}
                {row.status !== 'rejected' && (
                  <FileButton variant="secondary" disabled={busy === `decide-${row.id}`} onClick={() => void decide(row, 'rejected')}>ارفض</FileButton>
                )}
                {row.status !== 'pending' && (
                  <FileButton variant="ghost" disabled={busy === `decide-${row.id}`} onClick={() => void decide(row, 'pending')}>رجّعه معلق</FileButton>
                )}
                <FileButton variant="ghost" disabled={busy === `del-${row.id}`} onClick={() => void remove(row)}>حذف</FileButton>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="hz-hint">
        الاعتماد بيضيف سطر في تغييرات قيمة العقد، فالشاشة بتاعت التكلفة والمستخلصات بتشوفه على طول.
      </p>
    </div>
  );
}

function VariationForm({
  projectId,
  nextSeq,
  onChanged,
  busy,
  setBusy,
}: {
  projectId: string;
  nextSeq: number;
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [issuedOn, setIssuedOn] = useState(today());
  const [status, setStatus] = useState<VariationStatus>('pending');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  async function submit() {
    const value = parseAmount(amount);
    if (!title.trim()) { setMsg('اكتب بيان أمر التغيير'); return; }
    if (!value) { setMsg('اكتب مبلغ، موجب للزيادة أو سالب للخصم'); return; }
    setMsg('');
    setBusy('add-var');
    try {
      await addVariation({ projectId, amount: value, title, issuedOn, status, note });
      setTitle('');
      setAmount('');
      setNote('');
      await onChanged(`اتسجل أمر التغيير رقم ${nextSeq} بمبلغ ${signedText(value)} ج.م (${STATUS_LABEL[status]})`);
    } catch (problem: any) {
      setMsg(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <span className="hz-label">أمر تغيير جديد — رقم {nextSeq}</span>
      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">التاريخ</span>
          <input className="hz-input" dir="ltr" type="date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} />
        </label>
        <label className="hz-field">
          <span className="hz-label">الحالة</span>
          <select className="hz-input" value={status} onChange={(event) => setStatus(event.target.value as VariationStatus)}>
            <option value="pending">معلق</option>
            <option value="approved">معتمد</option>
          </select>
        </label>
        <label className="hz-field">
          <span className="hz-label">المبلغ (ج.م) — سالب للخصم</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" />
        </label>
      </div>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">البيان</span>
        <input className="hz-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="أعمال إضافية، تعديل تصميم، خصم متفق عليه..." />
      </label>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">ملاحظات (اختياري)</span>
        <input className="hz-input" value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      {msg && <p className="hz-note is-warn">{msg}</p>}
      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'add-var'} onClick={() => void submit()}>
          {busy === 'add-var' ? 'بيتسجل...' : `سجّل أمر التغيير رقم ${nextSeq}`}
        </FileButton>
      </div>
      <p className="hz-hint">
        الأمر المعلق بيتسجل ومش بيحرّك قيمة العقد. لو سجلته معتمد على طول، سطره بيتكتب في تغييرات قيمة العقد فورًا.
      </p>
    </div>
  );
}
