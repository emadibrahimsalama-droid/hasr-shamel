// قسم الجودة: طلبات الفحص بين مهندس الموقع والاستشاري.
//
// The database (migration 0039) owns the workflow: a request moves from جديد to
// تحت الفحص, a decision moves it to مقبول / محتاج تعديل / مرفوض, and the
// consultant can close it. This file only asks for that state and sends the
// calls the workflow allows; it never decides a status on its own.
//
// Files live in a private bucket. An image is compressed on the device before it
// leaves (a phone photo is 3–8 MB and a request may carry ten of them), a small
// thumbnail is uploaded beside it, and a PDF is uploaded as it is.

import { supabase, isConfigured } from './supabase';

export type QcStatus = 'new' | 'review' | 'needs_edit' | 'accepted' | 'rejected' | 'closed';
export type QcDecision = 'accept' | 'accept_notes' | 'reject';

export const STATUS_LABEL: Record<QcStatus, string> = {
  new: 'جديد',
  review: 'تحت الفحص',
  needs_edit: 'محتاج تعديل',
  accepted: 'مقبول',
  rejected: 'مرفوض',
  closed: 'مغلق',
};

export const DECISION_LABEL: Record<QcDecision, string> = {
  accept: 'مقبول',
  accept_notes: 'مقبول بملاحظات',
  reject: 'مرفوض',
};

export interface QcFile {
  id: string;
  version: number;
  side: 'engineer' | 'consultant';
  path: string;
  thumb_path: string | null;
  file_name: string;
  mime_type: string;
  byte_size: number | null;
  uploaded_by_name: string | null;
  created_at: string;
}

export interface QcEvent {
  id: string;
  kind: string;
  status_from: string | null;
  status_to: string | null;
  note: string | null;
  actor_name: string | null;
  actor_role: string | null;
  created_at: string;
}

export interface QcRequest {
  id: string;
  seq: number;
  project_id: string;
  project_name: string | null;
  title: string;
  element: string | null;
  description: string | null;
  // ملاحظات المهندس — خانة قائمة بذاتها على الطلب
  notes: string | null;
  status: QcStatus;
  version: number;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  last_decision: QcDecision | null;
  last_decision_note: string | null;
  last_decision_by: string | null;
  last_decision_by_name: string | null;
  last_decision_at: string | null;
  closed_by_name: string | null;
  closed_at: string | null;
  closed_reason: string | null;
  files: QcFile[];
  events: QcEvent[];
}

export interface QcProject {
  id: string;
  name: string;
}

export interface QcState {
  projects: QcProject[];
  requests: QcRequest[];
  unread: number;
  is_consultant: boolean;
  can_manage: boolean;
}

export interface QcNotice {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  project_id: string | null;
  project_name: string | null;
  request_id: string | null;
  created_at: string;
  read_at: string | null;
}

export interface QcConsultant {
  id: string;
  email: string;
  user_id: string | null;
  joined: boolean;
  added_by_name: string | null;
  created_at: string;
}

const BUCKET = 'qc-files';
const MAX_PDF = 20 * 1024 * 1024;
const MAX_IMAGE = 25 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

function fail(error: any): never {
  throw new Error(String(error?.message || error || 'حصلت مشكلة'));
}

export async function myOrgId(): Promise<string> {
  const { data, error } = await client().rpc('my_org_id');
  if (error) fail(error);
  const id = String(data || '');
  if (!id) throw new Error('مش قادر أحدد شركتك، جرّب تدخل تاني.');
  return id;
}

export async function fetchQuality(projectId?: string): Promise<QcState> {
  const { data, error } = await client().rpc('qc_state', { p_project: projectId || null });
  if (error) fail(error);
  const state = (data || {}) as QcState;
  return {
    projects: state.projects || [],
    requests: (state.requests || []).map((row) => ({
      ...row,
      files: row.files || [],
      events: row.events || [],
    })),
    unread: Number(state.unread) || 0,
    is_consultant: Boolean(state.is_consultant),
    can_manage: Boolean(state.can_manage),
  };
}

export async function createRequest(input: {
  projectId: string;
  title: string;
  element?: string;
  description?: string;
  notes?: string;
}): Promise<{ id: string; seq: number }> {
  const { data, error } = await client().rpc('qc_create_request', {
    p_project: input.projectId,
    p_title: input.title,
    p_element: input.element || null,
    p_description: input.description || null,
    p_notes: input.notes || null,
  });
  if (error) fail(error);
  return data as { id: string; seq: number };
}

export async function updateRequest(input: {
  requestId: string;
  title: string;
  element?: string;
  description?: string;
  notes?: string;
}): Promise<void> {
  const { error } = await client().rpc('qc_update_request', {
    p_request: input.requestId,
    p_title: input.title,
    p_element: input.element || null,
    p_description: input.description || null,
    p_notes: input.notes || null,
  });
  if (error) fail(error);
}

export async function sendRequest(requestId: string): Promise<void> {
  const { error } = await client().rpc('qc_send', { p_request: requestId });
  if (error) fail(error);
}

export async function resubmitRequest(requestId: string, note?: string): Promise<void> {
  const { error } = await client().rpc('qc_resubmit', { p_request: requestId, p_note: note || null });
  if (error) fail(error);
}

export async function decideRequest(requestId: string, decision: QcDecision, note?: string): Promise<void> {
  const { error } = await client().rpc('qc_decide', {
    p_request: requestId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) fail(error);
}

export async function closeRequest(requestId: string, reason: string): Promise<void> {
  const { error } = await client().rpc('qc_close', { p_request: requestId, p_reason: reason });
  if (error) fail(error);
}

// ---------------------------------------------------------------- pictures
function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('مش قادر أضغط الصورة'))), 'image/jpeg', quality);
  });
}

async function shrink(file: File, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('مش قادر أجهّز الصورة');
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (bitmap.close) bitmap.close();
  return canvasBlob(canvas, quality);
}

function cleanName(name: string, fallback: string): string {
  return String(name || fallback).replace(/[^\w.\-\u0600-\u06FF]+/g, '_').slice(-80) || fallback;
}

function isImage(file: File): boolean {
  return IMAGE_TYPES.indexOf(String(file.type || '').toLowerCase()) !== -1;
}

function isPdf(file: File): boolean {
  return String(file.type || '').toLowerCase() === 'application/pdf';
}

export interface UploadTarget {
  requestId: string;
  projectId: string;
  orgId: string;
}

// Uploads one batch and records it. The database decides which version and which
// side the batch belongs to, so a file can never land in the wrong round.
export async function uploadRequestFiles(target: UploadTarget, files: File[]): Promise<number> {
  if (!files.length) return 0;
  const bucket = client().storage.from(BUCKET);
  const prefix = `${target.orgId}/${target.projectId}/${target.requestId}/`;
  const rows: any[] = [];
  for (const file of files) {
    const stamp = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    if (isImage(file)) {
      if (file.size > MAX_IMAGE) throw new Error(`الصورة «${file.name}» أكبر من 25 ميجا، صوّرها أو قلّلها.`);
      const main = await shrink(file, 1600, 0.72);
      const thumb = await shrink(file, 360, 0.6);
      const path = `${prefix}${stamp}-${cleanName(file.name, 'photo')}.jpg`;
      const thumbPath = `${prefix}thumb-${stamp}.jpg`;
      const { error: upErr } = await bucket.upload(path, main, { contentType: 'image/jpeg', upsert: false });
      if (upErr) fail(upErr);
      const { error: thumbErr } = await bucket.upload(thumbPath, thumb, { contentType: 'image/jpeg', upsert: false });
      if (thumbErr) fail(thumbErr);
      rows.push({
        path,
        thumb_path: thumbPath,
        file_name: file.name || 'photo.jpg',
        mime_type: 'image/jpeg',
        byte_size: main.size,
      });
    } else if (isPdf(file)) {
      if (file.size > MAX_PDF) throw new Error(`ملف «${file.name}» أكبر من 20 ميجا، قلّله وجرّب تاني.`);
      const path = `${prefix}${stamp}-${cleanName(file.name, 'file.pdf')}`;
      const { error: upErr } = await bucket.upload(path, file, { contentType: 'application/pdf', upsert: false });
      if (upErr) fail(upErr);
      rows.push({
        path,
        thumb_path: null,
        file_name: file.name || 'file.pdf',
        mime_type: 'application/pdf',
        byte_size: file.size,
      });
    } else {
      throw new Error(`«${file.name}» مش صورة ولا PDF. المسموح: JPG أو PNG أو PDF.`);
    }
  }
  const { data, error } = await client().rpc('qc_attach_files', { p_request: target.requestId, p_files: rows });
  if (error) {
    // the objects are orphaned rather than attached; remove what we just sent
    try { await bucket.remove(rows.flatMap((row) => [row.path, row.thumb_path].filter(Boolean))); } catch { /* nothing to clean */ }
    fail(error);
  }
  return Number((data as any)?.count) || rows.length;
}

export async function fileLink(path: string): Promise<string> {
  const { data, error } = await client().storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) fail(error);
  return String((data as any)?.signedUrl || '');
}

export async function fileDataUrl(path: string): Promise<string> {
  const url = await fileLink(path);
  if (!url) return '';
  const response = await fetch(url);
  if (!response.ok) return '';
  const blob = await response.blob();
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

// ------------------------------------------------------------- consultants
export async function fetchConsultants(projectId: string): Promise<QcConsultant[]> {
  const { data, error } = await client().rpc('qc_consultants', { p_project: projectId });
  if (error) fail(error);
  return (data as QcConsultant[]) || [];
}

export async function addConsultant(projectId: string, email: string): Promise<{ joined: boolean; email: string }> {
  const { data, error } = await client().rpc('qc_add_consultant', { p_project: projectId, p_email: email.trim() });
  if (error) fail(error);
  return data as { joined: boolean; email: string };
}

export async function removeConsultant(id: string): Promise<void> {
  const { error } = await client().rpc('qc_remove_consultant', { p_id: id });
  if (error) fail(error);
}

// ------------------------------------------------------------- notices
export async function fetchNotices(limit = 50): Promise<QcNotice[]> {
  const { data, error } = await client().rpc('qc_notice_list', { p_limit: limit });
  if (error) fail(error);
  return (data as QcNotice[]) || [];
}

export async function markNoticesRead(ids?: string[]): Promise<void> {
  const { error } = await client().rpc('qc_mark_read', { p_ids: ids && ids.length ? ids : null });
  if (error) fail(error);
}

export async function unreadCount(): Promise<number> {
  const { data, error } = await client().rpc('qc_unread');
  if (error) return 0;
  return Number(data) || 0;
}
