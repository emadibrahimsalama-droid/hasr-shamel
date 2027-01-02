// The owner's screen: everyone in the company, every project, and the member
// lifecycle. Members never see this; the database refuses the calls for them.

import { useMemo, useState } from 'react';
import { FileButton, FileCard } from '../ui/FileKit';
import { fromWire, type WireDoc } from '../data/doc';
import { normalize, reportModelFrom } from '../lib/model';
import { fmt, grandTotal, money } from '../lib/calc';
import {
  createMember,
  deleteMember,
  forceSignOut,
  setMemberDisabled,
  setMemberJob,
  setMemberRole,
  setMemberPassword,
  type MemberJob,
  type MemberRole,
  type OrgOverview,
  type OrgProject,
} from '../data/org';

const JOB_LABEL: Record<string, string> = { engineer: 'مهندس', storekeeper: 'مسؤول مخزن' };

function day(value: string | null) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return value.slice(0, 10);
  }
}

export function OwnerPanel({
  overview,
  onClose,
  onChanged,
  onOpen,
  onDeleteProject = async () => undefined,
  canDeleteAny = false,
  myEmail = '',
  binned = [],
  onRestoreProject = async () => undefined,
}: {
  overview: OrgOverview;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onOpen: (project: OrgProject) => void;
  onDeleteProject?: (projectId: string) => Promise<void>;
  canDeleteAny?: boolean;
  myEmail?: string;
  binned?: Array<{ id: string; name: string; owner_email: string; days_left: number }>;
  onRestoreProject?: (projectId: string) => Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmProject, setConfirmProject] = useState<OrgProject | null>(null);
  const [job, setJob] = useState<MemberJob>('engineer');
  const [role, setRole] = useState<MemberRole>('member');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // the account just made: the owner hands these two lines to the person, so
  // they stay on screen until he closes them, with a copy button each
  const [made, setMade] = useState<{ username: string; password: string; role: string } | null>(null);
  const [copied, setCopied] = useState('');

  async function copyText(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied('');
    }
  }
  const [keepProjects, setKeepProjects] = useState(true);

  async function run(name: string, work: () => Promise<unknown>, done: string) {
    setBusy(name);
    setNote('');
    try {
      await work();
      await onChanged();
      setNote(done);
    } catch (error: any) {
      setNote(String(error?.message || error));
    }
    setBusy('');
  }

  const members = overview.members || [];
  const projects = overview.projects || [];

  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">لوحة المالك</span>
            <span className="hz-owner-org">{overview.org.name}</span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>
            رجوع للحصر
          </FileButton>
        </div>

        <div className="hz-block">
          <span className="hz-label">إضافة عضو جديد</span>
          <div className="hz-fields">
            <label className="hz-field">
              <span className="hz-label">اسم المستخدم</span>
              <input
                className="hz-input"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="ahmed"
              />
            </label>
            <label className="hz-field">
              <span className="hz-label">كلمة السر اللي تديها له</span>
              <input
                className="hz-input"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="6 حروف أو أرقام"
              />
            </label>
          </div>
          <div className="hz-block">
            <span className="hz-label">وظيفته في الشركة</span>
            <div className="hz-chips" role="group" aria-label="الوظيفة">
              {(['engineer', 'storekeeper'] as MemberJob[]).map((option) => (
                <button
                  type="button"
                  className={job === option ? 'hz-chip is-on' : 'hz-chip'}
                  aria-pressed={job === option}
                  onClick={() => setJob(option)}
                  key={option}
                >
                  {JOB_LABEL[option]}
                </button>
              ))}
            </div>
            <span className="hz-hint">
              {job === 'storekeeper'
                ? 'مسؤول المخزن بيسجل الوارد والمنصرف ويضيف الأصناف.'
                : 'المهندس بيشوف المخزن والأرصدة والحركات، ومش بيسجل حاجة.'}
            </span>
          </div>
          <div className="hz-block">
            <span className="hz-label">صلاحيته</span>
            <div className="hz-chips" role="group" aria-label="الصلاحية">
              {(['member', 'manager', 'consultant'] as MemberRole[]).map((option) => (
                <button
                  type="button"
                  className={role === option ? 'hz-chip is-on' : 'hz-chip'}
                  aria-pressed={role === option}
                  onClick={() => setRole(option)}
                  key={option}
                >
                  {option === 'manager' ? 'مدير' : option === 'consultant' ? 'استشاري' : 'عضو'}
                </button>
              ))}
            </div>
            <span className="hz-hint">
              {role === 'manager'
                ? 'المدير بيشتغل زي المالك بالظبط: كل المشاريع والبنود والتقارير والمخزن، ويقدر يحذف مشروع للسلة. مفيش له أي صلاحية على الأعضاء — مفيش إضافة ولا حذف ولا تغيير صلاحية.'
                : role === 'consultant'
                  ? 'الاستشاري بيشوف قسم الجودة بس، وعلى المشاريع اللي تضيفه عليها من تبويب «الاستشاريون» جوه الجودة. مفيش له أي وصول لتكاليف ولا كميات ولا مقايسات ولا مخزن.'
                  : 'العضو بيشتغل على مشاريعه هو بس، وبيشوف المخزن حسب وظيفته.'}
            </span>
          </div>
          <FileButton
            variant="primary"
            disabled={busy === 'create'}
            onClick={() => {
              const given = { username: username.trim(), password };
              void run('create', () => createMember(given.username, given.password, job, role).then((account) => {
                const label = account?.role === 'consultant' ? 'استشاري' : account?.role === 'manager' ? 'مدير' : 'عضو';
                setMade({ username: account?.username || given.username, password: given.password, role: label });
                setNote(`تم إنشاء الحساب بصلاحية «${label}»، وادّيله اسم المستخدم وكلمة السر.`);
                return account;
              }), 'تم إنشاء الحساب، وادّيله اسم المستخدم وكلمة السر.').then(() => {
                setUsername('');
                setPassword('');
              });
            }}
          >
            {busy === 'create' ? 'بيتعمل...' : 'أضف العضو'}
          </FileButton>
          {made && (
            <div className="hz-creds" role="group" aria-label="بيانات الدخول">
              <span className="hz-label">بيانات الدخول — {made.role}</span>
              <div className="hz-creds-row">
                <span>اسم المستخدم</span>
                <bdi dir="ltr">{made.username}</bdi>
                <button type="button" onClick={() => void copyText(made.username, 'user')}>
                  {copied === 'user' ? 'اتنسخ' : 'انسخ'}
                </button>
              </div>
              <div className="hz-creds-row">
                <span>كلمة السر</span>
                <bdi dir="ltr">{made.password}</bdi>
                <button type="button" onClick={() => void copyText(made.password, 'pass')}>
                  {copied === 'pass' ? 'اتنسخ' : 'انسخ'}
                </button>
              </div>
              <span className="hz-hint">
                سلّمهم له ودّيه على شاشة الدخول. ويغيّر كلمة السر بعد أول دخول من «حسابي» ← «كلمة السر»،
                أو اعمله كلمة سر جديدة من هنا في أي وقت.
              </span>
              <button type="button" className="hz-creds-close" onClick={() => { setMade(null); setCopied(''); }}>
                تم
              </button>
            </div>
          )}
          <span className="hz-hint">
            اسم المستخدم من 3 لـ20 حرف إنجليزي أو أرقام أو . _ - (مثال: ahmed). إنت اللي بتحدد اسم المستخدم وكلمة السر،
            والعضو بيدخل بيهم وبس — ومش يقدر يغيّرهم.
          </span>
        </div>

        <div className="hz-block">
          <span className="hz-label">أعضاء الشركة</span>
          <div className="hz-owner-table">
            {members.map((member) => (
              <div className="hz-owner-row" key={member.user_id}>
                <div className="hz-owner-main">
                  <span className="hz-owner-mail" dir="ltr">
                    {member.username || member.email}
                  </span>
                  <span className="hz-owner-meta">
                    {member.role === 'owner' ? 'المالك' : member.disabled_at ? 'موقوف' : member.role === 'consultant' ? 'استشاري' : member.role === 'manager' ? 'مدير' : JOB_LABEL[member.job || 'engineer']} · {member.projects} مشروع ·
                    آخر دخول {day(member.last_sign_in_at)}
                  </span>
                </div>
                {member.role === 'owner' ? null : (
                  <div className="hz-owner-actions">
                    <button
                      type="button"
                      className="hz-projects-btn"
                      disabled={busy === member.user_id}
                      onClick={() => {
                        // an استشاري goes back to عضو, never straight to مدير: turning
                        // him into a manager would hand him every project and every cost
                        const next: MemberRole = member.role === 'manager' ? 'member' : member.role === 'consultant' ? 'member' : 'manager';
                        void run(member.user_id, () => setMemberRole(member.user_id, next), next === 'manager' ? 'بقى مدير: نفس صلاحياتك في الشغل، ومن غير أي صلاحية على الأعضاء.' : 'بقى عضو: بيشتغل على مشاريعه هو بس.');
                      }}
                    >
                      {member.role === 'manager' || member.role === 'consultant' ? 'خليه عضو' : 'خليه مدير'}
                    </button>
                    <button
                      type="button"
                      className="hz-projects-btn"
                      disabled={busy === member.user_id}
                      onClick={() => {
                        const next: MemberJob = member.job === 'storekeeper' ? 'engineer' : 'storekeeper';
                        void run(member.user_id, () => setMemberJob(member.user_id, next), `اتغيرت وظيفته لـ${JOB_LABEL[next]}.`);
                      }}
                    >
                      {member.job === 'storekeeper' ? 'خليه مهندس' : 'خليه مسؤول مخزن'}
                    </button>
                    <button
                      type="button"
                      className="hz-projects-btn"
                      disabled={busy === member.user_id}
                      onClick={() => {
                        const next = window.prompt('كلمة السر الجديدة للعضو (' + (member.username || member.email) + ')');
                        if (!next) return;
                        void run(
                          member.user_id,
                          async () => {
                            await setMemberPassword(member.user_id, next);
                            // the old device must not keep working on the old password
                            await forceSignOut(member.user_id);
                          },
                          'تم تغيير كلمة السر، وجلسته اللي كانت مفتوحة اتقفلت.',
                        );
                      }}
                    >
                      كلمة سر جديدة
                    </button>
                    <button
                      type="button"
                      className="hz-projects-btn"
                      disabled={busy === member.user_id}
                      onClick={() => {
                        void run(member.user_id, () => forceSignOut(member.user_id), 'اتقفلت جلسته على الجهاز اللي كانت مفتوحة.');
                      }}
                    >
                      اطرد جلسته
                    </button>
                    <button
                      type="button"
                      className="hz-projects-btn"
                      disabled={busy === member.user_id}
                      onClick={() => {
                        void run(
                          member.user_id,
                          () => setMemberDisabled(member.user_id, !member.disabled_at),
                          member.disabled_at ? 'تم تشغيل الحساب.' : 'تم إيقاف الحساب، مش هيقدر يدخل.',
                        );
                      }}
                    >
                      {member.disabled_at ? 'تشغيل' : 'إيقاف'}
                    </button>
                    <button
                      type="button"
                      className="hz-projects-btn is-danger"
                      onClick={() => {
                        setKeepProjects(true);
                        setConfirmDelete(member.user_id);
                      }}
                    >
                      حذف
                    </button>
                  </div>
                )}
                {confirmDelete === member.user_id ? (
                  <div className="hz-owner-confirm">
                    <span className="hz-projects-note">حذف «{member.username || member.email}» نهائي؟</span>
                    <label className="hz-owner-check">
                      <input
                        type="checkbox"
                        checked={keepProjects}
                        onChange={(event) => setKeepProjects(event.target.checked)}
                      />
                      <span>مشاريعه تفضل في الشركة (تتحول ليك)</span>
                    </label>
                    <span className="hz-hint">
                      {keepProjects
                        ? 'المشاريع هتفضل موجودة وتبقى باسمك.'
                        : 'المشاريع هتتمسح مع الحساب، ومش هينفع ترجع.'}
                    </span>
                    <div className="hz-owner-actions">
                      <button
                        type="button"
                        className="hz-projects-btn is-danger"
                        disabled={busy === 'delete'}
                        onClick={() => {
                          void run('delete', () => deleteMember(member.user_id, keepProjects), 'تم حذف العضو.').then(() =>
                            setConfirmDelete(null),
                          );
                        }}
                      >
                        {busy === 'delete' ? 'بيتمسح...' : keepProjects ? 'احذف الحساب وسيب المشاريع' : 'احذف الحساب والمشاريع'}
                      </button>
                      <button type="button" className="hz-projects-btn" onClick={() => setConfirmDelete(null)}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="hz-block">
          <span className="hz-label">مشاريع الشركة ({projects.length})</span>
          <div className="hz-owner-table">
            {projects.map((project) => (
              <div className="hz-owner-row" key={project.id}>
                <div className="hz-owner-main">
                  <span className="hz-owner-name">{project.name}</span>
                  <span className="hz-owner-meta" dir="auto">
                    {project.owner_email} · {day(project.updated_at)} · {project.lines} بند · {money(project.total)} ج.م
                  </span>
                </div>
                <div className="hz-owner-actions">
                  <button type="button" className="hz-projects-btn" onClick={() => onOpen(project)}>
                    افتح للمراجعة
                  </button>
                  {(canDeleteAny || (myEmail && project.owner_email === myEmail)) && (
                    <button
                      type="button"
                      className="hz-trash"
                      aria-label={`احذف ${project.name}`}
                      title="احذف المشروع"
                      onClick={() => setConfirmProject(project)}
                    >
                      🗑
                    </button>
                  )}
                </div>
                {confirmProject && confirmProject.id === project.id && (
                  <div className="hz-owner-confirm">
                    <span className="hz-hint">
                      هيتحذف «{confirmProject.name}» وكل المناطق والكميات اللي جواه — هيروح سلة المحذوفات ويرجع منه ٣٠ يوم.
                    </span>
                    <div className="hz-owner-actions">
                      <button
                        type="button"
                        className="hz-danger"
                        onClick={async () => {
                          const target = confirmProject;
                          setConfirmProject(null);
                          await onDeleteProject(target.id);
                        }}
                      >
                        احذف
                      </button>
                      <button type="button" className="hz-projects-btn" onClick={() => setConfirmProject(null)}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {projects.length ? null : <span className="hz-hint">لسه مفيش مشاريع.</span>}
          </div>
        </div>

        <div className="hz-block">
          <span className="hz-label">سلة المحذوفات ({binned.length})</span>
          <div className="hz-owner-table">
            {binned.map((item) => (
              <div className="hz-owner-row" key={item.id}>
                <div className="hz-owner-main">
                  <span className="hz-owner-name">{item.name}</span>
                  <span className="hz-owner-meta" dir="auto">
                    {item.owner_email} · باقي {item.days_left} يوم في السلة
                  </span>
                </div>
                <div className="hz-owner-actions">
                  <button type="button" className="hz-projects-btn" onClick={() => void onRestoreProject(item.id)}>
                    رجّعه
                  </button>
                </div>
              </div>
            ))}
            {binned.length ? null : <span className="hz-hint">السلة فاضية.</span>}
          </div>
        </div>

        {note ? (
          <p className="hz-copymsg" role="status">
            {note}
          </p>
        ) : null}
      </div>
    </FileCard>
  );
}

export function ReviewView({
  doc,
  ownerEmail,
  onClose,
}: {
  doc: WireDoc;
  ownerEmail: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const appDoc = useMemo(() => fromWire(doc) || {}, [doc]);
  const model = useMemo(() => {
    const date = new Date().toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
    return reportModelFrom(normalize(appDoc), doc.project?.name || '', date);
  }, [appDoc, doc]);
  const total = useMemo(() => grandTotal(normalize(appDoc)).cost, [appDoc]);

  async function save(kind: 'pdf' | 'xlsx') {
    setBusy(kind);
    setMsg('');
    try {
      const { buildPdf, buildXlsx, saveBlob } = await import('../lib/report');
      const blob = kind === 'pdf' ? await buildPdf(model) : await buildXlsx(model);
      const ok = await saveBlob(blob, `hasr-${doc.project?.name || 'review'}.${kind}`);
      setMsg(ok ? 'الملف جاهز في التنزيلات.' : 'المتصفح منع التحميل من هنا.');
    } catch (error: any) {
      setMsg('حصلت مشكلة في التجهيز: ' + String(error?.message || error));
    }
    setBusy('');
  }

  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-owner">
        <div className="hz-owner-head">
          <div>
            <span className="hz-owner-title">مراجعة مشروع</span>
            <span className="hz-owner-org">
              {doc.project?.name} · صاحبه {ownerEmail}
            </span>
          </div>
          <FileButton variant="ghost" onClick={onClose}>
            رجوع للوحة
          </FileButton>
        </div>

        <p className="hz-hint">عرض للمراجعة بس: مش بتعدّل ومش بيتحفظ. تقدر تطبع أو تنزّل التقرير.</p>

        <div className="hz-owner-total">
          <span>الإجمالي العام</span>
          <b>{money(total)} ج.م</b>
        </div>

        {(model.sections || []).map((section: any) => (
          <div className="hz-block" key={section.id}>
            <span className="hz-label">{section.title}</span>
            <span className="hz-unitnote">{section.summary}</span>
            <div className="hz-owner-table">
              {(section.rows || []).map((row: any, index: number) => (
                <div className="hz-owner-row" key={index}>
                  <div className="hz-owner-main">
                    <span className="hz-owner-name">{row.item}</span>
                    <span className="hz-owner-meta" dir="auto">
                      {row.desc} · {fmt(row.qty, 3)} {row.unit}
                    </span>
                  </div>
                  <div className="hz-owner-actions">
                    <span className="hz-owner-money">{row.cost === null ? 'من غير سعر' : money(row.cost) + ' ج.م'}</span>
                  </div>
                </div>
              ))}
            </div>
            {section.subtotal ? <span className="hz-unitnote">إجمالي القسم: {money(section.subtotal)} ج.م</span> : null}
          </div>
        ))}

        <div className="hz-result-actions">
          <FileButton variant="primary" disabled={busy === 'pdf'} onClick={() => void save('pdf')}>
            {busy === 'pdf' ? 'بيتجهز...' : 'تحميل PDF'}
          </FileButton>
          <FileButton variant="primary" disabled={busy === 'xlsx'} onClick={() => void save('xlsx')}>
            {busy === 'xlsx' ? 'بيتجهز...' : 'تحميل Excel'}
          </FileButton>
        </div>
        {msg ? (
          <p className="hz-copymsg" role="status">
            {msg}
          </p>
        ) : null}
      </div>
    </FileCard>
  );
}
