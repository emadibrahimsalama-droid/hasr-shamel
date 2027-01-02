// تقرير طلبات الفحص as a printed page: every request of a project, its state,
// who raised it, the consultant's decision and when, and what was closed and why.
//
// Built on the report's own machinery (measure, rasterize, pdfFromPages) so it
// prints the same way as the takeoff and the مستخلص: A4, the company's logo,
// Arabic right to left.

import { BRAND } from '../brand';
import { STATUS_LABEL, type QcRequest } from '../data/quality';
import {
  CONTENT_H,
  FONT,
  MARGIN,
  PAGE_W,
  esc,
  logoDataUri,
  measure,
  pageHtml,
  pdfFromPages,
  rasterize,
} from './report';

export interface QualityReportRow {
  seq: number;
  title: string;
  element: string | null;
  status: string;
  version: number;
  created_at: string;
  created_by_name: string | null;
  consultant: string | null;
  decision_at: string | null;
  closed_reason: string | null;
  // ملاحظات المهندس وملاحظات الاستشاري، كل واحدة في عمود الملاحظات
  notes: string | null;
  decision_note: string | null;
}

export interface QualityReportInput {
  project: string;
  rows: QualityReportRow[];
  filterText: string;
  author?: string;
  dateLabel: string;
}

export function reportRow(request: QcRequest): QualityReportRow {
  return {
    seq: request.seq,
    title: request.title,
    element: request.element,
    status: request.status,
    version: request.version,
    created_at: request.created_at,
    created_by_name: request.created_by_name,
    consultant: request.last_decision_by_name,
    decision_at: request.last_decision_at,
    closed_reason: request.closed_reason,
    notes: request.notes,
    decision_note: request.last_decision_note,
  };
}

function day(iso: string | null): string {
  if (!iso) return '—';
  return String(iso).slice(0, 10);
}

function headHtml(input: QualityReportInput): string {
  return `<div style="display:flex;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:2px solid #0f6b5f">
      <img src="${BRAND.logo}" alt="" style="width:110px;height:auto" />
      <div style="flex:1">
          <div style="font-size:19px;font-weight:bold;color:#1c1917">تقرير طلبات الفحص</div>
          <div style="font-size:15px;font-weight:bold;color:#0f6b5f;margin-top:5px">المشروع: ${esc(input.project)}</div>
          <div style="font-size:12px;color:#5c4133;margin-top:3px">${esc(BRAND.company)}</div>
          <div style="font-size:11px;color:#6b625c;margin-top:4px">${esc(input.filterText)}</div>
      </div>
      <div style="text-align:left;min-width:130px">
          <div style="font-size:12px;color:#6b625c">عدد الطلبات</div>
          <div style="font-size:24px;font-weight:bold;color:#0f6b5f" dir="ltr">${input.rows.length}</div>
          <div style="font-size:11px;color:#6b625c;margin-top:6px" dir="ltr">${esc(input.dateLabel)}</div>
      </div>
  </div>`;
}

function summaryHtml(rows: QualityReportRow[]): string {
  const order = ['new', 'review', 'needs_edit', 'accepted', 'rejected', 'closed'];
  const cells = order
    .map((key) => {
      const count = rows.filter((row) => row.status === key).length;
      return `<div style="flex:1;border:1px solid #e6e1dc;border-radius:8px;padding:8px 10px;background:#fff">
          <div style="font-size:10px;color:#6b625c">${esc((STATUS_LABEL as any)[key] || key)}</div>
          <div style="font-size:16px;font-weight:bold;color:#0f6b5f" dir="ltr">${count}</div>
        </div>`;
    })
    .join('');
  return `<div style="display:flex;gap:6px;margin-top:12px">${cells}</div>`;
}

function tableHeadHtml(): string {
  return `<div style="display:flex;gap:6px;padding:7px 8px;background:#f4efea;border:1px solid #d8d0c8;font-size:10px;font-weight:bold;color:#1c1917">
      <span style="width:28px;flex:0 0 28px">م</span>
      <span style="flex:1;min-width:0">الطلب</span>
      <span style="width:60px;flex:0 0 60px">الحالة</span>
      <span style="width:58px;flex:0 0 58px">التاريخ</span>
      <span style="width:84px;flex:0 0 84px">الاستشاري</span>
      <span style="width:124px;flex:0 0 124px">الملاحظات</span>
    </div>`;
}

// the consultant is usually an email: break it at the @ so it stays inside its column
function consultantHtml(name: string | null): string {
  const value = name || '—';
  const at = value.indexOf('@');
  if (at < 1) return esc(value);
  return `${esc(value.slice(0, at))}<div>${esc(value.slice(at))}</div>`;
}

function rowHtml(row: QualityReportRow): string {
  const label = (STATUS_LABEL as any)[row.status] || row.status;
  const title = row.title || '—';
  const element = row.element ? `<div style="font-size:9px;color:#6b625c;margin-top:1px">${esc(row.element)}</div>` : '';
  const raised = row.created_by_name ? `<div style="font-size:9px;color:#8a8078;margin-top:1px">${esc(row.created_by_name)}</div>` : '';
  const note = row.closed_reason ? `<div style="font-size:9px;color:#8a5a2b;margin-top:1px">${esc(row.closed_reason)}</div>` : '';
  const engineerNote = row.notes && row.notes.trim()
    ? `<div style="font-size:9.5px;color:#3d3733;line-height:1.5">${esc(row.notes)}</div>`
    : '';
  const consultantNote = row.decision_note && row.decision_note.trim()
    ? `<div style="font-size:9.5px;color:#0f6b5f;line-height:1.5;margin-top:2px">${esc(row.decision_note)}</div>`
    : '';
  const notesCell = engineerNote || consultantNote ? `${engineerNote}${consultantNote}` : '<span style="color:#8a8078">—</span>';
  return `<div style="display:flex;gap:6px;padding:6px 8px;border:1px solid #ece5dd;border-top:0;font-size:10.5px;color:#1c1917">
      <span style="width:28px;flex:0 0 28px" dir="ltr">${row.seq}</span>
      <span style="flex:1;min-width:0;overflow-wrap:anywhere">${esc(title)}${element}${raised}${note}</span>
      <span style="width:60px;flex:0 0 60px">${esc(label)}</span>
      <span style="width:58px;flex:0 0 58px" dir="ltr">${esc(day(row.created_at))}</span>
      <span style="width:84px;flex:0 0 84px;min-width:0;overflow:hidden;font-size:9px;line-height:1.35;overflow-wrap:anywhere;word-break:break-word"><span dir="ltr">${consultantHtml(row.consultant)}</span><div style="font-size:9px;color:#8a8078;margin-top:1px" dir="ltr">${esc(day(row.decision_at))}</div></span>
      <span style="width:124px;flex:0 0 124px;min-width:0;overflow-wrap:anywhere">${notesCell}</span>
    </div>`;
}

export async function buildQualityReportPdf(input: QualityReportInput): Promise<Blob> {
  const logo = await logoDataUri(BRAND.logo);
  const head = headHtml(input).replace(`src="${BRAND.logo}"`, `src="${logo || BRAND.logo}"`);
  const summary = summaryHtml(input.rows);
  const headBlock = { html: `${head}${summary}`, height: 0, kind: 'cover' };
  headBlock.height = measure(headBlock.html);

  const pages: string[] = [];
  let current = headBlock.html;
  let used = headBlock.height;
  if (input.rows.length) {
    const headRow = tableHeadHtml();
    const headHeight = measure(headRow);
    if (used + headHeight > CONTENT_H) {
      pages.push(current);
      current = headRow;
      used = headHeight;
    } else {
      current += headRow;
      used += headHeight;
    }
    input.rows.forEach((row) => {
      const html = rowHtml(row);
      const height = measure(html);
      if (used + height > CONTENT_H) {
        pages.push(current);
        current = tableHeadHtml() + html;
        used = measure(current);
      } else {
        current += html;
        used += height;
      }
    });
  }
  pages.push(current);

  const model = { owner: BRAND.owner, title: 'تقرير طلبات الفحص', date: input.dateLabel };
  const images = [];
  for (let index = 0; index < pages.length; index += 1) {
    const canvas = await rasterize(pageHtml(model, [{ html: pages[index] }], index, pages.length));
    images.push({ bytes: jpegBytesLocal(canvas), width: canvas.width, height: canvas.height });
  }
  return pdfFromPages(images);
}

// the report's own JPEG encoder, kept local so this file depends on one export
function jpegBytesLocal(canvas: HTMLCanvasElement) {
  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const QUALITY_PAGE = { PAGE_W, MARGIN, FONT };
