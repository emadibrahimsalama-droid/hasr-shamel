// المستخلصات: what the project has earned, certificate by certificate.
//
// A مستخلص is issued for work done against the contract value, the previous
// certificates come off it, the consultant's deductions come off what is left,
// and the net is what he collects. Every figure is computed by the database when
// the certificate is saved (migration 0033); this screen shows the stored rows
// and prints one as the paper the consultant signs.

import { useEffect, useMemo, useState } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import { fetchProjectCost, type ProjectCost } from '../data/cost';
import {
  addCertificate,
  deleteCertificate,
  fetchCertificateOverview,
  fetchCertificates,
  type Certificate,
  type CertificateBook,
  type CertificateProjectRow,
} from '../data/certificates';
import { certificateFigures, certificateProblem, certifiedPercent } from '../lib/certificate';
import { fetchVariations } from '../data/variations';
import { arError } from '../lib/errors';

function moneyText(value: number | null | undefined): string {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function pctText(value: number | null | undefined): string {
  if (value === null || value === void 0) return '—';
  const n = Number(value) || 0;
  return `${n.toFixed(2)}%`;
}

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function todayLabel(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseAmount(text: string): number {
  const value = Number(String(text).replace(/[,٬\s]/g, '').replace('٫', '.'));
  return Number.isFinite(value) ? value : 0;
}

export function CertificatesView({ onClose }: { onClose: () => void }) {
  const [projects, setProjects] = useState<CertificateProjectRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [openId, setOpenId] = useState('');
  const [book, setBook] = useState<CertificateBook | null>(null);
  // أوامر التغيير المعتمدة: بتطبع في المستخلص لأنها بقت جزء من قيمة العقد
  const [variations, setVariations] = useState<{ seq: number; title: string; amount: number; issued_on: string }[]>([]);
  const [cost, setCost] = useState<ProjectCost | null>(null);
  const [busy, setBusy] = useState('');

  async function loadList() {
    try {
      setProjects(await fetchCertificateOverview());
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
      const detail = await fetchCertificates(id);
      setBook(detail);
      setError('');
    } catch (problem: any) {
      setBook(null);
      setError(arError(problem));
    }
    // the actual cost beside the certificates: a failed read leaves the line
    // off rather than printing a zero that reads like "it cost nothing"
    try {
      setCost(await fetchProjectCost(id));
    } catch (problem) {
      setCost(null);
    }
    try {
      const orders = await fetchVariations(id);
      setVariations(
        (orders.rows || [])
          .filter((row) => row.status === 'approved')
          .map((row) => ({ seq: row.seq, title: row.title, amount: Number(row.amount) || 0, issued_on: row.issued_on })),
      );
    } catch (problem) {
      setVariations([]);
    }
    setBusy('');
  }

  useEffect(() => {
    void loadList();
  }, []);

  function open(projectId: string) {
    setOpenId(projectId);
    setBook(null);
    setCost(null);
    setNote('');
    void loadOne(projectId);
  }

  async function afterChange(message: string) {
    setNote(message);
    if (openId) await loadOne(openId);
    await loadList();
  }

  if (loading) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">المستخلصات</span>
            <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
          </div>
          <p className="hz-hint">بيحمّل المستخلصات...</p>
        </div>
      </FileCard>
    );
  }

  if (openId && book) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <div>
              <span className="hz-owner-title">{book.project || 'المشروع'}</span>
              <span className="hz-owner-org">المستخلصات — المنفذ والمستحق والمخصومات</span>
            </div>
            <FileButton variant="ghost" onClick={() => { setOpenId(''); setBook(null); setCost(null); setNote(''); }}>رجوع للمشاريع</FileButton>
          </div>

          {error && <p className="hz-note is-warn">{error}</p>}
          {note && <p className="hz-note">{note}</p>}

          <CertificateSummary book={book} cost={cost} />

          <CertificateList book={book} variations={variations} onChanged={afterChange} busy={busy} setBusy={setBusy} />

          <CertificateForm
            book={book}
            contractValue={cost && cost.contract_value !== null ? Number(cost.contract_value) : null}
            onChanged={afterChange}
            busy={busy}
            setBusy={setBusy}
          />
        </div>
      </FileCard>
    );
  }

  if (openId && !book) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">المستخلصات</span>
            <FileButton variant="ghost" onClick={() => { setOpenId(''); setNote(''); }}>رجوع للمشاريع</FileButton>
          </div>
          {error && <p className="hz-note is-warn">{error}</p>}
          {!error && <p className="hz-hint">بيجيب مستخلصات المشروع...</p>}
        </div>
      </FileCard>
    );
  }

  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">المستخلصات</span>
            <span className="hz-owner-org">المنفذ من المقايسة، والمستحق، والمخصومات</span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
        </div>

        {error && <p className="hz-note is-warn">{error}</p>}
        {projects.length === 0 && <p className="hz-hint">مفيش مشاريع لسه.</p>}

        {projects.length > 0 && (
          <div className="hz-cost-table is-list">
            <div className="hz-cost-head">
              <span>المشروع</span>
              <span>سعر المقايسة</span>
              <span>المنفذ</span>
              <span>الصافي</span>
              <span>آخر مستخلص</span>
            </div>
            {projects.map((row) => (
              <button
                type="button"
                className="hz-cost-row is-link"
                key={row.id}
                onClick={() => open(row.id)}
              >
                <span className="hz-cost-cell is-name">{row.name}</span>
                <span className="hz-cost-cell">
                  <i className="hz-cost-lbl">سعر المقايسة</i>
                  <b dir="ltr">{row.contract_value === null || row.contract_value === void 0 ? 'مش محدد' : moneyText(row.contract_value)}</b>
                </span>
                <span className="hz-cost-cell"><i className="hz-cost-lbl">المنفذ</i><b dir="ltr">{moneyText(row.executed_total)}</b></span>
                <span className="hz-cost-cell"><i className="hz-cost-lbl">الصافي</i><b dir="ltr">{moneyText(row.net_total)}</b></span>
                <span className="hz-cost-cell">
                  <i className="hz-cost-lbl">آخر مستخلص</i>
                  <b dir="ltr">{row.count > 0 ? `#${row.last_seq} · ${row.last_on}` : '—'}</b>
                </span>
              </button>
            ))}
          </div>
        )}
        <p className="hz-hint">
          المنفذ = قيمة الأعمال اللي المستخلصات اعتمدتها. الصافي = اللي بعد خصومات الاستشاري. القيم بتتحسب في قاعدة البيانات وقت الحفظ وبتفضل زي ما اتعملت.
        </p>
      </div>
    </FileCard>
  );
}

function CertificateSummary({ book, cost }: { book: CertificateBook; cost: ProjectCost | null }) {
  // سعر المقايسة هو اللي بيتقاس عليه المستخلص: القيمة الحالية للعقد (الأساسية +
  // التغييرات)، مش الحصر التقديري
  const contract = cost && cost.contract_value !== null ? Number(cost.contract_value) || 0 : 0;
  const executed = Number(book.executed_total) || 0;
  const percent = certifiedPercent(executed, contract);
  const remaining = contract - executed;
  const net = Number(book.net_total) || 0;
  const actual = cost ? Number(cost.actual) || 0 : null;
  return (
    <>
      <div className="hz-wh-summary">
        <div className="hz-wh-stat">
          <span>سعر المقايسة</span>
          <b dir="ltr">{contract > 0 ? moneyText(contract) : 'مش محدد'}</b>
        </div>
        <div className="hz-wh-stat">
          <span>المنفذ من المستخلصات</span>
          <b dir="ltr">{moneyText(executed)}</b>
        </div>
        <div className="hz-wh-stat">
          <span>صافي المستخلصات</span>
          <b dir="ltr">{moneyText(net)}</b>
        </div>
        <div className="hz-wh-stat">
          <span>عدد المستخلصات</span>
          <b dir="ltr">{book.count}</b>
        </div>
      </div>

      <div className="hz-wh-figures">
        <span>نسبة المنفذ: <b dir="ltr">{contract > 0 ? pctText(percent) : '—'}</b></span>
        <span>المتبقي غير المنفذ: <b dir="ltr">{contract > 0 ? moneyText(remaining) : '—'}</b></span>
        <span>إجمالي الخصومات: <b dir="ltr">{moneyText(book.deductions_total)}</b></span>
        {book.last && <span>آخر مستخلص: <b dir="ltr">#{book.last.seq} · {book.last.issued_on}</b></span>}
        {actual !== null && (
          <span>الفعلي المسجل (تكلفة): <b dir="ltr">{moneyText(actual)}</b></span>
        )}
        {actual !== null && (
          <span>الصافي − الفعلي: <b dir="ltr">{moneyText(net - actual)}</b></span>
        )}
      </div>
      {actual !== null && (
        <p className="hz-hint">
          السطرين الأخيرين للمقارنة عندك: صافي المستخلصات إيراد، والفعلي تكلفة مسجلة (مواد من المخزن + مصنعية + مصاريف). الفرق مش بيطبع على المستخلص.
        </p>
      )}
      {contract <= 0 && (
        <p className="hz-note is-warn">
          المشروع مالوش سعر مقايسة محدد، ومفيش مستخلص ينفع يتعمل من غيره. حدد سعر المقايسة من شاشة «التكلفة الفعلية» الأول.
        </p>
      )}
    </>
  );
}

function CertificateList({
  book,
  variations,
  onChanged,
  busy,
  setBusy,
}: {
  book: CertificateBook;
  variations: { seq: number; title: string; amount: number; issued_on: string }[];
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  const rows = book.rows || [];

  async function print(row: Certificate) {
    setBusy(`pdf-${row.id}`);
    try {
      const { buildCertificatePdf } = await import('../lib/certificatePdf');
      const { saveBlob } = await import('../lib/report');
      const blob = await buildCertificatePdf({
        project: book.project,
        seq: row.seq,
        issuedOn: row.issued_on,
        otherLabel: row.other_label,
        note: row.note,
        author: row.created_by_email || '',
        variations,
        dateLabel: todayLabel(),
        figures: {
          contract: Number(row.contract_value) || 0,
          progress: Number(row.progress_pct) || 0,
          executed: Number(row.executed) || 0,
          previous: Number(row.previous) || 0,
          current: Number(row.current_value) || 0,
          retentionPct: Number(row.retention_pct) || 0,
          retention: Number(row.retention) || 0,
          advance: Number(row.advance_deduction) || 0,
          penalty: Number(row.penalty) || 0,
          other: Number(row.other_deduction) || 0,
          deductions: Number(row.deductions) || 0,
          net: Number(row.net) || 0,
        },
      });
      const ok = await saveBlob(blob, `mostashal-${row.seq}-${row.issued_on}.pdf`);
      await onChanged(ok ? 'ملف المستخلص جاهز، دوره في التنزيلات.' : 'المتصفح منع التحميل من هنا.');
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  async function remove(row: Certificate) {
    setBusy(`del-${row.id}`);
    try {
      await deleteCertificate(row.id);
      await onChanged(`اتحذف المستخلص رقم ${row.seq}. الأرقام اللي بعده اتعادت على المستخلصات الباقية.`);
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <span className="hz-label">المستخلصات المحفوظة</span>
      {rows.length === 0 && <p className="hz-hint">مفيش مستخلصات للمشروع ده لسه. اعمل أول واحد من تحت.</p>}
      {rows.length > 0 && (
        <div className="hz-cost-entries">
          {rows.map((row) => (
            <div className="hz-cost-entry" key={row.id}>
              <div className="hz-cost-entry-head">
                <span className="hz-cost-entry-label">مستخلص رقم {row.seq} · {row.issued_on}</span>
                <b dir="ltr">{moneyText(row.net)}</b>
              </div>
              <div className="hz-cost-entry-meta">
                <span>نسبة {pctText(row.progress_pct)}</span>
                <span>المنفذ {moneyText(row.executed)}</span>
                <span>السابق {moneyText(row.previous)}</span>
                <span>الجاري {moneyText(row.current_value)}</span>
                <span>الخصومات {moneyText(row.deductions)}</span>
              </div>
              {row.note && <div className="hz-cost-entry-meta"><span>{row.note}</span></div>}
              <div className="hz-cost-entry-meta">
                <FileButton variant="secondary" disabled={busy === `pdf-${row.id}`} onClick={() => void print(row)}>
                  {busy === `pdf-${row.id}` ? 'بيجهز...' : 'PDF'}
                </FileButton>
                <FileButton variant="ghost" disabled={busy === `del-${row.id}`} onClick={() => void remove(row)}>حذف</FileButton>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="hz-hint">
        المستخلص المحفوظ بيدخل في «السابق» للمستخلص اللي بعده. مفيش تعديل على مستخلص اتحفظ: امسحه واعمله من جديد لو فيه غلط.
      </p>
    </div>
  );
}

function CertificateForm({
  book,
  contractValue,
  onChanged,
  busy,
  setBusy,
}: {
  book: CertificateBook;
  contractValue: number | null;
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  const [progress, setProgress] = useState('');
  const [issuedOn, setIssuedOn] = useState(today());
  const [retentionPct, setRetentionPct] = useState('');
  const [advance, setAdvance] = useState('');
  const [penalty, setPenalty] = useState('');
  const [other, setOther] = useState('');
  const [otherLabel, setOtherLabel] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  const figures = useMemo(
    () =>
      certificateFigures({
        contract: Number(contractValue) || 0,
        progress: parseAmount(progress),
        previous: Number(book.executed_total) || 0,
        retentionPct: parseAmount(retentionPct),
        advance: parseAmount(advance),
        penalty: parseAmount(penalty),
        other: parseAmount(other),
      }),
    [contractValue, progress, book.executed_total, retentionPct, advance, penalty, other]
  );

  const problem = certificateProblem(figures);
  const nextSeq = (Number(book.last?.seq) || 0) + 1;
  // مفيش سعر مقايسة = مفيش مستخلص: النسبة لوحدها مش بتقول فلوس
  const noContract = !(Number(contractValue) > 0);

  async function submit() {
    if (noContract) { setMsg('مفيش سعر مقايسة للمشروع، فمش ينفع أعمل مستخلص. حدده من شاشة «التكلفة الفعلية».'); return; }
    const check = certificateProblem(figures);
    if (check) { setMsg(check); return; }
    setMsg('');
    setBusy('add-cert');
    try {
      await addCertificate({
        projectId: book.project_id,
        progress: figures.progress,
        issuedOn,
        contract: figures.contract,
        retentionPct: figures.retentionPct,
        advance: figures.advance,
        penalty: figures.penalty,
        other: figures.other,
        otherLabel,
        note,
      });
      setProgress('');
      setRetentionPct('');
      setAdvance('');
      setPenalty('');
      setOther('');
      setOtherLabel('');
      setNote('');
      await onChanged(`اتحفظ المستخلص رقم ${nextSeq} بصافي ${moneyText(figures.net)} ج.م`);
    } catch (problem2: any) {
      setMsg(arError(problem2));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <span className="hz-label">مستخلص جديد — رقم {nextSeq}</span>

      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">نسبة الإنجاز %</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={progress} onChange={(event) => setProgress(event.target.value)} placeholder="35" />
        </label>
        <label className="hz-field">
          <span className="hz-label">التاريخ</span>
          <input className="hz-input" dir="ltr" type="date" value={issuedOn} onChange={(event) => setIssuedOn(event.target.value)} />
        </label>
      </div>

      <div className="hz-wh-figures">
        <span>سعر المقايسة: <b dir="ltr">{noContract ? 'مش محدد' : moneyText(Number(contractValue))}</b></span>
      </div>

      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">محتجز %</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={retentionPct} onChange={(event) => setRetentionPct(event.target.value)} placeholder="0" />
        </label>
        <label className="hz-field">
          <span className="hz-label">خصم دفعة مقدمة (ج.م)</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={advance} onChange={(event) => setAdvance(event.target.value)} placeholder="0" />
        </label>
        <label className="hz-field">
          <span className="hz-label">غرامات تأخير (ج.م)</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={penalty} onChange={(event) => setPenalty(event.target.value)} placeholder="0" />
        </label>
        <label className="hz-field">
          <span className="hz-label">خصومات أخرى (ج.م)</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={other} onChange={(event) => setOther(event.target.value)} placeholder="0" />
        </label>
      </div>

      {figures.other > 0 && (
        <label className="hz-field hz-field-wide">
          <span className="hz-label">الخصومات الأخرى عن إيه؟</span>
          <input className="hz-input" value={otherLabel} onChange={(event) => setOtherLabel(event.target.value)} placeholder="كهرباء الموقع، عمالة إضافية، ..." />
        </label>
      )}

      <label className="hz-field hz-field-wide">
        <span className="hz-label">ملاحظات (اختياري)</span>
        <input className="hz-input" value={note} onChange={(event) => setNote(event.target.value)} />
      </label>

      <div className="hz-wh-figures">
        <span>المنفذ حتى تاريخه: <b dir="ltr">{moneyText(figures.executed)}</b></span>
        <span>السابق: <b dir="ltr">{moneyText(figures.previous)}</b></span>
        <span>الجاري: <b dir="ltr">{moneyText(figures.current)}</b></span>
        <span>الخصومات: <b dir="ltr">{moneyText(figures.deductions)}</b></span>
        <span>الصافي: <b dir="ltr">{moneyText(figures.net)}</b></span>
      </div>

      {msg && <p className="hz-note is-warn">{msg}</p>}
      {!msg && problem && progress.trim() !== '' && <p className="hz-note is-warn">{problem}</p>}

      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'add-cert' || Boolean(problem) || noContract} onClick={() => void submit()}>
          {busy === 'add-cert' ? 'بيتحفظ...' : `احفظ المستخلص رقم ${nextSeq}`}
        </FileButton>
      </div>
      {noContract && (
        <p className="hz-note is-warn">
          مفيش سعر مقايسة محدد للمشروع، فمش ينفع أعمل مستخلص. حدده من شاشة «التكلفة الفعلية» الأول، وبعدها ارجع هنا.
        </p>
      )}
      <p className="hz-hint">
        سعر المقايسة بيتاخد من المشروع (القيمة الأساسية + تغييراتها)، ومش بيتكتب هنا. المستخلص بيتحفظ بتاريخه ورقمه، وبيظهر في القائمة وملخصه في شاشة التكلفة. نسبة الإنجاز لازم تكون أكبر من أو تساوي اللي اعتمدته قبل كده.
      </p>
    </div>
  );
}
