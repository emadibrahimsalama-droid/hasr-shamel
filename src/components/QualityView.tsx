// قسم الجودة: طلبات الفحص بين مهندس الموقع والاستشاري.
//
// One screen for both sides of the same request. The engineer raises it, sends
// it, answers «محتاج تعديل» with a corrected round, and reads the decision; the
// consultant opens it, answers with files and text, decides, and can close it
// with a reason. Nothing here shows a price or a quantity: the screen has no
// money in it, and the database refuses a consultant the tables that do.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import { arError } from '../lib/errors';
import { BRAND } from '../brand';
import {
  DECISION_LABEL,
  STATUS_LABEL,
  addConsultant,
  closeRequest,
  createRequest,
  decideRequest,
  fetchConsultants,
  fetchNotices,
  fetchQuality,
  fileLink,
  markNoticesRead,
  removeConsultant,
  resubmitRequest,
  sendRequest,
  uploadRequestFiles,
  myOrgId,
  type QcConsultant,
  type QcDecision,
  type QcFile,
  type QcNotice,
  type QcRequest,
  type QcState,
  type QcStatus,
} from '../data/quality';
import { buildQualityReportPdf, reportRow } from '../lib/qualityPdf';
import '../styles/quality.css';

const STATUS_ORDER: QcStatus[] = ['new', 'review', 'needs_edit', 'accepted', 'rejected', 'closed'];

const EVENT_LABEL: Record<string, string> = {
  created: 'اتفتح الطلب',
  submitted: 'اتبعت للاستشاري',
  resubmitted: 'اتعاد إرساله بعد التعديل',
  replied: 'رد الاستشاري',
  notes: 'ملاحظة',
  closed: 'الاستشاري قفل الطلب',
  file: 'رفع ملفات',
  consultant_added: 'اتضاف استشاري',
  consultant_removed: 'اتشال استشاري',
};

function when(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso).slice(0, 16).replace('T', ' ');
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function day(iso: string | null | undefined): string {
  return iso ? when(iso).slice(0, 10) : '';
}

function Shell({ bare, children }: { bare?: boolean; children: ReactNode }) {
  if (bare) return <div className="hz-qc-bare" dir="rtl">{children}</div>;
  return <FileCard lang="ar" dir="rtl">{children}</FileCard>;
}

// a request carries notes either from the engineer who raised it or from the
// consultant's decision, and the list says so without opening it
function hasNotes(row: QcRequest): boolean {
  return Boolean((row.notes && row.notes.trim()) || (row.last_decision_note && row.last_decision_note.trim()));
}

function StatusChip({ status }: { status: QcStatus }) {
  return <span className={`hz-qc-state is-${status}`}>{STATUS_LABEL[status] || status}</span>;
}

function todayIso(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function QualityView({ onClose, consultantOnly, bare }: { onClose?: () => void; consultantOnly?: boolean; bare?: boolean }) {
  const [state, setState] = useState<QcState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [tab, setTab] = useState<'list' | 'report' | 'team'>('list');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | QcStatus>('');
  const [openId, setOpenId] = useState('');
  const [creating, setCreating] = useState(false);
  const [notices, setNotices] = useState<QcNotice[]>([]);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const next = await fetchQuality();
      setState(next);
      setError('');
    } catch (problem: any) {
      setError(arError(problem));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadNotices = useCallback(async () => {
    try {
      setNotices(await fetchNotices(60));
    } catch {
      /* a failed notice read must not blank the section */
    }
  }, []);

  useEffect(() => {
    void load();
    void loadNotices();
  }, [load, loadNotices]);

  const isConsultant = consultantOnly || Boolean(state?.is_consultant);
  const unread = notices.filter((row) => !row.read_at).length;

  const requests = state?.requests || [];
  const projects = state?.projects || [];

  const filtered = useMemo(() => {
    return requests.filter((row) => {
      if (projectFilter && row.project_id !== projectFilter) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      return true;
    });
  }, [requests, projectFilter, statusFilter]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    requests.forEach((row) => {
      if (projectFilter && row.project_id !== projectFilter) return;
      map[row.status] = (map[row.status] || 0) + 1;
    });
    return map;
  }, [requests, projectFilter]);

  const open = requests.find((row) => row.id === openId) || null;

  async function refreshAll(message?: string) {
    await load();
    await loadNotices();
    if (message) setNote(message);
  }

  async function openNotices() {
    setNoticesOpen(true);
    await loadNotices();
  }

  async function readAll() {
    try {
      await markNoticesRead();
      await loadNotices();
    } catch (problem: any) {
      setError(arError(problem));
    }
  }

  if (loading) {
    return (
      <Shell bare={bare}>
        <div className="hz-owner">
          <div className="hz-owner-head">
            <span className="hz-owner-title">الجودة</span>
            {onClose && <FileButton variant="ghost" onClick={onClose}>رجوع</FileButton>}
          </div>
          <p className="hz-hint">بيحمّل طلبات الفحص...</p>
        </div>
      </Shell>
    );
  }

  // ------------------------------------------------------------ one request
  if (open) {
    return (
      <Shell bare={bare}>
        <div className="hz-owner">
          <div className="hz-owner-head">
            <div>
              <span className="hz-owner-title">طلب فحص {open.seq}</span>
              <span className="hz-owner-org">{open.project_name || ''} · الإصدار {open.version}</span>
            </div>
            <FileButton variant="ghost" onClick={() => { setOpenId(''); setNote(''); }}>رجوع للطلبات</FileButton>
          </div>
          {error && <p className="hz-note is-warn">{error}</p>}
          {note && <p className="hz-note">{note}</p>}
          <RequestDetail
            request={open}
            isConsultant={isConsultant}
            projects={projects}
            busy={busy}
            setBusy={setBusy}
            onChanged={refreshAll}
            onError={(message) => setError(message)}
          />
        </div>
      </Shell>
    );
  }

  // ---------------------------------------------------------------- create
  if (creating) {
    return (
      <Shell bare={bare}>
        <div className="hz-owner">
          <div className="hz-owner-head">
            <div>
              <span className="hz-owner-title">طلب فحص جديد</span>
              <span className="hz-owner-org">العنوان والعنصر والوصف والملفات</span>
            </div>
            <FileButton variant="ghost" onClick={() => setCreating(false)}>إلغاء</FileButton>
          </div>
          {error && <p className="hz-note is-warn">{error}</p>}
          <RequestForm
            projects={projects}
            defaultProject={projectFilter}
            busy={busy}
            setBusy={setBusy}
            onError={(message) => setError(message)}
            onDone={async (message) => {
              setCreating(false);
              await refreshAll(message);
            }}
          />
        </div>
      </Shell>
    );
  }

  return (
    <Shell bare={bare}>
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">الجودة</span>
            <span className="hz-owner-org">
              {isConsultant ? 'طلبات الفحص اللي انت استشاري عليها' : 'طلبات الفحص بين الموقع والاستشاري'}
            </span>
          </div>
          <div className="hz-qc-head-actions">
            <button type="button" className="hz-qc-bell" onClick={() => void openNotices()} aria-label="الإشعارات">
              الإشعارات
              {unread > 0 && <span className="hz-qc-badge">{unread}</span>}
            </button>
            {onClose && <FileButton variant="ghost" onClick={onClose}>رجوع</FileButton>}
          </div>
        </div>

        {error && <p className="hz-note is-warn">{error}</p>}
        {note && <p className="hz-note">{note}</p>}

        <div className="hz-tabs" role="tablist" aria-label="الجودة">
          <button type="button" role="tab" aria-selected={tab === 'list'} className={tab === 'list' ? 'hz-tab is-on' : 'hz-tab'} onClick={() => setTab('list')}>
            الطلبات
            {requests.length > 0 && <span className="hz-tab-count">{requests.length}</span>}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'report'} className={tab === 'report' ? 'hz-tab is-on' : 'hz-tab'} onClick={() => setTab('report')}>
            التقرير
          </button>
          {!isConsultant && (
            <button type="button" role="tab" aria-selected={tab === 'team'} className={tab === 'team' ? 'hz-tab is-on' : 'hz-tab'} onClick={() => setTab('team')}>
              الاستشاريون
            </button>
          )}
        </div>

        {tab === 'list' && (
          <>
            <div className="hz-qc-filters">
              <select className="hz-input" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} aria-label="المشروع">
                <option value="">كل المشاريع</option>
                {projects.map((project) => (
                  <option value={project.id} key={project.id}>{project.name}</option>
                ))}
              </select>
            </div>
            <div className="hz-qc-chips">
              <button type="button" className={statusFilter === '' ? 'hz-qc-chip is-on' : 'hz-qc-chip'} onClick={() => setStatusFilter('')}>
                الكل <b>{requests.filter((row) => !projectFilter || row.project_id === projectFilter).length}</b>
              </button>
              {STATUS_ORDER.map((status) => (
                <button type="button" key={status} className={statusFilter === status ? 'hz-qc-chip is-on' : 'hz-qc-chip'} onClick={() => setStatusFilter(status)}>
                  {STATUS_LABEL[status]} <b>{counts[status] || 0}</b>
                </button>
              ))}
            </div>

            {!isConsultant && (
              <div className="hz-result-actions">
                <FileButton variant="primary" onClick={() => { setCreating(true); setError(''); }}>طلب فحص جديد</FileButton>
              </div>
            )}

            {filtered.length === 0 && (
              <p className="hz-hint">
                {requests.length === 0
                  ? isConsultant
                    ? 'مفيش طلبات فحص عليك لسه. أول ما المهندس يبعت طلب هتلاقيه هنا.'
                    : 'مفيش طلبات فحص لسه. ابدأ بطلب جديد.'
                  : 'مفيش طلبات بالفلتر ده.'}
              </p>
            )}

            <div className="hz-qc-list">
              {filtered.map((row) => (
                <button type="button" className="hz-qc-card" key={row.id} onClick={() => { setOpenId(row.id); setNote(''); setError(''); }}>
                  <div className="hz-qc-card-top">
                    <span className="hz-qc-seq">طلب {row.seq}</span>
                    <span className="hz-qc-card-tags">
                      {hasNotes(row) && <span className="hz-qc-notes-tag">ملاحظات</span>}
                      <StatusChip status={row.status} />
                    </span>
                  </div>
                  <div className="hz-qc-card-title">{row.title}</div>
                  <div className="hz-qc-card-meta">
                    <span>{row.project_name || ''}</span>
                    {row.element && <span>{row.element}</span>}
                  </div>
                  <div className="hz-qc-card-meta">
                    <span>{row.created_by_name || ''}</span>
                    <span dir="ltr">{day(row.created_at)}</span>
                    <span>{row.files.length} ملف</span>
                    {row.version > 1 && <span>إصدار {row.version}</span>}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {tab === 'report' && (
          <ReportTab
            projects={projects}
            requests={requests}
            projectFilter={projectFilter}
            setProjectFilter={setProjectFilter}
          />
        )}

        {tab === 'team' && !isConsultant && (
          <TeamTab projects={projects} projectFilter={projectFilter} setProjectFilter={setProjectFilter} />
        )}
      </div>

      {noticesOpen && (
        <div className="hz-qc-sheet" role="dialog" aria-label="الإشعارات">
          <div className="hz-qc-sheet-scrim" onClick={() => setNoticesOpen(false)} />
          <div className="hz-qc-sheet-body">
            <div className="hz-finance-head">
              <span className="hz-finance-title">الإشعارات</span>
              <div className="hz-qc-head-actions">
                {unread > 0 && (
                  <button type="button" className="hz-finance-close" onClick={() => void readAll()}>تعليم الكل كمقروء</button>
                )}
                <button type="button" className="hz-finance-close" onClick={() => setNoticesOpen(false)}>إغلاق</button>
              </div>
            </div>
            {notices.length === 0 && <p className="hz-hint">مفيش إشعارات لسه.</p>}
            <div className="hz-qc-notices">
              {notices.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className={row.read_at ? 'hz-qc-notice' : 'hz-qc-notice is-unread'}
                  onClick={async () => {
                    try {
                      if (!row.read_at) await markNoticesRead([row.id]);
                    } catch { /* reading it is not worth an error */ }
                    setNoticesOpen(false);
                    await loadNotices();
                    if (row.request_id) {
                      setTab('list');
                      setOpenId(row.request_id);
                    }
                    await load();
                  }}
                >
                  <span className="hz-qc-notice-title">{row.title}</span>
                  <span className="hz-qc-notice-body">{row.body || ''}</span>
                  <span className="hz-qc-notice-meta">
                    <span>{row.project_name || ''}</span>
                    <span dir="ltr">{when(row.created_at)}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------- new request
function RequestForm({
  projects,
  defaultProject,
  busy,
  setBusy,
  onError,
  onDone,
}: {
  projects: { id: string; name: string }[];
  defaultProject: string;
  busy: string;
  setBusy: (value: string) => void;
  onError: (message: string) => void;
  onDone: (message: string) => Promise<void>;
}) {
  const [projectId, setProjectId] = useState(defaultProject || (projects[0]?.id || ''));
  const [title, setTitle] = useState('');
  const [element, setElement] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [send, setSend] = useState(true);
  const picker = useRef<HTMLInputElement | null>(null);

  async function submit() {
    if (!projectId) { onError('اختار المشروع الأول.'); return; }
    if (!title.trim()) { onError('اكتب عنوان الطلب.'); return; }
    if (send && files.length === 0) { onError('ارفع صورة أو ملف واحد على الأقل قبل الإرسال.'); return; }
    setBusy('create');
    try {
      const orgId = await myOrgId();
      const made = await createRequest({ projectId, title: title.trim(), element, description, notes });
      if (files.length) {
        await uploadRequestFiles({ requestId: made.id, projectId, orgId }, files);
      }
      if (send) await sendRequest(made.id);
      await onDone(send ? `اتفتح طلب فحص ${made.seq} واتبعت للاستشاري.` : `اتحفظ طلب فحص ${made.seq} كمسودة، مش اتبعت لسه.`);
    } catch (problem: any) {
      onError(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <label className="hz-field hz-field-wide">
        <span className="hz-label">المشروع</span>
        <select className="hz-input" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>{project.name}</option>
          ))}
        </select>
      </label>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">عنوان الطلب</span>
        <input className="hz-input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="صب خرسانة سقف الدور الأول — بلوكة A" />
      </label>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">العنصر أو الموقع</span>
        <input className="hz-input" value={element} onChange={(event) => setElement(event.target.value)} placeholder="الدور الأول — محور 3 إلى 7" />
      </label>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">الوصف</span>
        <textarea className="hz-input hz-qc-textarea" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="اكتب اللي عايز الاستشاري يفحصه: العنصر، المرحلة، واللي اتنفذ." />
      </label>
      <label className="hz-field hz-field-wide">
        <span className="hz-label">ملاحظات</span>
        <textarea className="hz-input hz-qc-textarea" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="أي ملاحظة تخص الطلب نفسه: حاجة ناقصة، ميعاد، أو شرط في التنفيذ." />
      </label>

      <div className="hz-qc-upload">
        <FileButton variant="secondary" onClick={() => picker.current?.click()}>أضف صور أو PDF</FileButton>
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          multiple
          hidden
          onChange={(event) => {
            const picked = Array.from(event.target.files || []);
            setFiles((current) => [...current, ...picked]);
            event.target.value = '';
          }}
        />
        {files.length === 0 && <span className="hz-hint">JPG أو PNG أو PDF — أكتر من ملف مسموح.</span>}
        {files.length > 0 && (
          <ul className="hz-qc-picked">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                <span>{file.name}</span>
                <button type="button" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}>شيل</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="hz-owner-check">
        <input type="checkbox" checked={send} onChange={(event) => setSend(event.target.checked)} />
        ابعته للاستشاري على طول بعد الحفظ
      </label>

      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'create'} onClick={() => void submit()}>
          {busy === 'create' ? 'بيتحفظ...' : send ? 'احفظ وابعت للفحص' : 'احفظ كمسودة'}
        </FileButton>
      </div>
      <p className="hz-hint">
        الصور بتتضغط على الجهاز قبل الرفع، وكل ملف بيفضل بإصداره ومين رفعه وامتى. المسودة مش بتوصل للاستشاري غير لما تبعت.
      </p>
    </div>
  );
}

// -------------------------------------------------------------- one request
function RequestDetail({
  request,
  isConsultant,
  projects,
  busy,
  setBusy,
  onChanged,
  onError,
}: {
  request: QcRequest;
  isConsultant: boolean;
  projects: { id: string; name: string }[];
  busy: string;
  setBusy: (value: string) => void;
  onChanged: (message?: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [reason, setReason] = useState('');
  const [closing, setClosing] = useState(false);
  const picker = useRef<HTMLInputElement | null>(null);

  const closed = request.status === 'closed';
  const canEngineerUpload = !isConsultant && (request.status === 'new' || request.status === 'needs_edit');
  const canConsultantAct = isConsultant && request.status === 'review';
  const canClose = isConsultant && !closed;

  const rounds = useMemo(() => {
    const map = new Map<number, QcFile[]>();
    request.files.forEach((file) => {
      const list = map.get(file.version) || [];
      list.push(file);
      map.set(file.version, list);
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [request.files]);

  async function upload(): Promise<boolean> {
    if (!files.length) return true;
    setBusy('upload');
    try {
      const orgId = await myOrgId();
      const count = await uploadRequestFiles({ requestId: request.id, projectId: request.project_id, orgId }, files);
      setFiles([]);
      await onChanged(`اترفع ${count} ملف.`);
      return true;
    } catch (problem: any) {
      onError(arError(problem));
      return false;
    } finally {
      setBusy('');
    }
  }

  async function act(kind: 'send' | 'resubmit' | 'accept' | 'accept_notes' | 'reject' | 'close') {
    // the checks come before `busy` is set: a refused action must leave every
    // button usable, not lock the form on a message nobody can clear
    if (kind === 'close' && !reason.trim()) {
      onError('اكتب سبب الإغلاق.');
      return;
    }
    if ((kind === 'accept_notes' || kind === 'reject') && !note.trim() && !files.length) {
      onError('اكتب ملاحظاتك أو ارفع ملف قبل القرار.');
      return;
    }
    setBusy(kind);
    onError('');
    try {
      if (kind === 'send') {
        const ok = await upload();
        if (!ok) return;
        await sendRequest(request.id);
        await onChanged('اتبعت للاستشاري.');
      } else if (kind === 'resubmit') {
        const ok = await upload();
        if (!ok) return;
        await resubmitRequest(request.id, note);
        setNote('');
        await onChanged('اتبعت تاني للاستشاري بعد التعديل.');
      } else if (kind === 'close') {
        await closeRequest(request.id, reason.trim());
        setReason('');
        setClosing(false);
        await onChanged('اتقفل الطلب، وبقى في السجل للقراءة بس.');
      } else {
        const decision = kind as QcDecision;
        const ok = await upload();
        if (!ok) return;
        await decideRequest(request.id, decision, note);
        setNote('');
        await onChanged(`اتسجل القرار: ${DECISION_LABEL[decision]}.`);
      }
    } catch (problem: any) {
      onError(arError(problem));
    }
    setBusy('');
  }

  return (
    <>
      <div className="hz-qc-detail-head">
        <StatusChip status={request.status} />
        <span className="hz-qc-detail-title">{request.title}</span>
      </div>
      <div className="hz-qc-detail-meta">
        <span>{request.project_name || ''}</span>
        {request.element && <span>{request.element}</span>}
        <span>{request.created_by_name || ''}</span>
        <span dir="ltr">{when(request.created_at)}</span>
      </div>
      {request.description && <p className="hz-qc-desc">{request.description}</p>}
      {request.notes && request.notes.trim() && (
        <div className="hz-qc-callout is-notes">
          <b>ملاحظات</b>
          <span>{request.notes}</span>
          <span className="hz-qc-callout-meta">ملاحظة {request.created_by_name || ''} · {when(request.created_at)}</span>
        </div>
      )}

      {request.status === 'needs_edit' && request.last_decision_note && (
        <div className="hz-qc-callout">
          <b>ملاحظات الاستشاري</b>
          <span>{request.last_decision_note}</span>
          <span className="hz-qc-callout-meta">{request.last_decision_by_name || ''} · {when(request.last_decision_at)}</span>
        </div>
      )}
      {request.status === 'rejected' && request.last_decision_note && (
        <div className="hz-qc-callout is-bad">
          <b>سبب الرفض</b>
          <span>{request.last_decision_note}</span>
          <span className="hz-qc-callout-meta">{request.last_decision_by_name || ''} · {when(request.last_decision_at)}</span>
        </div>
      )}
      {closed && (
        <div className="hz-qc-callout is-closed">
          <b>الطلب مقفول — قراءة بس</b>
          <span>{request.closed_reason || ''}</span>
          <span className="hz-qc-callout-meta">{request.closed_by_name || ''} · {when(request.closed_at)}</span>
        </div>
      )}

      <div className="hz-qc-rounds">
        {rounds.length === 0 && <p className="hz-hint">مفيش ملفات على الطلب ده لسه.</p>}
        {rounds.map(([version, list]) => (
          <div className="hz-qc-round" key={version}>
            <div className="hz-qc-round-head">
              <span>الإصدار {version}</span>
              <span className="hz-qc-round-count">{list.length} ملف</span>
            </div>
            <div className="hz-qc-files">
              {list.map((file) => (
                <FileTile key={file.id} file={file} />
              ))}
            </div>
            <div className="hz-qc-round-meta">
              {Array.from(new Set(list.map((file) => `${file.uploaded_by_name || ''} · ${when(file.created_at)}`))).join(' — ')}
            </div>
          </div>
        ))}
      </div>

      {canEngineerUpload && (
        <div className="hz-wh-form">
          <span className="hz-label">{request.status === 'needs_edit' ? `ملفات مصححة — الإصدار ${request.version + 1}` : 'ملفات الطلب'}</span>
          <div className="hz-qc-upload">
            <FileButton variant="secondary" onClick={() => picker.current?.click()}>أضف صور أو PDF</FileButton>
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              multiple
              hidden
              onChange={(event) => {
                const picked = Array.from(event.target.files || []);
                setFiles((current) => [...current, ...picked]);
                event.target.value = '';
              }}
            />
            {files.length > 0 && (
              <ul className="hz-qc-picked">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    <span>{file.name}</span>
                    <button type="button" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}>شيل</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {request.status === 'needs_edit' && (
            <label className="hz-field hz-field-wide">
              <span className="hz-label">كلمة مع الإرسال (اختياري)</span>
              <input className="hz-input" value={note} onChange={(event) => setNote(event.target.value)} placeholder="اتصلحت كل الملاحظات" />
            </label>
          )}
          <div className="hz-result-actions">
            <FileButton variant="primary" disabled={Boolean(busy)} onClick={() => void act(request.status === 'needs_edit' ? 'resubmit' : 'send')}>
              {busy ? 'بيبعت...' : request.status === 'needs_edit' ? 'ابعت تاني للفحص' : 'ابعت للاستشاري'}
            </FileButton>
          </div>
        </div>
      )}

      {canConsultantAct && (
        <div className="hz-wh-form">
          <span className="hz-label">ردك وقرارك</span>
          <label className="hz-field hz-field-wide">
            <span className="hz-label">ملاحظات الاستشاري</span>
            <textarea className="hz-input hz-qc-textarea" rows={4} value={note} onChange={(event) => setNote(event.target.value)} placeholder="اكتب ملاحظاتك على التنفيذ. لازم تكتبها لو القرار «مقبول بملاحظات» أو «مرفوض»." />
          </label>
          <div className="hz-qc-upload">
            <FileButton variant="secondary" onClick={() => picker.current?.click()}>أضف ملف الرد</FileButton>
            <input
              ref={picker}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              multiple
              hidden
              onChange={(event) => {
                const picked = Array.from(event.target.files || []);
                setFiles((current) => [...current, ...picked]);
                event.target.value = '';
              }}
            />
            {files.length > 0 && (
              <ul className="hz-qc-picked">
                {files.map((file, index) => (
                  <li key={`${file.name}-${index}`}>
                    <span>{file.name}</span>
                    <button type="button" onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}>شيل</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="hz-qc-decisions">
            <FileButton variant="primary" disabled={Boolean(busy)} onClick={() => void act('accept')}>مقبول</FileButton>
            <FileButton variant="secondary" disabled={Boolean(busy)} onClick={() => void act('accept_notes')}>مقبول بملاحظات</FileButton>
            <FileButton variant="ghost" disabled={Boolean(busy)} onClick={() => void act('reject')}>مرفوض</FileButton>
          </div>
          <p className="hz-hint">
            «مقبول بملاحظات» بيرجع الطلب للمهندس بحالة «محتاج تعديل» مع ملاحظاتك، ويفضل كده لحد ما يتقبل.
          </p>
        </div>
      )}

      {canClose && (
        <div className="hz-wh-form">
          {closing ? (
            <>
              <span className="hz-label">سبب الإغلاق</span>
              <label className="hz-field hz-field-wide">
                <textarea className="hz-input hz-qc-textarea" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="مثال: الطلب أخد وقت أكتر من اللازم." />
              </label>
              <div className="hz-qc-decisions">
                <FileButton variant="primary" disabled={Boolean(busy)} onClick={() => void act('close')}>اقفل الطلب</FileButton>
                <FileButton variant="ghost" onClick={() => setClosing(false)}>إلغاء</FileButton>
              </div>
            </>
          ) : (
            <FileButton variant="ghost" onClick={() => setClosing(true)}>اقفل الطلب بسبب مكتوب</FileButton>
          )}
          <p className="hz-hint">الطلب المقفول بيفضل في السجل للقراءة بس، ومفيش رفع أو قرار عليه بعد كده.</p>
        </div>
      )}

      <div className="hz-wh-form">
        <span className="hz-label">السجل</span>
        <div className="hz-qc-timeline">
          {request.events.map((event) => (
            <div className="hz-qc-event" key={event.id}>
              <span className="hz-qc-event-kind">{EVENT_LABEL[event.kind] || event.kind}</span>
              {event.note && <span className="hz-qc-event-note">{event.note}</span>}
              <span className="hz-qc-event-meta">
                {event.actor_name || ''} · <span dir="ltr">{when(event.created_at)}</span>
                {event.status_from && event.status_to && event.status_from !== event.status_to && (
                  <> · {(STATUS_LABEL as any)[event.status_from] || event.status_from} ← {(STATUS_LABEL as any)[event.status_to] || event.status_to}</>
                )}
              </span>
            </div>
          ))}
          {request.events.length === 0 && <p className="hz-hint">مفيش حركة مسجلة.</p>}
        </div>
      </div>
    </>
  );
}

// -------------------------------------------------------------------- a file
function FileTile({ file }: { file: QcFile }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const image = String(file.mime_type || '').startsWith('image/');

  useEffect(() => {
    let alive = true;
    if (!image) return;
    fileLink(file.thumb_path || file.path)
      .then((url) => { if (alive) setSrc(url); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [file.path, file.thumb_path, image]);

  async function openFile() {
    try {
      const url = await fileLink(file.path);
      if (url) window.open(url, '_blank', 'noopener');
    } catch {
      setFailed(true);
    }
  }

  return (
    <button type="button" className="hz-qc-file" onClick={() => void openFile()}>
      {image && src ? (
        <img src={src} alt={file.file_name} loading="lazy" />
      ) : (
        <span className="hz-qc-file-fallback">{image ? (failed ? 'صورة' : '...') : 'PDF'}</span>
      )}
      <span className="hz-qc-file-name">{file.file_name}</span>
    </button>
  );
}

// ------------------------------------------------------------------ report
function ReportTab({
  projects,
  requests,
  projectFilter,
  setProjectFilter,
}: {
  projects: { id: string; name: string }[];
  requests: QcRequest[];
  projectFilter: string;
  setProjectFilter: (value: string) => void;
}) {
  const [status, setStatus] = useState<'' | QcStatus>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const projectName = projects.find((row) => row.id === projectFilter)?.name || 'كل المشاريع';

  const people = useMemo(() => {
    const set = new Set<string>();
    requests.forEach((row) => { if (row.last_decision_by_name) set.add(row.last_decision_by_name); });
    return Array.from(set).sort();
  }, [requests]);

  const rows = useMemo(() => {
    return requests.filter((row) => {
      if (projectFilter && row.project_id !== projectFilter) return false;
      if (status && row.status !== status) return false;
      if (who && row.last_decision_by_name !== who) return false;
      if (from && day(row.created_at) < from) return false;
      if (to && day(row.created_at) > to) return false;
      return true;
    });
  }, [requests, projectFilter, status, who, from, to]);

  async function exportPdf() {
    setBusy('pdf');
    setMsg('');
    try {
      const parts = [];
      if (status) parts.push(`الحالة: ${STATUS_LABEL[status]}`);
      if (who) parts.push(`الاستشاري: ${who}`);
      if (from || to) parts.push(`من ${from || 'البداية'} إلى ${to || 'النهاية'}`);
      const blob = await buildQualityReportPdf({
        project: projectName,
        rows: rows.map(reportRow),
        filterText: parts.length ? parts.join(' · ') : 'كل الطلبات',
        author: BRAND.owner,
        dateLabel: todayIso(),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `طلبات-الفحص-${todayIso()}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMsg('اتصدّر التقرير PDF.');
    } catch (problem: any) {
      setMsg(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <div className="hz-qc-filters">
        <select className="hz-input" value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} aria-label="المشروع">
          <option value="">كل المشاريع</option>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>{project.name}</option>
          ))}
        </select>
        <select className="hz-input" value={status} onChange={(event) => setStatus(event.target.value as any)} aria-label="الحالة">
          <option value="">كل الحالات</option>
          {STATUS_ORDER.map((key) => (
            <option value={key} key={key}>{STATUS_LABEL[key]}</option>
          ))}
        </select>
      </div>
      <div className="hz-qc-filters">
        <select className="hz-input" value={who} onChange={(event) => setWho(event.target.value)} aria-label="الاستشاري">
          <option value="">كل الاستشاريين</option>
          {people.map((name) => (
            <option value={name} key={name}>{name}</option>
          ))}
        </select>
      </div>
      <div className="hz-fields">
        <label className="hz-field">
          <span className="hz-label">من تاريخ</span>
          <input className="hz-input" type="date" dir="ltr" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label className="hz-field">
          <span className="hz-label">إلى تاريخ</span>
          <input className="hz-input" type="date" dir="ltr" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
      </div>

      <div className="hz-wh-summary">
        <div className="hz-wh-stat">
          <span>طلبات في التقرير</span>
          <b dir="ltr">{rows.length}</b>
        </div>
        <div className="hz-wh-stat">
          <span>مفتوحة (تحت الفحص / تعديل)</span>
          <b dir="ltr">{rows.filter((row) => row.status === 'review' || row.status === 'needs_edit').length}</b>
        </div>
      </div>

      <div className="hz-qc-report">
        <div className="hz-qc-report-head">
          <span>م</span>
          <span>الطلب</span>
          <span>الحالة</span>
          <span>الاستشاري</span>
          <span>التاريخ</span>
          <span>الملاحظات</span>
        </div>
        {rows.map((row) => (
          <div className="hz-qc-report-row" key={row.id}>
            <span className="hz-qc-report-seq" dir="ltr">{row.seq}</span>
            <span className="hz-qc-report-main">
              <b>{row.title}</b>
              <em>{row.project_name || ''}{row.element ? ` · ${row.element}` : ''}</em>
            </span>
            <span className="hz-qc-report-status"><StatusChip status={row.status} /></span>
            <span className="hz-qc-report-consultant">{row.last_decision_by_name || '—'}</span>
            <span className="hz-qc-report-date" dir="ltr">{day(row.created_at)}</span>
            <span className="hz-qc-report-notes">
              {row.notes && row.notes.trim() && <span>{row.notes}</span>}
              {row.last_decision_note && row.last_decision_note.trim() && <em>{row.last_decision_note}</em>}
              {!hasNotes(row) && <span className="hz-qc-muted">—</span>}
            </span>
          </div>
        ))}
        {rows.length === 0 && <p className="hz-hint">مفيش طلبات بالفلتر ده.</p>}
      </div>

      {msg && <p className="hz-note">{msg}</p>}
      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'pdf' || rows.length === 0} onClick={() => void exportPdf()}>
          {busy === 'pdf' ? 'بيتصدّر...' : 'تصدير PDF'}
        </FileButton>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- team
function TeamTab({
  projects,
  projectFilter,
  setProjectFilter,
}: {
  projects: { id: string; name: string }[];
  projectFilter: string;
  setProjectFilter: (value: string) => void;
}) {
  const [rows, setRows] = useState<QcConsultant[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const projectId = projectFilter || projects[0]?.id || '';

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setRows(await fetchConsultants(projectId));
    } catch (problem: any) {
      setError(arError(problem));
    }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  async function add() {
    if (!projectId) { setError('اختار المشروع الأول.'); return; }
    if (!email.trim()) { setError('اكتب إيميل الاستشاري.'); return; }
    setBusy('add');
    setError('');
    setMsg('');
    try {
      const made = await addConsultant(projectId, email);
      setEmail('');
      setMsg(made.joined ? `اتضاف ${made.email} بصفة استشاري على المشروع، وحسابه موجود.` : `اتضاف ${made.email} بصفة استشاري. أول ما يعمل حساب بنفس الإيميل هيلاقي المشروع.`);
      await load();
    } catch (problem: any) {
      setError(arError(problem));
    }
    setBusy('');
  }

  async function remove(row: QcConsultant) {
    setBusy(row.id);
    setError('');
    try {
      await removeConsultant(row.id);
      setMsg(`اتشال ${row.email} من المشروع.`);
      await load();
    } catch (problem: any) {
      setError(arError(problem));
    }
    setBusy('');
  }

  return (
    <div className="hz-wh-form">
      <label className="hz-field hz-field-wide">
        <span className="hz-label">المشروع</span>
        <select className="hz-input" value={projectId} onChange={(event) => setProjectFilter(event.target.value)}>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>{project.name}</option>
          ))}
        </select>
      </label>

      {error && <p className="hz-note is-warn">{error}</p>}
      {msg && <p className="hz-note">{msg}</p>}

      <div className="hz-qc-team">
        {rows.length === 0 && <p className="hz-hint">مفيش استشاريين على المشروع ده لسه.</p>}
        {rows.map((row) => (
          <div className="hz-qc-team-row" key={row.id}>
            <div className="hz-qc-team-main">
              <span className="hz-qc-team-mail">
                {row.email}
                <span className="hz-qc-role">استشاري</span>
              </span>
              <span className="hz-qc-team-meta">
                {row.joined ? 'الحساب مربوط' : 'مستني يعمل حساب بنفس الإيميل'}
                {row.added_by_name ? ` · ضافه ${row.added_by_name}` : ''}
                {` · ${day(row.created_at)}`}
              </span>
            </div>
            <FileButton variant="ghost" disabled={busy === row.id} onClick={() => void remove(row)}>امسح</FileButton>
          </div>
        ))}
      </div>

      <label className="hz-field hz-field-wide">
        <span className="hz-label">إيميل الاستشاري</span>
        <input className="hz-input" dir="ltr" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="consultant@example.com" />
      </label>
      <div className="hz-result-actions">
        <FileButton variant="primary" disabled={busy === 'add'} onClick={() => void add()}>
          {busy === 'add' ? 'بيضيف...' : 'أضف استشاري'}
        </FileButton>
      </div>
      <p className="hz-hint">
        الاستشاري بيدخل بحسابه بنفس الإيميل اللي بتضيفه بيه، وبيشوف المشاريع اللي هو مضاف عليها بس، وقسم الجودة بس — مفيش تكاليف ولا كميات ولا مقايسات.
      </p>
    </div>
  );
}
