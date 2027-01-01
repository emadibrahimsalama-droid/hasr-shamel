// The certificates of a project: what it has earned, certificate by certificate.
//
// Every figure is computed by the database when the certificate is saved
// (migration 0033) and stored on the row, so the screen reads numbers rather
// than working them out: two screens cannot disagree about a figure he signed.

import { supabase, isConfigured } from './supabase';
import { round2 } from '../lib/certificate';

export interface Certificate {
  id: string;
  project_id: string;
  seq: number;
  issued_on: string;
  contract_value: number;
  progress_pct: number;
  executed: number;
  previous: number;
  current_value: number;
  retention_pct: number;
  retention: number;
  advance_deduction: number;
  penalty: number;
  other_deduction: number;
  other_label: string | null;
  deductions: number;
  net: number;
  note: string | null;
  created_by_email: string | null;
  created_at: string;
}

export interface CertificateBook {
  project_id: string;
  project: string;
  takeoff: number;
  count: number;
  executed_total: number;
  deductions_total: number;
  net_total: number;
  last: Certificate | null;
  rows: Certificate[];
}

export interface CertificateProjectRow {
  id: string;
  name: string;
  takeoff: number;
  // سعر المقايسة الحالي (الأساسية + التغييرات): اللي المستخلص بيتقاس عليه
  contract_value: number | null;
  updated_at: string;
  count: number;
  executed_total: number;
  net_total: number;
  last_seq: number | null;
  last_on: string | null;
}

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

function one<T>(data: unknown): T | null {
  if (Array.isArray(data)) return (data[0] as T) || null;
  return (data as T) || null;
}

export async function fetchCertificateOverview(): Promise<CertificateProjectRow[]> {
  const { data, error } = await client().rpc('project_certificate_overview');
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as CertificateProjectRow[];
}

export async function fetchCertificates(projectId: string): Promise<CertificateBook> {
  const { data, error } = await client().rpc('project_certificates', { p_project: projectId });
  if (error) throw error;
  const book = one<CertificateBook>(data);
  if (!book) throw new Error('CERTIFICATES_EMPTY');
  return book;
}

export interface NewCertificate {
  projectId: string;
  progress: number;
  issuedOn?: string;
  contract?: number;
  retentionPct?: number;
  advance?: number;
  penalty?: number;
  other?: number;
  otherLabel?: string;
  note?: string;
}

export async function addCertificate(input: NewCertificate): Promise<Certificate> {
  const { data, error } = await client().rpc('project_certificate_add', {
    p_project: input.projectId,
    p_progress: round2(input.progress),
    p_issued_on: input.issuedOn || null,
    p_contract: Number.isFinite(Number(input.contract)) ? round2(Number(input.contract)) : null,
    p_retention_pct: round2(Number(input.retentionPct) || 0),
    p_advance: round2(Number(input.advance) || 0),
    p_penalty: round2(Number(input.penalty) || 0),
    p_other: round2(Number(input.other) || 0),
    p_other_label: input.otherLabel?.trim() || null,
    p_note: input.note?.trim() || null,
  });
  if (error) throw error;
  const row = one<Certificate>(data);
  if (!row) throw new Error('CERTIFICATE_EMPTY');
  return row;
}

export async function deleteCertificate(id: string): Promise<void> {
  const { error } = await client().from('project_certificates').delete().eq('id', id);
  if (error) throw error;
}
