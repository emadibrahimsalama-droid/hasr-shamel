// أوامر التغيير: an order that moves the contract value.
//
// The figures live in the database (migration 0036): an approved order writes
// its own row into the contract ledger, a pending one waits, and rejecting an
// approved one takes its row back out. The screen only reads and asks.

import { supabase, isConfigured } from './supabase';

export type VariationStatus = 'approved' | 'pending' | 'rejected';

export interface Variation {
  id: string;
  project_id: string;
  seq: number;
  issued_on: string;
  title: string;
  note: string | null;
  amount: number;
  status: VariationStatus;
  decided_by_email: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface VariationBook {
  project_id: string;
  count: number;
  approved_total: number;
  pending_total: number;
  rejected_total: number;
  rows: Variation[];
}

export const STATUS_LABEL: Record<VariationStatus, string> = {
  approved: 'معتمد',
  pending: 'معلق',
  rejected: 'مرفوض',
};

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

export async function fetchVariations(projectId: string): Promise<VariationBook> {
  const { data, error } = await client().rpc('project_variations', { p_project: projectId });
  if (error) throw error;
  const book = (Array.isArray(data) ? data[0] : data) as VariationBook | null;
  if (!book) throw new Error('VARIATIONS_EMPTY');
  return book;
}

export async function addVariation(input: {
  projectId: string;
  amount: number;
  title: string;
  issuedOn?: string;
  status?: VariationStatus;
  note?: string;
}): Promise<Variation> {
  const { data, error } = await client().rpc('project_variation_add', {
    p_project: input.projectId,
    p_amount: Math.round(Number(input.amount) * 100) / 100,
    p_title: input.title?.trim() || null,
    p_issued_on: input.issuedOn || null,
    p_status: input.status || 'pending',
    p_note: input.note?.trim() || null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Variation | null;
  if (!row) throw new Error('VARIATION_EMPTY');
  return row;
}

export async function decideVariation(id: string, status: VariationStatus, note?: string): Promise<Variation> {
  const { data, error } = await client().rpc('project_variation_decide', {
    p_id: id,
    p_status: status,
    p_note: note?.trim() || null,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as Variation | null;
  if (!row) throw new Error('VARIATION_EMPTY');
  return row;
}

export async function deleteVariation(id: string): Promise<void> {
  const { error } = await client().rpc('project_variation_delete', { p_id: id });
  if (error) throw error;
}
