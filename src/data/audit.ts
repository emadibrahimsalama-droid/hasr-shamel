// سجل التدقيق والأسعار المقفولة: what happened to money, and which prices
// stopped moving. Both are database-side (migration 0037); this module only asks.

import { supabase, isConfigured } from './supabase';

export interface AuditEntry {
  id: number;
  at: string;
  entity: string;
  action: string;
  summary: string;
  actor_email: string | null;
  project_id: string | null;
  project: string | null;
}

export interface LockedItem {
  id: string;
  name: string;
  unit: string;
  price: number | null;
  locked: boolean;
  locked_by: string | null;
  locked_at: string | null;
}

function client() {
  if (!supabase || !isConfigured) throw new Error('SUPABASE_NOT_CONFIGURED');
  return supabase;
}

export async function fetchAuditTrail(projectId?: string | null, limit = 200): Promise<AuditEntry[]> {
  const { data, error } = await client().rpc('audit_trail', {
    p_project: projectId || null,
    p_limit: limit,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as AuditEntry[];
}

// the warehouse screen already returns each item with its price; the lock rows
// ride on the same read so the screen does not need a second query per item
export async function fetchLocks(): Promise<Record<string, { price: number | null; by: string | null; at: string | null }>> {
  const { data, error } = await client()
    .from('price_locks')
    .select('item_id,price,locked_by_email,locked_at');
  if (error) throw error;
  const map: Record<string, { price: number | null; by: string | null; at: string | null }> = {};
  (data || []).forEach((row: any) => {
    map[row.item_id] = { price: row.price === null ? null : Number(row.price), by: row.locked_by_email, at: row.locked_at };
  });
  return map;
}

export async function lockPrice(itemId: string, note?: string): Promise<void> {
  const { error } = await client().rpc('warehouse_lock_item_price', { p_item_id: itemId, p_note: note?.trim() || null });
  if (error) throw error;
}

export async function unlockPrice(itemId: string): Promise<void> {
  const { error } = await client().rpc('warehouse_unlock_item_price', { p_item_id: itemId });
  if (error) throw error;
}

export async function setItemPrice(itemId: string, price: number): Promise<void> {
  const { error } = await client().rpc('warehouse_set_item_price', { p_item_id: itemId, p_price: price });
  if (error) throw error;
}
