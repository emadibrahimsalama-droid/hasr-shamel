// Which copy of a project opens, and whether the account gets it.
//
// Kept apart from the hook so the rule can be tested on its own: this is the
// decision that decides whether a person's takeoff survives, and it must never
// be made by whatever is convenient.

import { toWire, SECTION_ORDER, type AppDoc } from './doc';
import type { ProjectSummary } from './projects';

export type OpenStatus = 'saved' | 'unsaved' | 'conflict';

export interface OpenDecision {
  next: AppDoc;
  status: OpenStatus;
  /** the account has none of the work and the device does: write it there */
  upload: boolean;
  conflict: boolean;
}

/** the lines are the work */
export function countLines(doc: AppDoc | null): number {
  if (!doc) return 0;
  let total = 0;
  SECTION_ORDER.forEach((id) => {
    const section = (doc as any)[id];
    if (!section || !Array.isArray(section.brackets)) return;
    section.brackets.forEach((bracket: any) => {
      total += (bracket?.lines || []).length;
    });
  });
  return total;
}

/** does the account hold a document at all? settings count, lines count more */
export function hasDoc(doc: AppDoc | null): boolean {
  if (!doc) return false;
  if (countLines(doc) > 0) return true;
  return SECTION_ORDER.some((id) => {
    const section = (doc as any)[id];
    if (!section || typeof section !== 'object') return false;
    return Object.keys(section).some((key) => {
      if (key === 'brackets' || key === 'activeId') return false;
      const value = section[key];
      if (value === null || value === undefined || value === '') return false;
      if (typeof value === 'object') return Object.keys(value).length > 0;
      return true;
    });
  });
}

/**
 * One value in canonical form: keys sorted, empty written one way, a number
 * written as a number. The same work can come back from the database with its
 * keys in another order or with "12.40" where the screen had 12.4, and that is
 * not a difference a person made.
 */
function canon(value: any): any {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return null;
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      const asNumber = Number(trimmed);
      if (Number.isFinite(asNumber)) return asNumber;
    }
    return trimmed;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map(canon);
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    Object.keys(value).sort().forEach((key) => {
      const item = canon(value[key]);
      if (item !== null) out[key] = item;
    });
    return out;
  }
  return String(value);
}

/** the part of a document that carries what he typed */
export function docBody(doc: AppDoc, project: ProjectSummary): string {
  const wire = toWire(doc, project as any);
  return JSON.stringify({ sections: wire.sections, brackets: wire.brackets, lines: wire.lines });
}

/**
 * The work itself, in canonical form: two copies with the same fingerprint are
 * the same work, whatever order the database handed the keys back in.
 */
export function docFingerprint(doc: AppDoc, project: ProjectSummary): string {
  const wire = toWire(doc, project as any);
  return JSON.stringify(canon({ sections: wire.sections, brackets: wire.brackets, lines: wire.lines }));
}

/**
 * The rule, in order:
 *   both copies carry lines and differ  -> conflict, write nothing
 *   the device carries the lines        -> the device's copy is the work: upload
 *   the account carries the lines       -> the account's copy opens
 *   neither carries lines               -> preferences only; the account's if it
 *                                          has one, the device's otherwise
 */
export function decideOpen(remote: AppDoc | null, device: AppDoc | null, project: ProjectSummary): OpenDecision {
  const remoteLines = countLines(remote);
  const deviceLines = countLines(device);

  if (remoteLines > 0 && deviceLines > 0) {
    if (docFingerprint(device!, project) === docFingerprint(remote!, project)) {
      return { next: remote!, status: 'saved', upload: false, conflict: false };
    }
    return { next: remote!, status: 'conflict', upload: false, conflict: true };
  }
  if (deviceLines > 0) {
    return { next: device!, status: 'unsaved', upload: true, conflict: false };
  }
  if (remoteLines > 0) {
    return { next: remote!, status: 'saved', upload: false, conflict: false };
  }
  const pick = (hasDoc(remote) ? remote : device) as AppDoc;
  return { next: pick, status: 'saved', upload: false, conflict: false };
}
