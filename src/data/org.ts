// The company API: the owner's overview and the member lifecycle. Every call
// goes through row level security or a security-definer function that checks the
// caller owns the company, so the browser never holds a privileged key.

import { supabase, isConfigured } from './supabase';

export type MemberJob = 'engineer' | 'storekeeper';

export interface OrgMember {
  user_id: string;
  email: string;
  username: string | null;
  role: 'owner' | 'manager' | 'member' | 'consultant';
  job: MemberJob | null;
  created_at: string;
  disabled_at: string | null;
  last_sign_in_at: string | null;
  projects: number;
}

export interface OrgProject {
  id: string;
  name: string;
  owner_id: string;
  owner_email: string;
  created_at: string;
  updated_at: string;
  total: number;
  lines: number;
}

export interface OrgOverview {
  org: { id: string; name: string };
  members: OrgMember[];
  projects: OrgProject[];
}

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

export interface MyAccess {
  is_owner: boolean;
  is_manager?: boolean;
  // an external consultant invited to some projects: the quality section only
  is_consultant?: boolean;
  role?: 'owner' | 'manager' | 'member' | null;
  job: MemberJob | null;
  warehouse: boolean;
}

export async function fetchMyAccess(): Promise<MyAccess> {
  const { data, error } = await client().rpc('my_access');
  if (error) throw error;
  return data as MyAccess;
}

export async function fetchOrgOverview(): Promise<OrgOverview> {
  const { data, error } = await client().rpc('org_overview');
  if (error) throw error;
  return data as OrgOverview;
}

// عضو، مدير، أو استشاري: الاستشاري بيشوف قسم الجودة بس على المشاريع اللي هو
// مضاف عليها، ومفيش له أي وصول لتكاليف ولا كميات ولا مقايسات
export type MemberRole = 'manager' | 'member' | 'consultant';

export async function createMember(username: string, password: string, job: MemberJob = 'engineer', role: MemberRole = 'member') {
  const { data, error } = await client().rpc('admin_create_member', {
    p_username: username,
    p_password: password,
    p_job: job,
    p_role: role,
  });
  if (error) throw new Error(error.message || 'تعذر إنشاء الحساب');
  return data as { user_id: string; username: string; email: string; job: MemberJob; role: MemberRole };
}

// the role is the owner's to set: a manager does the work, a member does their
// own, and neither of them can touch the team
export async function setMemberRole(userId: string, role: MemberRole) {
  const { data, error } = await client().rpc('admin_set_member_role', { p_user_id: userId, p_role: role });
  if (error) throw new Error(error.message || 'تعذر تغيير الصلاحية');
  return data;
}

export async function setMemberJob(userId: string, job: MemberJob) {
  const { data, error } = await client().rpc('admin_set_member_job', { p_user_id: userId, p_job: job });
  if (error) throw new Error(error.message || 'تعذر تغيير الوظيفة');
  return data;
}

export async function setMemberPassword(userId: string, password: string) {
  const { data, error } = await client().rpc('admin_set_member_password', { p_user_id: userId, p_password: password });
  if (error) throw new Error(error.message || 'تعذر تغيير كلمة السر');
  return data;
}

export async function setMemberDisabled(userId: string, disabled: boolean) {
  const { data, error } = await client().rpc('admin_set_member_disabled', { p_user_id: userId, p_disabled: disabled });
  if (error) throw new Error(error.message || 'تعذر تغيير حالة الحساب');
  return data;
}

// End a member's open session. One session per account means their row is the
// session, so removing it signs that device out.
export async function forceSignOut(userId: string) {
  const { data, error } = await client().rpc('admin_force_signout', { p_user_id: userId });
  if (error) throw new Error(error.message || 'تعذر قفل الجلسة');
  return data as { signed_out: boolean };
}

export async function deleteMember(userId: string, keepProjects: boolean) {
  const { data, error } = await client().rpc('admin_delete_member', { p_user_id: userId, p_keep_projects: keepProjects });
  if (error) throw new Error(error.message || 'تعذر حذف الحساب');
  return data;
}
