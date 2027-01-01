// The cost side of a project: what the takeoff said it would cost against what
// actually happened. The two sides are computed in the database (migration
// 0032), because a cost built in the browser from partial reads would be a
// number nobody could trust. This file only asks for it and writes the labour
// and expense rows the user enters.

import { supabase, isConfigured } from './supabase';

export interface CostItem {
  item: string;
  unit: string;
  qty: number;
  cost: number;
}

export interface ProjectCost {
  project_id: string;
  // سعر المقايسة: what the owner pays. null means not entered yet, and no
  // profit is computed from a price nobody typed.
  contract_value: number | null;
  contract_base: number | null;
  contract_changes: number;
  actual: number;
  profit: number | null;
  profit_pct: number | null;
  // المقايسة التقديرية: the app's own takeoff, a reference figure
  takeoff: number;
  material: number;
  labour: number;
  expenses: number;
  difference: number;
  percent: number | null;
  unlinked_issues: number;
  // issues whose batch had no price, counted into the total at zero
  unpriced_issues: number;
  items: CostItem[];
}

// a row of the value's own ledger: a date, what it was for, and a signed amount
export interface ContractChange {
  id: string;
  project_id: string;
  changed_on: string;
  label: string;
  amount: number;
  kind: 'variation' | 'certificate' | 'other';
  note: string | null;
  source_id: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface ContractBook {
  project_id: string;
  // القيمة الأساسية اللي بيدخلها هو
  base: number | null;
  changes_total: number;
  // القيمة الحالية = الأساسية + مجموع التغييرات
  current: number | null;
  rows: ContractChange[];
}

export const CHANGE_KINDS: { id: 'variation' | 'certificate' | 'other'; label: string }[] = [
  { id: 'variation', label: 'أمر تغيير' },
  { id: 'certificate', label: 'تعديل مستخلص' },
  { id: 'other', label: 'غيره' },
];

export interface ProjectCostRow {
  id: string;
  name: string;
  owner_email: string | null;
  updated_at: string;
  contract_value: number | null;
  contract_base: number | null;
  contract_changes: number;
  variations_approved: number;
  variations_pending: number;
  actual: number;
  profit: number | null;
  profit_pct: number | null;
  takeoff: number;
  material: number;
  labour: number;
  expenses: number;
}

export interface ProjectExpense {
  id: string;
  project_id: string;
  kind: 'labour' | 'expense';
  label: string;
  paid_to: string | null;
  amount: number;
  spent_on: string;
  note: string | null;
  created_by_email: string | null;
  created_at: string;
}

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

// Every project of the company, as the row level security allows: the owner and
// a manager see all of them, a member sees their own. The cost screen is a
// company screen, so it asks for the whole list rather than the switcher's.
export async function listCostProjects(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await client()
    .from('projects')
    .select('id,name,updated_at')
    .is('deleted_at', null)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []) as { id: string; name: string }[];
}

export async function fetchProjectCosts(): Promise<ProjectCostRow[]> {
  const { data, error } = await client().rpc('project_costs');
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as ProjectCostRow[];
}

export async function fetchProjectCost(projectId: string): Promise<ProjectCost> {
  const { data, error } = await client().rpc('project_cost', { p_project: projectId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as ProjectCost | null;
  if (!row) throw new Error('PROJECT_COST_EMPTY');
  return row;
}

export async function loadProjectExpenses(projectId: string): Promise<ProjectExpense[]> {
  const { data, error } = await client()
    .from('project_expenses')
    .select('*')
    .eq('project_id', projectId)
    .order('spent_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ProjectExpense[];
}

export async function addProjectExpense(input: {
  projectId: string;
  kind: 'labour' | 'expense';
  label: string;
  paidTo?: string;
  amount: number;
  spentOn?: string;
  note?: string;
}): Promise<ProjectExpense> {
  const org = await currentOrg();
  const user = (await client().auth.getUser()).data.user;
  if (!user) throw new Error('NOT_SIGNED_IN');
  if (!input.label || !input.label.trim()) throw new Error('اكتب البيان: القيد ده عن إيه');
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error('اكتب مبلغ أكبر من صفر');
  const { data, error } = await client()
    .from('project_expenses')
    .insert({
      org_id: org,
      project_id: input.projectId,
      kind: input.kind,
      label: input.label.trim(),
      paid_to: input.paidTo?.trim() || null,
      amount: Math.round(input.amount * 100) / 100,
      spent_on: input.spentOn || new Date().toISOString().slice(0, 10),
      note: input.note?.trim() || null,
      created_by: user.id,
      created_by_email: user.email || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as ProjectExpense;
}

// سعر المقايسة: the base value he types. The current value is that base plus
// every change row, and the profit is measured on the current value — a price
// that moves with certificates and variation orders has to move the profit too.
export async function setContractBase(projectId: string, value: number | null): Promise<void> {
  const { error } = await client().rpc('project_set_contract', {
    p_project: projectId,
    p_value: value === null || !Number.isFinite(Number(value)) ? null : Number(value),
  });
  if (error) throw error;
}

export async function fetchContractChanges(projectId: string): Promise<ContractBook> {
  const { data, error } = await client().rpc('project_contract_changes', { p_project: projectId });
  if (error) throw error;
  const book = (Array.isArray(data) ? data[0] : data) as ContractBook | null;
  if (!book) throw new Error('CONTRACT_CHANGES_EMPTY');
  return book;
}

export async function addContractChange(input: {
  projectId: string;
  amount: number;
  kind: 'variation' | 'certificate' | 'other';
  label: string;
  changedOn?: string;
  note?: string;
}): Promise<ContractChange> {
  const { data, error } = await client().rpc('project_add_contract_change', {
    p_project: input.projectId,
    p_amount: Math.round(Number(input.amount) * 100) / 100,
    p_kind: input.kind,
    p_label: input.label?.trim() || null,
    p_changed_on: input.changedOn || null,
    p_note: input.note?.trim() || null,
    p_source: null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as ContractChange | null;
  if (!row) throw new Error('CONTRACT_CHANGE_EMPTY');
  return row;
}

export async function deleteContractChange(id: string): Promise<void> {
  const { error } = await client().rpc('project_delete_contract_change', { p_id: id });
  if (error) throw error;
}

export async function deleteProjectExpense(id: string): Promise<void> {
  const { error } = await client().from('project_expenses').delete().eq('id', id);
  if (error) throw error;
}

// The price a delivery came in at, and the price stored on an item, are what
// value every issue that draws on them. Kept here so the cost screen and the
// warehouse screen reach them the same way.
export async function setItemPrice(itemId: string, price: number): Promise<void> {
  const { error } = await client().rpc('warehouse_set_item_price', {
    p_item_id: itemId,
    p_price: Number.isFinite(price) ? price : 0,
  });
  if (error) throw error;
}

async function currentOrg(): Promise<string> {
  const { data, error } = await client().rpc('my_org_id');
  if (error) throw error;
  if (!data) throw new Error('NO_ORG');
  return String(data);
}
