// سجل التدقيق والأسعار المقفولة — للمالك والمدير.
//
// القسم الأول: أسعار أصناف المخزن. الصنف اللي سعره مقفول مش بيتغير إلا من المالك،
// والقفل نفسه بيتسجل باسم اللي قفله ووقته. القسم التاني: سجل التدقيق — كل حركة
// على فلوس (مستخلص، مصنعية، مصروف، تغيير قيمة، أمر تغيير، سعر صنف) بتاريخها
// وباسم اللي عملها. الاتنين بيتكتبوا في قاعدة البيانات (0037).

import { useEffect, useState } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import { fetchAuditTrail, fetchLocks, lockPrice, setItemPrice, unlockPrice, type AuditEntry } from '../data/audit';
import { arError } from '../lib/errors';

function moneyText(value: number | null | undefined): string {
  const n = Number(value) || 0;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function whenText(iso: string): string {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}

const ENTITY_LABEL: Record<string, string> = {
  project_certificates: 'مستخلص',
  project_expenses: 'قيد مصنعية/مصروف',
  project_contract_changes: 'تغيير قيمة العقد',
  project_variations: 'أمر تغيير',
  warehouse_items: 'سعر صنف',
  price_locks: 'قفل سعر',
  projects: 'سعر المقايسة',
};

const ACTION_LABEL: Record<string, string> = {
  insert: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
};

interface LockRow {
  id: string;
  name: string;
  unit: string;
  price: number | null;
  locked: boolean;
  locked_by: string | null;
  locked_at: string | null;
}

export function AuditView({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [locks, setLocks] = useState<LockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  // the price field of each item: a price has to exist before it can be locked
  const [prices, setPrices] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [trail, lockMap] = await Promise.all([fetchAuditTrail(null, 200), fetchLocks()]);
      setEntries(trail);
      // the items and their stored prices come from the warehouse state the app
      // already has; the lock rows say which of them stopped moving
      const state = await readWarehouseItems();
      setPrices(Object.fromEntries(state.map((item) => [item.id, item.price === null ? '' : String(item.price)])));
      setLocks(
        state.map((item) => ({
          id: item.id,
          name: item.name,
          unit: item.unit,
          price: item.price,
          locked: Boolean(lockMap[item.id]),
          locked_by: lockMap[item.id]?.by || null,
          locked_at: lockMap[item.id]?.at || null,
        })),
      );
      setError('');
    } catch (problem: any) {
      setError(arError(problem));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function savePrice(row: LockRow) {
    const text = String(prices[row.id] || '').trim();
    const value = Number(text.replace(/[,٬\s]/g, ''));
    if (!text || !Number.isFinite(value) || value < 0) { setNote('اكتب سعر أكبر من صفر للصنف الأول'); return; }
    setBusy(row.id);
    try {
      await setItemPrice(row.id, value);
      await load();
      setNote(`اتحفظ سعر ${row.name}: ${moneyText(value)} ج.م`);
    } catch (problem: any) {
      setNote(arError(problem));
    }
    setBusy('');
  }

  async function toggle(row: LockRow) {
    setBusy(row.id);
    try {
      if (row.locked) {
        await unlockPrice(row.id);
        await load();
        setNote(`اتفتح قفل سعر ${row.name}`);
      } else {
        await lockPrice(row.id);
        await load();
        setNote(`اتقفل سعر ${row.name} على ${moneyText(row.price)} ج.م — تعديله بقى للمالك بس`);
      }
    } catch (problem: any) {
      setNote(arError(problem));
    }
    setBusy('');
  }

  if (loading) {
    return (
      <FileCard lang="ar" dir="rtl">
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">سجل التدقيق</span>
            <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
          </div>
          <p className="hz-hint">بيحمّل السجل...</p>
        </div>
      </FileCard>
    );
  }

  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">قفل الأسعار وسجل التدقيق</span>
            <span className="hz-owner-org">الأسعار المقفولة، وكل حركة على فلوس بتاريخها واسمها</span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>رجوع للحصر</FileButton>
        </div>

        {error && <p className="hz-note is-warn">{error}</p>}
        {note && <p className="hz-note">{note}</p>}

        <div className="hz-wh-form">
          <span className="hz-label">أسعار أصناف المخزن</span>
          {locks.length === 0 && <p className="hz-hint">مفيش أصناف في المخزن لسه.</p>}
          {locks.length > 0 && (
            <div className="hz-cost-entries">
              {locks.map((row) => (
                <div className="hz-cost-entry" key={row.id}>
                  <div className="hz-cost-entry-head">
                    <span className="hz-cost-entry-label">{row.name}</span>
                    <b dir="ltr">{row.price === null ? 'مش محدد' : moneyText(row.price)}</b>
                  </div>
                  <div className="hz-cost-entry-meta">
                    <span className={`hz-var-state ${row.locked ? 'is-approved' : 'is-pending'}`}>{row.locked ? 'مقفول' : 'مفتوح'}</span>
                    <span>{row.unit}</span>
                    {row.locked && row.locked_by && <span>قفله: {row.locked_by} · {whenText(row.locked_at || '')}</span>}
                  </div>
                  <div className="hz-fields">
                    <label className="hz-field">
                      <span className="hz-label">سعر الوحدة (ج.م)</span>
                      <input
                        className="hz-input"
                        dir="ltr"
                        inputMode="decimal"
                        disabled={row.locked}
                        value={prices[row.id] ?? ''}
                        onChange={(event) => setPrices((all) => ({ ...all, [row.id]: event.target.value }))}
                      />
                    </label>
                    {!row.locked && (
                      <FileButton variant="secondary" disabled={busy === row.id} onClick={() => void savePrice(row)}>احفظ السعر</FileButton>
                    )}
                    <FileButton variant={row.locked ? 'secondary' : 'primary'} disabled={busy === row.id} onClick={() => void toggle(row)}>
                      {row.locked ? 'افتح القفل' : 'اقفل السعر'}
                    </FileButton>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="hz-hint">
            الصنف اللي سعره مقفول: أي محاولة لتغيير سعره بترجع برسالة، والتعديل للمالك بس. وكل قفل وفتح بيتسجل في السجل تحت.
          </p>
        </div>

        <div className="hz-wh-form">
          <span className="hz-label">سجل التدقيق</span>
          {entries.length === 0 && <p className="hz-hint">مفيش حركات مسجلة لسه.</p>}
          {entries.length > 0 && (
            <div className="hz-cost-entries">
              {entries.map((row) => (
                <div className="hz-cost-entry" key={row.id}>
                  <div className="hz-cost-entry-head">
                    <span className="hz-cost-entry-label">{row.summary || ENTITY_LABEL[row.entity] || row.entity}</span>
                    <b>{ACTION_LABEL[row.action] || row.action}</b>
                  </div>
                  <div className="hz-cost-entry-meta">
                    <span>{ENTITY_LABEL[row.entity] || row.entity}</span>
                    {row.project && <span>{row.project}</span>}
                    {row.actor_email && <span>{row.actor_email}</span>}
                    <span dir="ltr">{whenText(row.at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="hz-hint">
            السجل بيتكتب من قاعدة البيانات نفسها مع أي إضافة أو حذف أو تعديل سعر، فمش بيعتمد على الشاشة إنها تفتكر.
          </p>
        </div>
      </div>
    </FileCard>
  );
}

// the items of the company's store, as the warehouse screen reads them
async function readWarehouseItems(): Promise<{ id: string; name: string; unit: string; price: number | null }[]> {
  const { supabase, isConfigured } = await import('../data/supabase');
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  const { data, error } = await supabase.rpc('warehouse_state', { p_limit: 1 });
  if (error) throw error;
  const items = (data && (data as any).items) || [];
  return items.map((item: any) => ({
    id: item.id,
    name: item.name,
    unit: item.unit,
    price: item.price === null || item.price === void 0 ? null : Number(item.price),
  }));
}
