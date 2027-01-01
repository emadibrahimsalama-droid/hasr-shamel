// سعر المقايسة والتكلفة الفعلية والربح، لكل مشروع.
//
// سعر المقايسة هو اللي بيدخله هو: السعر المتفق عليه مع العميل. التكلفة الفعلية
// هي اللي حصل بالفعل: مواد خرجت من المخزن للمشروع بسعر الدفعة اللي خرجت منها،
// ومصنعية مسجلة، ومصاريف مسجلة. الفرق بينهم هو ربح المشروع.
//
// المقايسة التقديرية (الحصر) بتفضل معروضة كمرجع بس، ومنفصلة عن الربح: هي تقدير
// البرنامج، مش سعر البيع. الأرقام كلها بتتحسب في قاعدة البيانات (0032 و0033)
// عشان الشاشة متبقاش بتحسب فلوس بنفسها.

import { useEffect, useMemo, useState } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import {
  addContractChange,
  addProjectExpense,
  deleteContractChange,
  deleteProjectExpense,
  fetchContractChanges,
  fetchProjectCost,
  fetchProjectCosts,
  loadProjectExpenses,
  setContractBase,
  CHANGE_KINDS,
  type ContractBook,
  type ProjectCost,
  type ProjectCostRow,
  type ProjectExpense,
} from '../data/cost';
import { fetchCertificates, type CertificateBook } from '../data/certificates';
import { arError } from '../lib/errors';

function moneyText(value: number | null | undefined): string {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function qtyText(value: number): string {
  const n = Number(value) || 0;
  return (Math.round(n * 1000) / 1000).toLocaleString('en-US', { maximumFractionDigits: 3 });
}

function signedText(value: number | null | undefined): string {
  if (value === null || value === void 0) return '—';
  const n = Number(value) || 0;
  return `${n > 0 ? '+' : ''}${moneyText(n)}`;
}

function pctText(value: number | null | undefined): string {
  if (value === null || value === void 0) return '—';
  return `${Number(value) > 0 ? '+' : ''}${Number(value).toFixed(2)}%`;
}

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function parseAmount(text: string): number | null {
  const clean = String(text).replace(/[,٬\s]/g, '').replace('٫', '.');
  if (!clean.trim()) return null;
  const value = Number(clean);
  return Number.isFinite(value) ? value : null;
}

export function CostView({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<ProjectCostRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [openId, setOpenId] = useState('');
  const [cost, setCost] = useState<ProjectCost | null>(null);
  const [expenses, setExpenses] = useState<ProjectExpense[]>([]);
  const [contract, setContract] = useState<ContractBook | null>(null);
  // the certificates summary rides along: a project with no certificates yet is
  // a normal state, and a database without the migration must not take the
  // cost screen down with it
  const [certs, setCerts] = useState<CertificateBook | null>(null);
  const [certsError, setCertsError] = useState('');

  async function loadList() {
    try {
      const list = await fetchProjectCosts();
      setRows(list);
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
      const [detail, spent] = await Promise.all([fetchProjectCost(id), loadProjectExpenses(id)]);
      setCost(detail);
      setExpenses(spent);
      setError('');
      try {
        setContract(await fetchContractChanges(id));
      } catch (problem) {
        setContract(null);
      }
      try {
        setCerts(await fetchCertificates(id));
        setCertsError('');
      } catch (problem: any) {
        setCerts(null);
        setCertsError(arError(problem));
      }
    } catch (problem: any) {
      setCost(null);
      setExpenses([]);
      setContract(null);
      setCerts(null);
      setError(arError(problem));
    }
    setBusy('');
  }

  useEffect(() => {
    void loadList();
  }, []);

  function open(projectId: string) {
    setOpenId(projectId);
    setNote('');
    setCost(null);
    setExpenses([]);
    setContract(null);
    setCerts(null);
    setCertsError('');
    void loadOne(projectId);
  }

  async function afterChange(message: string) {
    setNote(message);
    if (openId) await loadOne(openId);
    await loadList();
  }

  const current = useMemo(() => rows.find((row) => row.id === openId) || null, [rows, openId]);

  if (loading) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">سعر المقايسة والتكلفة الفعلية</span>
            <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
          </div>
          <p className="hz-hint">بيحمّل التكاليف...</p>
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
              <span className="hz-owner-title">{current ? current.name : 'المشروع'}</span>
              <span className="hz-owner-org">سعر المقايسة، التكلفة الفعلية، والربح</span>
            </div>
            <FileButton variant="ghost" onClick={() => { setOpenId(''); setCost(null); setNote(''); }}>رجوع للمشاريع</FileButton>
          </div>

          {error && <p className="hz-note is-warn">{error}</p>}
          {note && <p className="hz-note">{note}</p>}
          {busy === 'open' && <p className="hz-hint">بيجيب أرقام المشروع...</p>}

          {cost && (
            <>
              <div className="hz-wh-summary">
                <div className="hz-wh-stat">
                  <span>سعر المقايسة</span>
                  <b dir="ltr">{cost.contract_value === null ? 'مش محدد' : moneyText(cost.contract_value)}</b>
                </div>
                <div className="hz-wh-stat">
                  <span>التكلفة الفعلية</span>
                  <b dir="ltr">{moneyText(cost.actual)}</b>
                </div>
                <div className={`hz-wh-stat ${(cost.profit ?? 0) < 0 ? 'is-low' : ''}`}>
                  <span>الربح</span>
                  <b dir="ltr">{cost.profit === null ? '—' : signedText(cost.profit)}</b>
                </div>
                <div className={`hz-wh-stat ${(cost.profit ?? 0) < 0 ? 'is-low' : ''}`}>
                  <span>نسبة الربح من المقايسة</span>
                  <b dir="ltr">{pctText(cost.profit_pct)}</b>
                </div>
              </div>

              {cost.contract_value === null && (
                <p className="hz-note is-warn">
                  سعر المقايسة مش محدد، فمفيش ربح بيتحسب. اكتب السعر المتفق عليه مع العميل في الخانة تحت.
                </p>
              )}
              {cost.profit !== null && cost.profit < 0 && (
                <p className="hz-note is-warn">
                  المشروع خاسر لحد دلوقتي: الفعلي أكبر من سعر المقايسة بـ {moneyText(Math.abs(cost.profit))} ج.م.
                </p>
              )}

              {cost.contract_base !== null && (
                <div className="hz-wh-figures">
                  <span>قيمة العقد الأساسية: <b dir="ltr">{moneyText(cost.contract_base)}</b></span>
                  <span>تغييرات القيمة: <b dir="ltr">{signedText(cost.contract_changes)}</b></span>
                  <span>القيمة الحالية: <b dir="ltr">{moneyText(cost.contract_value)}</b></span>
                </div>
              )}

              <div className="hz-wh-figures">
                <span>مواد من المخزن: <b dir="ltr">{moneyText(cost.material)}</b></span>
                <span>مصنعية مسجلة: <b dir="ltr">{moneyText(cost.labour)}</b></span>
                <span>مصاريف مسجلة: <b dir="ltr">{moneyText(cost.expenses)}</b></span>
              </div>

              {cost.unpriced_issues > 0 && (
                <p className="hz-note is-warn">
                  في {cost.unpriced_issues} صرف مواد من غير سعر (لا سعر فاتورة ولا سعر محفوظ للصنف)، محسوبين بصفر في الفعلي. حدّد سعر الصنف أو سعر الفاتورة من المخازن.
                </p>
              )}
              {cost.unlinked_issues > 0 && (
                <p className="hz-note is-warn">
                  في {cost.unlinked_issues} صرف في المخزن من غير مشروع، مش محسوب في الفعلي. لو يخص المشروع ده، اربطه من المخازن.
                </p>
              )}

              <ContractBlock
                projectId={openId}
                cost={cost}
                book={contract}
                onChanged={afterChange}
                busy={busy}
                setBusy={setBusy}
              />

              {/* الحصر التقديري: مرجع، مش سعر البيع */}
              <div className="hz-wh-form is-ref">
                <span className="hz-label">المقايسة التقديرية (الحصر) — مرجع</span>
                <div className="hz-wh-figures">
                  <span>إجمالي الحصر: <b dir="ltr">{moneyText(cost.takeoff)}</b></span>
                  <span>الفعلي − الحصر: <b dir="ltr">{signedText(cost.difference)}</b></span>
                  <span>النسبة: <b dir="ltr">{pctText(cost.percent)}</b></span>
                </div>
                <p className="hz-hint">
                  ده تقدير البرنامج لبنود الحصر، مش سعر البيع. الربح بيتحسب على سعر المقايسة اللي فوق، والحصر هنا للمراجعة بس.
                </p>
              </div>

              <div className="hz-cost-table is-items">
                <div className="hz-cost-head">
                  <span>الصنف</span>
                  <span>الكمية</span>
                  <span>التكلفة</span>
                </div>
                {cost.items.length === 0 && <p className="hz-hint">مفيش مواد اتصرفت للمشروع ده لسه.</p>}
                {cost.items.map((row) => (
                  <div className="hz-cost-row" key={`${row.item}-${row.unit}`}>
                    <span>{row.item}</span>
                    <span dir="ltr">{qtyText(row.qty)} {row.unit}</span>
                    <span dir="ltr">{moneyText(row.cost)}</span>
                  </div>
                ))}
              </div>

              <div className="hz-wh-form">
                <span className="hz-label">المستخلصات</span>
                {certsError && <p className="hz-note is-warn">{certsError}</p>}
                {certs && (
                  <>
                    <div className="hz-wh-figures">
                      <span>عدد المستخلصات: <b dir="ltr">{certs.count}</b></span>
                      <span>المنفذ من المستخلصات: <b dir="ltr">{moneyText(certs.executed_total)}</b></span>
                      <span>صافي المستخلصات: <b dir="ltr">{moneyText(certs.net_total)}</b></span>
                      <span>الخصومات: <b dir="ltr">{moneyText(certs.deductions_total)}</b></span>
                      {certs.last && <span>آخر مستخلص: <b dir="ltr">#{certs.last.seq} · {certs.last.issued_on}</b></span>}
                    </div>
                    <p className="hz-hint">
                      {certs.count > 0
                        ? `المستخلصات دي صافيها ${moneyText(certs.net_total)} ج.م، والمنفذ ${moneyText(certs.executed_total)}. التفاصيل والطباعة من زرار «المستخلصات» فوق.`
                        : 'مفيش مستخلصات للمشروع ده لسه. اعملها من زرار «المستخلصات» فوق.'}
                    </p>
                  </>
                )}
              </div>

              <ExpenseBlock
                projectId={openId}
                expenses={expenses}
                onChanged={afterChange}
                busy={busy}
                setBusy={setBusy}
              />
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
            <span className="hz-owner-title">سعر المقايسة والتكلفة الفعلية</span>
            <span className="hz-owner-org">الربح = سعر المقايسة − التكلفة الفعلية</span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
        </div>

        {error && <p className="hz-note is-warn">{error}</p>}
        {rows.length === 0 && <p className="hz-hint">مفيش مشاريع لسه.</p>}

        {rows.length > 0 && (
          <div className="hz-cost-table is-list">
            <div className="hz-cost-head">
              <span>المشروع</span>
              <span>سعر المقايسة</span>
              <span>التكلفة الفعلية</span>
              <span>الربح</span>
              <span>النسبة</span>
            </div>
            {rows.map((row) => {
              const loss = row.profit !== null && Number(row.profit) < 0;
              return (
                <button
                  type="button"
                  className={`hz-cost-row is-link ${loss ? 'is-over' : ''}`}
                  key={row.id}
                  onClick={() => open(row.id)}
                >
                  <span className="hz-cost-cell is-name">{row.name}</span>
                  <span className="hz-cost-cell">
                    <i className="hz-cost-lbl">سعر المقايسة</i>
                    <b dir="ltr">{row.contract_value === null ? 'مش محدد' : moneyText(row.contract_value)}</b>
                  </span>
                  <span className="hz-cost-cell"><i className="hz-cost-lbl">التكلفة الفعلية</i><b dir="ltr">{moneyText(row.actual)}</b></span>
                  <span className="hz-cost-cell"><i className="hz-cost-lbl">الربح</i><b dir="ltr">{row.profit === null ? '—' : signedText(row.profit)}</b></span>
                  <span className="hz-cost-cell"><i className="hz-cost-lbl">النسبة</i><b dir="ltr">{pctText(row.profit_pct)}</b></span>
                </button>
              );
            })}
          </div>
        )}
        <p className="hz-hint">
          سعر المقايسة هو اللي بتدخله لكل مشروع. التكلفة الفعلية = مواد خرجت من المخزن للمشروع بسعر الدفعة اللي خرجت منها + المصنعية المسجلة + المصاريف المسجلة.
          والفرق بينهم ربح المشروع. لو السعر مش محدد، مفيش ربح بيتحسب.
        </p>
      </div>
    </FileCard>
  );
}

function ContractBlock({
  projectId,
  cost,
  book,
  onChanged,
  busy,
  setBusy,
}: {
  projectId: string;
  cost: ProjectCost;
  book: ContractBook | null;
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  // القيمة الأساسية اللي بيدخلها هو، وتحتها التغييرات: كل سطر بتاريخه وبيانه
  // ومبلغه الموجب أو السالب. القيمة الحالية = الأساسية + مجموع التغييرات، وهي
  // اللي بيتحسب عليها الربح.
  const [baseText, setBaseText] = useState(cost.contract_base === null ? '' : String(cost.contract_base));
  const [msg, setMsg] = useState('');
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<'variation' | 'certificate' | 'other'>('variation');
  const [changedOn, setChangedOn] = useState(today());
  const [changeNote, setChangeNote] = useState('');
  const [changeMsg, setChangeMsg] = useState('');

  useEffect(() => {
    setBaseText(cost.contract_base === null ? '' : String(cost.contract_base));
  }, [cost.contract_base]);

  async function saveBase() {
    const parsed = parseAmount(baseText);
    if (parsed !== null && parsed < 0) { setMsg('سعر المقايسة مش ينفع يكون بالسالب'); return; }
    setMsg('');
    setBusy('contract');
    try {
      await setContractBase(projectId, parsed);
      await onChanged(parsed === null ? 'اتشال سعر المقايسة: مفيش ربح هيتحسب لحد ما تحدد سعر' : `اتحفظت القيمة الأساسية: ${moneyText(parsed)} ج.م`);
    } catch (problem: any) {
      setMsg(arError(problem));
    }
    setBusy('');
  }

  async function addChange() {
    const value = parseAmount(amount);
    if (value === null || value === 0) { setChangeMsg('اكتب مبلغ التغيير، موجب للزيادة أو سالب للخصم'); return; }
    if (!label.trim()) { setChangeMsg('اكتب البيان: التغيير ده عن إيه'); return; }
    setChangeMsg('');
    setBusy('change');
    try {
      await addContractChange({ projectId, amount: value, kind, label, changedOn, note: changeNote });
      setAmount('');
      setLabel('');
      setChangeNote('');
      await onChanged(`اتسجل تغيير في قيمة العقد بمبلغ ${signedText(value)} ج.م`);
    } catch (problem: any) {
      setChangeMsg(arError(problem));
    }
    setBusy('');
  }

  async function removeChange(id: string) {
    setBusy('change-del');
    try {
      await deleteContractChange(id);
      await onChanged('اتحذف التغيير');
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  const rows = book?.rows || [];

  return (
    <div className="hz-wh-form">
      <span className="hz-label">سعر المقايسة — القيمة الأساسية</span>
      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">القيمة الأساسية (ج.م)</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={baseText} onChange={(event) => setBaseText(event.target.value)} placeholder="0.00" />
        </label>
      </div>
      {msg && <p className="hz-note is-warn">{msg}</p>}
      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'contract'} onClick={() => void saveBase()}>
          {busy === 'contract' ? 'بيتحفظ...' : 'احفظ القيمة الأساسية'}
        </FileButton>
      </div>

      <span className="hz-label">تغييرات قيمة العقد</span>
      {rows.length === 0 && <p className="hz-hint">مفيش تغييرات على قيمة العقد. أي أمر تغيير أو تعديل بيتسجل هنا.</p>}
      {rows.length > 0 && (
        <div className="hz-cost-entries">
          {rows.map((row) => (
            <div className="hz-cost-entry" key={row.id}>
              <div className="hz-cost-entry-head">
                <span className="hz-cost-entry-label">{row.label}</span>
                <b dir="ltr">{signedText(row.amount)}</b>
              </div>
              <div className="hz-cost-entry-meta">
                <span>{(CHANGE_KINDS.find((item) => item.id === row.kind) || CHANGE_KINDS[2]).label}</span>
                <span dir="ltr">{row.changed_on}</span>
                {row.note && <span>{row.note}</span>}
                <FileButton variant="ghost" disabled={busy === 'change-del'} onClick={() => void removeChange(row.id)}>حذف</FileButton>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">التاريخ</span>
          <input className="hz-input" dir="ltr" type="date" value={changedOn} onChange={(event) => setChangedOn(event.target.value)} />
        </label>
        <label className="hz-field">
          <span className="hz-label">النوع</span>
          <select className="hz-input" value={kind} onChange={(event) => setKind(event.target.value as 'variation' | 'certificate' | 'other')}>
            {CHANGE_KINDS.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="hz-field">
          <span className="hz-label">المبلغ (ج.م) — سالب للخصم</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" />
        </label>
      </div>
      <div className="hz-fields">
        <label className="hz-field hz-field-wide">
          <span className="hz-label">البيان</span>
          <input className="hz-input" value={label} onChange={(event) => setLabel(event.target.value)} placeholder="أعمال إضافية، خصم متفق عليه، ..." />
        </label>
        <label className="hz-field hz-field-wide">
          <span className="hz-label">ملاحظات (اختياري)</span>
          <input className="hz-input" value={changeNote} onChange={(event) => setChangeNote(event.target.value)} />
        </label>
      </div>
      {changeMsg && <p className="hz-note is-warn">{changeMsg}</p>}
      <div className="hz-result-actions">
        <FileButton variant="secondary" disabled={busy === 'change'} onClick={() => void addChange()}>
          {busy === 'change' ? 'بيتسجل...' : 'أضف التغيير'}
        </FileButton>
      </div>

      {book && (
        <div className="hz-wh-figures">
          <span>الأساسية: <b dir="ltr">{book.base === null ? 'مش محدد' : moneyText(book.base)}</b></span>
          <span>التغييرات: <b dir="ltr">{signedText(book.changes_total)}</b></span>
          <span>القيمة الحالية: <b dir="ltr">{book.current === null ? 'مش محدد' : moneyText(book.current)}</b></span>
        </div>
      )}
      <p className="hz-hint">
        القيمة الحالية = الأساسية + مجموع التغييرات، والربح بيتحسب عليها. أوامر التغيير المعتمدة (البند الجاي) هتضيف سطور هنا لوحدها.
      </p>
    </div>
  );
}

function ExpenseBlock({
  projectId,
  expenses,
  onChanged,
  busy,
  setBusy,
}: {
  projectId: string;
  expenses: ProjectExpense[];
  onChanged: (message: string) => Promise<void>;
  busy: string;
  setBusy: (value: string) => void;
}) {
  // قيد واحد بسيط: التاريخ، البيان، المدفوع له، والمبلغ. المصنعية والمصروف
  // الاتنين بيتسجلوا كده، والفرق بس في اسم النوع اللي بيظهر في التقرير.
  const [kind, setKind] = useState<'labour' | 'expense'>('labour');
  const [label, setLabel] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [amount, setAmount] = useState('');
  const [spentOn, setSpentOn] = useState(today());
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  async function submit() {
    const value = Number(String(amount).replace(',', '.'));
    if (!label.trim()) { setMsg('اكتب البيان: القيد ده عن إيه'); return; }
    if (!Number.isFinite(value) || value <= 0) { setMsg('اكتب مبلغ أكبر من صفر'); return; }
    setMsg('');
    setBusy('add');
    try {
      await addProjectExpense({
        projectId,
        kind,
        label,
        paidTo,
        amount: value,
        spentOn,
        note,
      });
      setLabel('');
      setPaidTo('');
      setAmount('');
      setNote('');
      await onChanged(`اتسجل ${kind === 'labour' ? 'مصنعية' : 'مصروف'} بمبلغ ${moneyText(value)} ج.م`);
    } catch (problem: any) {
      setMsg(arError(problem));
    }
    setBusy('');
  }

  async function remove(row: ProjectExpense) {
    setBusy('del');
    try {
      await deleteProjectExpense(row.id);
      await onChanged('اتحذف القيد');
    } catch (problem: any) {
      await onChanged(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <span className="hz-label">مصنعية ومصاريف المشروع</span>

      <div className="hz-cost-entries">
        {expenses.length === 0 && <p className="hz-hint">مفيش قيود مسجلة للمشروع ده.</p>}
        {expenses.map((row) => (
          <div className="hz-cost-entry" key={row.id}>
            <div className="hz-cost-entry-head">
              <span className="hz-cost-entry-label">{row.label}{row.note ? ` · ${row.note}` : ''}</span>
              <b dir="ltr">{moneyText(row.amount)}</b>
            </div>
            <div className="hz-cost-entry-meta">
              <span>{row.kind === 'labour' ? 'مصنعية' : 'مصروف'}</span>
              {row.paid_to && <span>مدفوع له: {row.paid_to}</span>}
              <span dir="ltr">{row.spent_on}</span>
              <FileButton variant="ghost" disabled={busy === 'del'} onClick={() => void remove(row)}>حذف</FileButton>
            </div>
          </div>
        ))}
      </div>

      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">النوع</span>
          <select className="hz-input" value={kind} onChange={(event) => setKind(event.target.value as 'labour' | 'expense')}>
            <option value="labour">مصنعية</option>
            <option value="expense">مصروف</option>
          </select>
        </label>
        <label className="hz-field">
          <span className="hz-label">التاريخ</span>
          <input className="hz-input" dir="ltr" type="date" value={spentOn} onChange={(event) => setSpentOn(event.target.value)} />
        </label>
      </div>

      <div className="hz-fields">
        <label className="hz-field hz-field-wide">
          <span className="hz-label">{kind === 'labour' ? 'البيان (العمل اللي اتعمل)' : 'البيان (المصروف)'}</span>
          <input className="hz-input" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={kind === 'labour' ? 'نجارة الدور الأول، محارة الواجهة، ...' : 'نقل، إيجار معدات، ...'} />
        </label>
        <label className="hz-field">
          <span className="hz-label">المدفوع له (اختياري)</span>
          <input className="hz-input" value={paidTo} onChange={(event) => setPaidTo(event.target.value)} placeholder="اسم المقاول أو الشركة" />
        </label>
        <label className="hz-field">
          <span className="hz-label">المبلغ (ج.م)</span>
          <input className="hz-input" inputMode="decimal" dir="ltr" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
      </div>

      <label className="hz-field hz-field-wide">
        <span className="hz-label">ملاحظات (اختياري)</span>
        <input className="hz-input" value={note} onChange={(event) => setNote(event.target.value)} />
      </label>

      {msg && <p className="hz-note is-warn">{msg}</p>}

      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'add'} onClick={() => void submit()}>
          {busy === 'add' ? 'بيتحفظ...' : 'سجّل القيد'}
        </FileButton>
      </div>
      <p className="hz-hint">
        القيد بيتسجل باسمك ووقته، ويدخل في التكلفة الفعلية للمشروع. الحذف متاح للي سجّله أو للمدير.
      </p>
    </div>
  );
}
