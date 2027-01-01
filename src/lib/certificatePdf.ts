// A مستخلص as a printed page: the same paper the consultant signs.
//
// Built on the report's own machinery (measure, rasterize, pdfFromPages) so it
// prints the same way as the takeoff: an A4 page, the company's logo, Arabic
// right to left, and the figures exactly as the database stored them.

import { BRAND } from '../brand';
import type { CertificateFigures } from './certificate';
import {
  CONTENT_H,
  CONTENT_W,
  FONT,
  MARGIN,
  PAGE_H,
  PAGE_W,
  esc,
  jpegBytes,
  logoDataUri,
  measure,
  num,
  pageHtml,
  paginate,
  pdfFromPages,
  rasterize,
} from './report';

export interface CertificatePdfInput {
  project: string;
  seq: number;
  issuedOn: string;
  // أوامر التغيير المعتمدة اللي بقت جزء من قيمة العقد
  variations?: { seq: number; title: string; amount: number; issued_on: string }[];
  figures: CertificateFigures;
  note?: string | null;
  otherLabel?: string | null;
  author?: string;
  dateLabel: string;
}

const money = (value: number) => num(value, 2);

function headHtml(input: CertificatePdfInput): string {
  return `<div style="display:flex;align-items:flex-start;gap:16px;padding-bottom:12px;border-bottom:2px solid #0f6b5f">
      <img src="${BRAND.logo}" alt="" style="width:120px;height:auto" />
      <div style="flex:1">
          <div style="font-size:19px;font-weight:bold;color:#1c1917">مستخلص أعمال</div>
          <div style="font-size:15px;font-weight:bold;color:#0f6b5f;margin-top:5px">المشروع: ${esc(input.project)}</div>
          <div style="font-size:12px;color:#5c4133;margin-top:3px">${esc(BRAND.company)}</div>
          ${BRAND.caption ? `<div style="font-size:11px;font-weight:bold;color:#0f6b5f;margin-top:3px">${esc(BRAND.caption)}</div>` : ''}
          <div style="font-size:14px;font-weight:bold;color:#2A1810;margin-top:5px">${esc(BRAND.owner)}</div>
          <div style="font-size:12px;font-weight:bold;color:#2A1810;margin-top:2px;text-align:right" dir="ltr">${esc(BRAND.ownerPhone)}</div>
      </div>
      <div style="text-align:left;min-width:150px">
          <div style="font-size:12px;color:#6b625c">رقم المستخلص</div>
          <div style="font-size:26px;font-weight:bold;color:#0f6b5f" dir="ltr">${esc(String(input.seq))}</div>
          <div style="font-size:12px;color:#6b625c;margin-top:6px">التاريخ</div>
          <div style="font-size:13px;font-weight:bold;color:#1c1917" dir="ltr">${esc(input.issuedOn)}</div>
      </div>
  </div>`;
}

function rowHtml(label: string, value: string, options: { strong?: boolean; tone?: string; sub?: boolean } = {}): string {
  const weight = options.strong ? 'bold' : 'normal';
  const color = options.tone || '#1c1917';
  const pad = options.sub ? '5px 10px 5px 10px' : '7px 10px';
  const size = options.sub ? '10.5px' : '12px';
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:${pad};border-bottom:1px solid #ece5dd;font-size:${size}">
      <span style="font-weight:${weight};color:#3d3733">${esc(label)}</span>
      <span dir="ltr" style="font-weight:${weight};color:${color};font-variant-numeric:tabular-nums">${esc(value)}</span>
  </div>`;
}

function tableHead(title: string): string {
  return `<div style="margin:16px 0 0;padding:7px 10px;background:#f4efea;border:1px solid #d8d0c8;border-bottom:0;font-size:12px;font-weight:bold;color:#1c1917">${esc(title)}</div>`;
}

function bodyHtml(input: CertificatePdfInput): string {
  const f = input.figures;
  const pct = `${num(f.progress, 2)}%`;
  const other = f.other > 0
    ? rowHtml(input.otherLabel ? `خصومات أخرى — ${input.otherLabel}` : 'خصومات أخرى', `${money(f.other)} ج.م`, { sub: true })
    : '';
  const retention = f.retention > 0 || f.retentionPct > 0
    ? rowHtml(`محتجز ${num(f.retentionPct, 2)}%`, `${money(f.retention)} ج.م`, { sub: true })
    : '';
  const advance = f.advance > 0 ? rowHtml('خصم دفعة مقدمة', `${money(f.advance)} ج.م`, { sub: true }) : '';
  const penalty = f.penalty > 0 ? rowHtml('غرامات تأخير', `${money(f.penalty)} ج.م`, { sub: true }) : '';
  return `${tableHead('الأعمال')}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${rowHtml('قيمة الأعمال (المقايسة)', `${money(f.contract)} ج.م`)}
      ${rowHtml('نسبة الإنجاز', pct)}
      ${rowHtml('قيمة الأعمال المنفذة حتى تاريخه', `${money(f.executed)} ج.م`, { strong: true })}
      ${rowHtml('المستخلصات السابقة', `${money(f.previous)} ج.م`)}
      ${rowHtml('قيمة الأعمال الجارية (هذا المستخلص)', `${money(f.current)} ج.م`, { strong: true, tone: '#0f6b5f' })}
    </div>
    ${tableHead('الخصومات')}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${retention || rowHtml('محتجز', '0.00 ج.م', { sub: true })}
      ${advance}
      ${penalty}
      ${other}
      ${rowHtml('إجمالي الخصومات', `${money(f.deductions)} ج.م`, { strong: true, tone: '#a33a2b' })}
    </div>
    ${(input.variations || []).length ? `${tableHead('أوامر التغيير المعتمدة')}
    <div style="border:1px solid #e6e1dc;border-bottom:0">
      ${(input.variations || []).map((row) => rowHtml(`أمر ${row.seq} — ${row.title} (${row.issued_on})`, `${money(row.amount)} ج.م`, { sub: true })).join("")}
      ${rowHtml('إجمالي المعتمد', `${money((input.variations || []).reduce((sum, row) => sum + (Number(row.amount) || 0), 0))} ج.م`, { sub: true, strong: true })}
    </div>` : ""}
    <div style="margin-top:14px;padding:14px 16px;background:#0f6b5f;color:#fff;border-radius:8px;display:flex;justify-content:space-between;align-items:center">
      <div style="font-size:14px;font-weight:bold">صافي المستخلص المستحق</div>
      <div style="font-size:22px;font-weight:bold" dir="ltr">${money(f.net)} ج.م</div>
    </div>`;
}

function noteHtml(input: CertificatePdfInput): string {
  const note = String(input.note || '').trim();
  if (!note) return '';
  return `<div style="margin-top:14px;padding:10px 12px;border:1px solid #e6dccd;border-radius:8px;background:#fffdf9">
      <div style="font-size:11px;font-weight:bold;color:#6b5847;margin-bottom:4px">ملاحظات</div>
      <div style="font-size:11px;line-height:18px;color:#3d3733">${esc(note)}</div>
    </div>`;
}

function signHtml(input: CertificatePdfInput): string {
  const box = (role: string, name: string) => `<div style="flex:1;border:1px solid #e6e1dc;border-radius:8px;padding:10px 12px;background:#fff">
      <div style="font-size:11px;color:#6b625c">${esc(role)}</div>
      <div style="font-size:12px;font-weight:bold;color:#1c1917;margin-top:2px;min-height:18px">${esc(name)}</div>
      <div style="margin-top:22px;border-top:1px dashed #c9c1b8;padding-top:5px;font-size:10px;color:#8a8078">التوقيع</div>
    </div>`;
  return `<div style="display:flex;gap:10px;margin-top:16px">
      ${box('المقاول', BRAND.company)}
      ${box('الاستشاري', '')}
      ${box('المالك', '')}
    </div>
    <div style="margin-top:10px;font-size:10px;color:#8a8078">
      أُصدر من برنامج الحصر الشامل${input.author ? ` — ${esc(input.author)}` : ''} · ${esc(input.dateLabel)}
    </div>`;
}

export async function buildCertificatePdf(input: CertificatePdfInput): Promise<Blob> {
  const model = {
    owner: BRAND.owner,
    title: `مستخلص رقم ${input.seq}`,
    date: input.dateLabel,
  };
  const logo = await logoDataUri(BRAND.logo);
  const withLogo = { ...input };
  const cover = { html: headHtml(withLogo).replace(`src="${BRAND.logo}"`, `src="${logo || BRAND.logo}"`), height: 0, kind: 'cover' };
  cover.height = measure(cover.html);
  const blocks = [
    { html: bodyHtml(input), height: 0, kind: 'body' },
    { html: noteHtml(input), height: 0, kind: 'note' },
    { html: signHtml(input), height: 0, kind: 'sign' },
  ].filter((block) => block.html);
  blocks.forEach((block) => {
    block.height = measure(block.html);
  });
  const pages = paginate(blocks, cover);
  const images = [];
  for (let index = 0; index < pages.length; index += 1) {
    const canvas = await rasterize(pageHtml(model, pages[index], index, pages.length));
    images.push({ bytes: jpegBytes(canvas), width: canvas.width, height: canvas.height });
  }
  return pdfFromPages(images);
}

export const CERTIFICATE_PAGE = { PAGE_W, PAGE_H, MARGIN, CONTENT_W, CONTENT_H, FONT };
