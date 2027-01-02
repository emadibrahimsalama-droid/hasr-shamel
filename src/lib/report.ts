// The report: an A4 PDF built byte by byte and an .xlsx workbook built the
// same way, so both work offline with no dependency.

export const PAGE_W = 794;
export const PAGE_H = 1123;
export const MARGIN = 40;
export const CONTENT_W = PAGE_W - MARGIN * 2;
export const CONTENT_H = PAGE_H - MARGIN * 2 - 44;
export const SCALE = 2;
export const FONT = "Arial, 'Segoe UI', Tahoma, 'Noto Naskh Arabic', sans-serif";
let logoCache: { url: string; data: string } | null = null;
// The logo ships as a file, so the PDF and the Excel sheet fetch it once and
// embed it as a data URI: the page rasteriser needs the bytes before it draws.
import { gridPlanSvg } from './gridPlan';

export async function logoDataUri(url: string): Promise<string> {
  const source = String(url || "");
  if (!source || source.startsWith("data:")) return source;
  if (logoCache && logoCache.url === source) return logoCache.data;
  const response = await fetch(source, { cache: "force-cache" });
  if (!response.ok) return "";
  const blob = await response.blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  logoCache = { url: source, data: String(data) };
  return data;
}
export function esc(value) {
  return String(value === null || value === void 0 ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
export function num(value, digits) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(n);
}
export function money2(value) {
  if (value === null || value === void 0) return "";
  return num(value, 0);
}
// Material and labour are two columns of their own: a finishing line can carry
// a مصنعية rate per unit, and the reader of the report has to see what is
// material and what is labour before the total.
export const COLS = [
  { key: "item", label: "\u0627\u0644\u0628\u0646\u062F", width: 112, align: "start" },
  { key: "desc", label: "\u0627\u0644\u0648\u0635\u0641", width: 176, align: "start" },
  { key: "qty", label: "\u0627\u0644\u0643\u0645\u064A\u0629", width: 60, align: "end" },
  { key: "unit", label: "\u0627\u0644\u0648\u062D\u062F\u0629", width: 44, align: "center" },
  { key: "price", label: "\u0633\u0639\u0631 \u0627\u0644\u0648\u062D\u062F\u0629", width: 68, align: "end" },
  { key: "material", label: "\u0627\u0644\u0645\u0648\u0627\u062F", width: 74, align: "end" },
  { key: "labor", label: "\u0627\u0644\u0645\u0635\u0646\u0639\u064A\u0629", width: 74, align: "end" },
  { key: "cost", label: "\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A", width: 106, align: "end" }
];
export const CELL = "padding:7px 8px;border-bottom:1px solid #e6e1dc;font-size:11px;line-height:16px;";
export const HEAD = "padding:8px;background:#f4efea;border-bottom:1px solid #d8d0c8;font-size:11px;font-weight:bold;";
export function rowHtml(row, section) {
  const cells = [
    `<div style="${CELL}font-weight:bold">${esc(section)}<br/><span style="font-weight:normal;color:#5c5550">${esc(row.item)}</span></div>`,
    `<div style="${CELL}color:#3d3733">${esc(row.desc)}</div>`,
    `<div style="${CELL}text-align:left;direction:ltr">${num(row.qty, row.unit === "\u0639\u062F\u062F" ? 0 : 2)}</div>`,
    `<div style="${CELL}text-align:center">${esc(row.unit)}</div>`,
    `<div style="${CELL}text-align:left;direction:ltr">${row.price === null || row.price === void 0 ? "" : num(row.price, 2)}</div>`,
    `<div style="${CELL}text-align:left;direction:ltr">${row.material === null || row.material === void 0 ? "" : money2(row.material)}</div>`,
    `<div style="${CELL}text-align:left;direction:ltr">${row.labor === null || row.labor === void 0 ? "" : money2(row.labor)}</div>`,
    `<div style="${CELL}text-align:left;direction:ltr;font-weight:bold">${money2(row.cost)}</div>`
  ];
  return `<div style="display:flex;border-right:1px solid #e6e1dc;border-left:1px solid #e6e1dc">${COLS.map(
    (col, index) => `<div style="flex:0 0 ${col.width}px;max-width:${col.width}px">${cells[index]}</div>`
  ).join("")}</div>`;
}
export function tableHeadHtml() {
  return `<div style="display:flex;background:#f4efea;border:1px solid #d8d0c8;border-bottom:0">${COLS.map(
    (col) => `<div style="flex:0 0 ${col.width}px;max-width:${col.width}px;${HEAD}text-align:${col.align === "end" ? "left" : col.align === "center" ? "center" : "right"}">${esc(col.label)}</div>`
  ).join("")}</div>`;
}
export function coverHtml(model) {
  return `<div style="display:flex;align-items:center;gap:16px;padding-bottom:14px;border-bottom:2px solid #0f6b5f">
      <img src="${model.logo}" alt="" style="width:128px;height:auto" />
      <div style="flex:1">
          <div style="font-size:20px;font-weight:bold;color:#1c1917">${esc(model.title)}</div>
          ${model.project ? `<div style="font-size:15px;font-weight:bold;color:#0f6b5f;margin-top:6px" dir="rtl">${esc("\u0627\u0644\u0645\u0634\u0631\u0648\u0639: " + model.project)}</div>` : ""}
          <div style="font-size:13px;color:#5c4133;margin-top:4px">${esc(model.company)}</div>
          ${model.caption ? `<div style="font-size:12px;font-weight:bold;color:#0f6b5f;margin-top:4px" dir="rtl">${esc(model.caption)}</div>` : ""}
          <div style="font-size:16px;font-weight:bold;color:#2A1810;margin-top:6px;letter-spacing:0.01em" dir="rtl">${esc(model.owner)}</div>
          <div style="font-size:13px;font-weight:bold;color:#2A1810;margin-top:2px;text-align:right" dir="ltr">${esc(model.phone)}</div>
          ${model.author ? `<div style="font-size:12px;font-weight:bold;color:#3d3733;margin-top:6px" dir="rtl">أعدّه: ${esc(model.author)}</div>` : ""}
          <div style="font-size:12px;color:#6b625c;margin-top:3px" dir="rtl">تاريخ التقرير: ${esc(model.date)}</div>
          ${model.signedIn ? `<div style="font-size:11px;color:#6b625c;margin-top:2px" dir="rtl">بدء الجلسة: ${esc(model.signedIn)}</div>` : ""}
      </div>
      <div style="text-align:left">
          <div style="font-size:11px;color:#6b625c">\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u0627\u0645</div>
          <div style="font-size:22px;font-weight:bold;color:#0f6b5f" dir="ltr">${money2(model.grand)}</div>
          <div style="font-size:11px;color:#6b625c">\u062C.\u0645</div>
      </div>
  </div>`;
}
export function mixHtml(mix) {
  const row = (cells, head2) => `<div style="display:flex;background:${head2 ? "#f4efea" : "#ffffff"};border:1px solid #e6e1dc;border-top:0">${cells.map(
    (cell, index) => `<div style="flex:${index === 0 ? "2" : "1"};padding:6px 8px;font-size:10px;line-height:15px;${head2 ? "font-weight:bold;color:#3d3733;" : "color:#3d3733;"}">${cell}</div>`
  ).join("")}</div>`;
  const head = row(["\u0628\u0646\u062F \u0627\u0644\u062E\u0644\u0637\u0629", "\u0627\u0644\u0643\u0645\u064A\u0629", "\u0627\u0644\u0648\u062D\u062F\u0629", "\u0627\u0644\u0633\u0639\u0631", "\u0627\u0644\u062A\u0643\u0644\u0641\u0629"], true);
  const lines = mix.lines.map(
    (line) => row(
      [
        esc(line.label),
        esc(num(line.qty, 2)),
        esc(line.unit),
        `${esc(num(line.price, Number.isInteger(line.price) ? 0 : 2))} / ${esc(line.priceUnit)}`,
        `${esc(money2(line.cost))} \u062C.\u0645`
      ],
      false
    )
  ).join("");
  const total = `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:8px 8px;border:1px solid #e6e1dc;border-top:0;background:#f8f5f2;font-size:11px;font-weight:bold"><span>\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 \u0645\u0646 \u0627\u0644\u062E\u0644\u0637\u0629</span><span dir="ltr">${money2(mix.total)} \u062C.\u0645 / \u0645\xB3</span></div>`;
  return `<div style="margin:10px 0 0"><div style="font-size:11px;font-weight:bold;color:#1c1917;margin-bottom:4px">\u062E\u0644\u0637\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628</div>${head}${lines}${total}</div>`;
}
export function sectionHeadHtml(section) {
  return `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:16px 0 8px">
      <div style="font-size:14px;font-weight:bold;color:#1c1917">${esc(section.title)}</div>
      <div style="font-size:11px;color:#3d3733">${esc(section.summary)}</div>
  </div>` + tableHeadHtml();
}
export function subtotalHtml(section) {
  return `<div style="display:flex;justify-content:space-between;align-items:baseline;padding:7px 8px;background:#f8f5f2;border:1px solid #e6e1dc;border-top:0;font-size:11px;font-weight:bold">
      <span>\u0625\u062C\u0645\u0627\u0644\u064A ${esc(section.title)}</span>
      <span dir="ltr">${section.subtotal === null ? "\u0645\u0646 \u063A\u064A\u0631 \u0623\u0633\u0639\u0627\u0631" : money2(section.subtotal) + " \u062C.\u0645"}</span>
  </div>`;
}
export function notesHtml(section) {
  if (!section.notes.length) return "";
  return `<div style="padding:6px 8px 2px;font-size:10px;line-height:16px;color:#6b625c">${section.notes.map((note) => `<div>${esc(note)}</div>`).join("")}</div>`;
}
export function grandHtml(model) {
  return `<div style="margin-top:18px;padding:14px 16px;background:#0f6b5f;color:#fff;border-radius:8px;display:flex;justify-content:space-between;align-items:center">
      <div style="font-size:14px;font-weight:bold">\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u0627\u0645</div>
      <div style="font-size:22px;font-weight:bold" dir="ltr">${money2(model.grand)} \u062C.\u0645</div>
  </div>
  ${costHtml(model.cost)}
  ${model.unpriced > 0 ? `<div style="margin-top:8px;font-size:10px;color:#6b625c">\u0641\u064A ${model.unpriced} \u0628\u0646\u062F \u0645\u0646 \u063A\u064A\u0631 \u0633\u0639\u0631\u060C \u0645\u0634 \u062F\u0627\u062E\u0644\u064A\u0646 \u0641\u064A \u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A.</div>` : ""}`;
}
// سعر المقايسة والتكلفة الفعلية والربح، في التقرير والشيت.
// Printed only when the cost was loaded: a project whose cost could not be read
// must not show a zero that reads like "it cost nothing". The takeoff is printed
// underneath as the reference it is, never as the selling price.
export function costHtml(cost) {
  if (!cost) return "";
  const contract = cost.contract_value === null || cost.contract_value === void 0 ? null : Number(cost.contract_value);
  const profit = cost.profit === null || cost.profit === void 0 ? null : Number(cost.profit);
  const loss = profit !== null && profit < 0;
  const tone = loss ? "#a33a2b" : "#0f6b5f";
  const pct = cost.profit_pct === null || cost.profit_pct === void 0 ? "" : ` (${cost.profit_pct > 0 ? "+" : ""}${num(cost.profit_pct, 2)}%)`;
  const refDiff = Number(cost.difference) || 0;
  const refPct = cost.percent === null || cost.percent === void 0 ? "" : ` (${cost.percent > 0 ? "+" : ""}${num(cost.percent, 2)}%)`;
  const line = (label, value) => `<tr><td style="padding:5px 6px;border-bottom:1px solid #ece5dd">${label}</td><td style="padding:5px 6px;border-bottom:1px solid #ece5dd;text-align:left" dir="ltr">${money2(value)}</td></tr>`;
  const items = (cost.items || [])
    .map((row) => `<tr><td style="padding:5px 6px;border-bottom:1px solid #ece5dd">${esc(row.item)}</td><td style="padding:5px 6px;border-bottom:1px solid #ece5dd;text-align:left" dir="ltr">${num(row.qty, 3)} ${esc(row.unit)}</td><td style="padding:5px 6px;border-bottom:1px solid #ece5dd;text-align:left" dir="ltr">${money2(row.cost)}</td></tr>`)
    .join("");
  return `<div style="margin-top:14px;padding:12px 14px;border:1px solid #d8d0c8;border-radius:8px;background:#fbf8f4">
      <div style="font-size:13px;font-weight:bold;margin-bottom:8px" dir="rtl">سعر المقايسة والتكلفة الفعلية والربح</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px">
        <tr>
          <td style="padding:6px;border-bottom:1px solid #e6e1dc">سعر المقايسة</td>
          <td style="padding:6px;border-bottom:1px solid #e6e1dc">التكلفة الفعلية</td>
          <td style="padding:6px;border-bottom:1px solid #e6e1dc">الربح</td>
        </tr>
        <tr>
          <td style="padding:7px 6px;font-weight:bold" dir="ltr">${contract === null ? "مش محدد" : money2(contract)}</td>
          <td style="padding:7px 6px;font-weight:bold" dir="ltr">${money2(cost.actual)}</td>
          <td style="padding:7px 6px;font-weight:bold;color:${tone}" dir="ltr">${profit === null ? "—" : `${profit > 0 ? "+" : ""}${money2(profit)}${pct}`}</td>
        </tr>
      </table>
      ${contract === null ? `<div style="margin-top:8px;font-size:10.5px;color:#8a5a2b" dir="rtl">سعر المقايسة مش محدد، فمفيش ربح متحسب.</div>` : ""}
      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:10px">
        ${line("مواد صُرفت من المخزن", cost.material)}
        ${line("مصنعية مسجلة", cost.labour)}
        ${line("مصاريف مسجلة", cost.expenses)}
      </table>
      ${(Number(cost.variations_approved) || Number(cost.variations_pending)) ? `<div style="margin-top:8px;font-size:10.5px;color:#3d3733" dir="rtl">أوامر التغيير: معتمد <span dir="ltr">${money2(cost.variations_approved || 0)}</span> ج.م · معلق <span dir="ltr">${money2(cost.variations_pending || 0)}</span> ج.م</div>` : ""}
      <div style="margin-top:10px;padding-top:8px;border-top:1px dashed #ddd3c7;font-size:10.5px;color:#6b625c" dir="rtl">
        المقايسة التقديرية (الحصر) — مرجع: <span dir="ltr">${money2(cost.takeoff)}</span> ج.م · الفعلي − الحصر: <span dir="ltr">${refDiff > 0 ? "+" : ""}${money2(refDiff)}${refPct}</span>
      </div>
      ${items ? `<div style="margin-top:10px;font-size:11px;font-weight:bold" dir="rtl">المواد اللي اتصرفت للمشروع</div>
      <table style="width:100%;border-collapse:collapse;font-size:10.5px;margin-top:4px">${items}</table>` : ""}
      ${cost.unpriced_issues > 0 ? `<div style="margin-top:8px;font-size:10px;color:#8a5a2b" dir="rtl">في ${cost.unpriced_issues} صرف مواد من غير سعر، محسوب بصفر في الفعلي.</div>` : ""}
      ${cost.unlinked_issues > 0 ? `<div style="margin-top:8px;font-size:10px;color:#8a5a2b" dir="rtl">في ${cost.unlinked_issues} صرف في المخزن من غير مشروع، مش محسوب في الفعلي. لو يخص المشروع ده، اربطه من المخازن.</div>` : ""}
    </div>`;
}

export function measure(html: string): number {
  const holder = document.createElement("div");
  holder.setAttribute("dir", "rtl");
  holder.style.cssText = `position:fixed;top:-20000px;left:-20000px;width:${CONTENT_W}px;font-family:${FONT};background:#fff;`;
  holder.innerHTML = html;
  document.body.appendChild(holder);
  const height = holder.getBoundingClientRect().height;
  document.body.removeChild(holder);
  return height;
}
export function planHtml(model) {
  if (!model.plan || !model.planMeta) return "";
  const svg = gridPlanSvg(model.plan, { maxWidth: 640 });
  const meta = model.planMeta;
  return `<div style="margin:6px 0 10px;padding:8px 10px;border:1px solid #e6dccd;border-radius:8px;background:#fffdf9">
      <div style="font-size:10px;color:#6b5847;margin-bottom:6px" dir="rtl">مخطط الشبكة والحفر والردم في كل خانة</div>
      <div style="display:flex;justify-content:center">${svg}</div>
      <div style="margin-top:6px;font-size:9px;color:#8a8078;line-height:1.7" dir="rtl">البرتقالي حفر والأزرق ردم، والرقم كمية الخانة بالمتر المكعب (تقدير بالشبكة للمراجعة، والحجم المعتمد من الجدول بطريقة TIN). الخانات الرمادية برّه حدود الرفع. مقاس الخانة ${num(model.planMeta.size, 0)} × ${num(model.planMeta.size, 0)} م · ${model.planMeta.designText || `منسوب التصميم ${num(model.planMeta.design, 3)} م`} · ${model.planMeta.bounded ? `مقصوص على حدود الموقع (${num(model.planMeta.boundaryArea, 0)} م²)` : 'على امتداد نقاط الرفع ومش على حدود الموقع'} · الخلايا المغطاة ${num(model.planMeta.cells, 0)} · والخلايا برّه حدود الرفع ${num(model.planMeta.outside, 0)} ومش داخلة في الحسبة</div>
    </div>`;
}

export function buildBlocks(model) {
  const blocks = [];
  model.sections.forEach((section) => {
    if (!section.rows.length) return;
    blocks.push({ html: sectionHeadHtml(section), height: 0, kind: "section" });
    section.rows.forEach((row) => {
      blocks.push({ html: rowHtml(row, section.title), height: 0, kind: "row" });
    });
    blocks.push({ html: subtotalHtml(section), height: 0, kind: "subtotal" });
    if (section.id === "concrete" && model.mix && model.mix.filled) {
      blocks.push({ html: mixHtml(model.mix), height: 0, kind: "mix" });
    }
    const notes = notesHtml(section);
    if (notes) blocks.push({ html: notes, height: 0, kind: "notes" });
    if (section.id === "grid" && model.plan) {
      blocks.push({ html: planHtml(model), height: 0, kind: "plan" });
    }
  });
  blocks.push({ html: grandHtml(model), height: 0, kind: "grand" });
  blocks.forEach((block) => {
    block.height = measure(block.html);
  });
  return blocks;
}
export function paginate(blocks, cover) {
  const pages = [];
  let current = [cover];
  let used = cover.height;
  let lastKind = "cover";
  blocks.forEach((block) => {
    if (used + block.height > CONTENT_H && current.length) {
      pages.push(current);
      current = [];
      used = 0;
      if (lastKind === "row") {
        const head = { html: tableHeadHtml(), height: 0, kind: "head" };
        head.height = measure(head.html);
        current.push(head);
        used += head.height;
      }
    }
    current.push(block);
    used += block.height;
    lastKind = block.kind;
  });
  if (current.length) pages.push(current);
  return pages;
}
export function pageHtml(model, blocks, index, total) {
  const body = blocks.map((block) => block.html).join("");
  return `<div xmlns="http://www.w3.org/1999/xhtml" dir="rtl" style="position:relative;width:${PAGE_W}px;height:${PAGE_H}px;box-sizing:border-box;padding:${MARGIN}px;background:#ffffff;font-family:${FONT};color:#1c1917">
      ${body}
      <div style="position:absolute;bottom:18px;left:${MARGIN}px;right:${MARGIN}px;display:flex;justify-content:space-between;font-size:9px;color:#8a8078;border-top:1px solid #e6e1dc;padding-top:6px">
          <span dir="rtl">${esc(model.owner)}</span>
          <span>${esc(model.title)} \xB7 ${esc(model.date)}</span>
          <span dir="ltr">${index + 1} / ${total}</span>
      </div>
  </div>`;
}
export function rasterize(html: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`;
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = PAGE_W * SCALE;
      canvas.height = PAGE_H * SCALE;
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("no canvas"));
        return;
      }
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    image.onerror = () => reject(new Error("render failed"));
    image.src = url;
  });
}
export function jpegBytes(canvas) {
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
export function pdfFromPages(images) {
  const parts = [];
  let offset = 0;
  const offsets = [];
  const encoder = new TextEncoder();
  const writeText = (text) => {
    const bytes = encoder.encode(text);
    parts.push(bytes);
    offset += bytes.length;
  };
  writeText("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const startObject = (id, header) => {
    offsets[id] = offset;
    writeText(`${id} 0 obj
${header}
`);
  };
  const endObject = () => writeText("endobj\n");
  startObject(1, "<< /Type /Catalog /Pages 2 0 R >>");
  endObject();
  const kids = images.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  startObject(2, `<< /Type /Pages /Kids [${kids}] /Count ${images.length} >>`);
  endObject();
  const streamOf = (bytes) => {
    const data = new Uint8Array(bytes.length + 1);
    data.set(bytes);
    data[bytes.length] = 10;
    return data;
  };
  images.forEach((image, index) => {
    const pageId = 3 + index * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    startObject(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    endObject();
    const content = streamOf(encoder.encode("q 595.28 0 0 841.89 0 0 cm /Im0 Do Q"));
    startObject(contentId, `<< /Length ${content.length} >>
stream`);
    parts.push(content);
    offset += content.length;
    writeText("\nendstream\n");
    endObject();
    const data = streamOf(image.bytes);
    startObject(
      imageId,
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>
stream`
    );
    parts.push(data);
    offset += data.length;
    writeText("\nendstream\n");
    endObject();
  });
  const xrefOffset = offset;
  const count = 3 + images.length * 3;
  let xref = `xref
0 ${count}
0000000000 65535 f 
`;
  for (let id = 1; id < count; id += 1) {
    xref += `${String(offsets[id] || 0).padStart(10, "0")} 00000 n 
`;
  }
  writeText(xref);
  writeText(`trailer
<< /Size ${count} /Root 1 0 R >>
startxref
${xrefOffset}
%%EOF
`);
  return new Blob(parts, { type: "application/pdf" });
}
export async function buildPdf(model) {
  model = { ...model, logo: await logoDataUri(model.logo) };
  const cover = { html: coverHtml(model), height: 0, kind: "cover" };
  cover.height = measure(cover.html);
  const blocks = buildBlocks(model);
  const pages = paginate(blocks, cover);
  const images = [];
  for (let index = 0; index < pages.length; index += 1) {
    const canvas = await rasterize(pageHtml(model, pages[index], index, pages.length));
    images.push({ bytes: jpegBytes(canvas), width: canvas.width, height: canvas.height });
  }
  return pdfFromPages(images);
}
export const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(bytes) {
  let crc = 4294967295;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
export function zip(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 67324752, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 2048, true);
    view.setUint16(8, 0, true);
    view.setUint16(10, 0, true);
    view.setUint16(12, 0, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, file.data);
    const dir = new Uint8Array(46 + nameBytes.length);
    const dview = new DataView(dir.buffer);
    dview.setUint32(0, 33639248, true);
    dview.setUint16(4, 20, true);
    dview.setUint16(6, 20, true);
    dview.setUint16(8, 2048, true);
    dview.setUint16(10, 0, true);
    dview.setUint16(12, 0, true);
    dview.setUint16(14, 0, true);
    dview.setUint32(16, crc, true);
    dview.setUint32(20, file.data.length, true);
    dview.setUint32(24, file.data.length, true);
    dview.setUint16(28, nameBytes.length, true);
    dview.setUint16(30, 0, true);
    dview.setUint16(32, 0, true);
    dview.setUint16(34, 0, true);
    dview.setUint16(36, 0, true);
    dview.setUint32(38, 0, true);
    dview.setUint32(42, offset, true);
    dir.set(nameBytes, 46);
    central.push(dir);
    offset += local.length + file.data.length;
  });
  let centralSize = 0;
  central.forEach((dir) => {
    chunks.push(dir);
    centralSize += dir.length;
  });
  const end = new Uint8Array(22);
  const eview = new DataView(end.buffer);
  eview.setUint32(0, 101010256, true);
  eview.setUint16(8, files.length, true);
  eview.setUint16(10, files.length, true);
  eview.setUint32(12, centralSize, true);
  eview.setUint32(16, offset, true);
  chunks.push(end);
  return new Blob(chunks, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
export function column(index) {
  let name = "";
  let n = index;
  while (n >= 0) {
    name = String.fromCharCode(65 + n % 26) + name;
    n = Math.floor(n / 26) - 1;
  }
  return name;
}
export function round2(value) {
  if (value === null || value === void 0 || !Number.isFinite(value)) return null;
  return Math.round(value * 100) / 100;
}
export function cellXml(ref, cell) {
  const style = cell && cell.s ? ` s="${cell.s}"` : "";
  if (!cell || cell.v === null || cell.v === void 0 || cell.v === "") return `<c r="${ref}"${style}/>`;
  if (typeof cell.v === "number") return `<c r="${ref}"${style}><v>${cell.v}</v></c>`;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(cell.v)}</t></is></c>`;
}
export function sheetXml(rows, widths, options: any = {}) {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((cell, cellIndex) => cellXml(`${column(cellIndex)}${rowIndex + 1}`, cell)).join("");
    const tall = options.heights && options.heights[rowIndex + 1];
    const size = tall ? ` ht="${tall}" customHeight="1"` : "";
    return `<row r="${rowIndex + 1}"${size}>${cells}</row>`;
  }).join("");
  const cols = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  const freeze = options.freeze ? `<pane ySplit="${options.freeze}" topLeftCell="A${options.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : "";
  const filter = options.filter ? `<autoFilter ref="${options.filter}"/>` : "";
  const drawing = options.drawing === false ? "" : '<drawing r:id="rId1"/>';
  const selected = options.selected === false ? "" : ' tabSelected="1"';
  // a sheet that is meant to be printed is fitted to one page wide instead of
  // spilling its last columns onto a second page
  const fit = options.print
    ? `<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.45" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${options.landscape === false ? "portrait" : "landscape"}" fitToWidth="1" fitToHeight="0"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${options.print ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : ''}<sheetViews><sheetView rightToLeft="1"${selected} workbookViewId="0">${freeze}</sheetView></sheetViews><cols>${cols}</cols><sheetData>${body}</sheetData>${filter}${fit}${drawing}</worksheet>`;
}
export function logoBytes(dataUri) {
  const comma = String(dataUri || "").indexOf(",");
  if (comma === -1) return null;
  try {
    const binary = atob(dataUri.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch (error) {
    return null;
  }
}

// The grid as a sheet: the same layout as the plan, one row per north band and
// one column per east band, each cell carrying its volume and the colour that
// says cut, fill or outside the survey.
export function gridSheetRows(plan, meta) {
  const rows = [];
  rows.push([null, null, { v: "\u0645\u062E\u0637\u0637 \u0627\u0644\u0634\u0628\u0643\u0629 \u0648\u0627\u0644\u062D\u0641\u0631 \u0648\u0627\u0644\u0631\u062F\u0645", s: 2 }]);
  rows.push([null, null, { v: `\u0645\u0642\u0627\u0633 \u0627\u0644\u062E\u0627\u0646\u0629 ${num(meta.size, 0)} \xD7 ${num(meta.size, 0)} \u0645 \xB7 ${meta.designText || `\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 ${num(meta.design, 3)} \u0645`}`, s: 1 }]);
  rows.push([null, null, { v: `\u062D\u0641\u0631 ${round2(meta.cut)} \u0645\xB3 \xB7 \u0631\u062F\u0645 ${round2(meta.fill)} \u0645\xB3 \xB7 \u0627\u0644\u0635\u0627\u0641\u064A ${round2(Math.abs(meta.net))} \u0645\xB3 ${meta.net >= 0 ? "\u062D\u0641\u0631" : "\u0631\u062F\u0645"} \xB7 \u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${round2(meta.area)} \u0645\xB2`, s: 1 }]);
  if (meta.gridCut || meta.gridFill) {
    // the cell rows below are the grid estimate, not the TIN figure above: say so
    // on its own line so the sheet never looks like it disagrees with itself
    rows.push([null, null, { v: `\u062A\u0642\u062F\u064A\u0631 \u0628\u0627\u0644\u0634\u0628\u0643\u0629 (${round2(meta.cells)} \u062E\u0627\u0646\u0629): \u062D\u0641\u0631 ${round2(meta.gridCut)} \u0645\xB3 \xB7 \u0631\u062F\u0645 ${round2(meta.gridFill)} \u0645\xB3 \u2014 \u0648\u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0645\u0639\u062A\u0645\u062F \u0647\u0648 \u0627\u0644\u0630\u064A \u0641\u0648\u0642\u0647 \u0628\u0637\u0631\u064A\u0642\u0629 TIN`, s: 1 }]);
  }
  if (meta.check) {
    rows.push([null, null, { v: `\u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0631\u0642\u0645 \u0628\u0637\u0631\u064A\u0642\u0629 \u062B\u0627\u0646\u064A\u0629: ${meta.check}`, s: 1 }]);
  }
  rows.push([]);
  const header: { v?: string | number; s: number }[] = [{ v: "N \\ E", s: 9 }];
  for (let i = 0; i < plan.cols; i += 1) header.push({ v: round2(plan.originE + (i + 0.5) * plan.size), s: 9 });
  rows.push(header);
  for (let j = plan.rows - 1; j >= 0; j -= 1) {
    const line: { v?: string | number; s: number }[] = [{ v: round2(plan.originN + (j + 0.5) * plan.size), s: 9 }];
    for (let i = 0; i < plan.cols; i += 1) {
      const cell = plan.cells.find((item) => item.i === i && item.j === j);
      if (!cell || !cell.inside) line.push({ s: 8 });
      else if (cell.cut > 0) line.push({ v: round2(cell.cut), s: 6 });
      else if (cell.fill > 0) line.push({ v: -round2(cell.fill), s: 7 });
      else line.push({ v: 0, s: 6 });
    }
    rows.push(line);
  }
  // the sum of the cells printed right above, so the sheet proves its own total
  // instead of asking the reader to trust a number written at the top
  let cellCut = 0;
  let cellFill = 0;
  let cellCount = 0;
  for (const cell of plan.cells) {
    if (!cell.inside || cell.covered === false) continue;
    cellCut += cell.cut;
    cellFill += cell.fill;
    cellCount += 1;
  }
  rows.push([]);
  rows.push([null, null, { v: `مجموع الخانات في الورقة (${round2(cellCount)} خانة): حفر ${round2(cellCut)} م³ · ردم ${round2(cellFill)} م³`, s: 1 }]);
  // the finished levels behind those cells: one more band block, so a sloped
  // street can be read off the sheet cell by cell and not just as a total
  if (meta.designSurface) {
    rows.push([]);
    rows.push([null, null, { v: `مناسيب التشطيب (م) — من ملف «${meta.designSurface}» · ${round2(meta.designSurfacePoints)} نقطة · من ${num(meta.designMin, 3)} لـ ${num(meta.designMax, 3)} م`, s: 2 }]);
    const designHeader: { v?: string | number; s: number }[] = [{ v: "N \\ E", s: 9 }];
    for (let i = 0; i < plan.cols; i += 1) designHeader.push({ v: round2(plan.originE + (i + 0.5) * plan.size), s: 9 });
    rows.push(designHeader);
    for (let j = plan.rows - 1; j >= 0; j -= 1) {
      const line: { v?: string | number; s: number }[] = [{ v: round2(plan.originN + (j + 0.5) * plan.size), s: 9 }];
      for (let i = 0; i < plan.cols; i += 1) {
        const cell = plan.cells.find((item) => item.i === i && item.j === j);
        if (!cell || !cell.inside || cell.covered === false || cell.design === null || cell.design === undefined) line.push({ s: 8 });
        else line.push({ v: round2(cell.design * 1000) / 1000, s: 6 });
      }
      rows.push(line);
    }
    if (meta.designUncovered > 0) {
      rows.push([null, null, { v: `الخانات الرمادية: ${round2(meta.designUncovered)} م² جوّه الموقع بس برّه سطح التشطيب — مش داخلة في الحفر ولا الردم`, s: 1 }]);
    }
  }
  rows.push([]);
  rows.push([null, null, { v: "\u0627\u0644\u0628\u0631\u062A\u0642\u0627\u0644\u064A \u062D\u0641\u0631 \xB7 \u0627\u0644\u0623\u0632\u0631\u0642 \u0631\u062F\u0645 (\u0628\u0627\u0644\u0633\u0627\u0644\u0628) \xB7 \u0627\u0644\u0631\u0645\u0627\u062F\u064A \u0628\u0631\u0651\u0647 \u062D\u062F\u0648\u062F \u0627\u0644\u0631\u0641\u0639", s: 1 }]);
  return rows;
}

export async function buildXlsx(model) {
  model = { ...model, logo: await logoDataUri(model.logo) };
  const encoder = new TextEncoder();
  const widths = [17, 22, 8, 8, 8, 9, 16, 11, 8, 12, 12, 12, 14];
  const header = [
    "\u0627\u0644\u0642\u0633\u0645",
    "\u0627\u0644\u0628\u0646\u062F",
    "\u0627\u0644\u0639\u062F\u062F",
    "\u0627\u0644\u0637\u0648\u0644",
    "\u0627\u0644\u0639\u0631\u0636",
    "\u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639",
    "\u0627\u0644\u0642\u0637\u0631/\u0627\u0644\u0645\u0642\u0627\u0633",
    "\u0627\u0644\u0643\u0645\u064A\u0629",
    "\u0627\u0644\u0648\u062D\u062F\u0629",
    "\u0633\u0639\u0631 \u0627\u0644\u0648\u062D\u062F\u0629",
    "\u0627\u0644\u0645\u0648\u0627\u062F",
    "\u0627\u0644\u0645\u0635\u0646\u0639\u064A\u0629",
    "\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A"
  ];
  const rows = [];
  rows.push([null, null, { v: model.title, s: 2 }]);
  if (model.project) rows.push([null, null, { v: "\u0627\u0644\u0645\u0634\u0631\u0648\u0639: " + model.project, s: 4 }]);
  rows.push([null, null, { v: model.company, s: 1 }]);
  rows.push([null, null, { v: model.owner, s: 4 }]);
  rows.push([null, null, { v: model.phone, s: 5 }]);
  rows.push([null, null, { v: "\u062A\u0627\u0631\u064A\u062E \u0627\u0644\u062A\u0642\u0631\u064A\u0631: " + model.date, s: 1 }]);
  if (model.author) rows.push([null, null, { v: "\u0623\u0639\u062F\u0651\u0647: " + model.author, s: 1 }]);
  if (model.signedIn) rows.push([null, null, { v: "\u0628\u062F\u0621 \u0627\u0644\u062C\u0644\u0633\u0629: " + model.signedIn, s: 1 }]);
  rows.push([null, null, { v: "\u062C\u062F\u0648\u0644 \u0627\u0644\u062D\u0635\u0631: \u0643\u0644 \u0628\u0646\u062F \u0641\u064A \u0633\u0637\u0631\u060C \u0628\u0623\u0628\u0639\u0627\u062F\u0647 \u0648\u0643\u0645\u064A\u062A\u0647 \u0648\u0633\u0639\u0631\u0647", s: 1 }]);
  rows.push([]);
  rows.push(header.map((label) => ({ v: label, s: 3 })));
  const firstItemRow = rows.length + 1;
  let lastItemRow = firstItemRow - 1;
  const used = model.sections.filter((section) => section.rows.length > 0);
  used.forEach((section) => {
    const bracketsUsed = new Set(section.rows.map((row) => row.bracket)).size;
    section.rows.forEach((row) => {
      const base = bracketsUsed > 1 && row.bracket ? `${row.item} \xB7 \u0642\u0648\u0633 ${row.bracket}` : row.item;
      const label = row.note ? `${base} \u2014 ${row.note}` : base;
      rows.push([
        { v: section.title },
        { v: label },
        { v: round2(row.count === void 0 ? null : row.count) },
        { v: round2(row.len === void 0 ? null : row.len) },
        { v: round2(row.wid === void 0 ? null : row.wid) },
        { v: round2(row.hgt === void 0 ? null : row.hgt) },
        { v: row.size === void 0 ? null : row.size },
        { v: round2(row.qty) },
        { v: row.unit },
        { v: round2(row.price) },
        { v: round2(row.material) },
        { v: round2(row.labor) },
        { v: round2(row.cost) }
      ]);
      lastItemRow = rows.length;
    });
    const groups = (section.groups || []).filter((group) => group.qty > 0);
    if (groups.length > 1) {
      rows.push([{ v: `\u0645\u0644\u062E\u0635 ${section.title}`, s: 1 }]);
      groups.forEach((group) => {
        rows.push([
          { v: group.label },
          null,
          null,
          null,
          null,
          null,
          null,
          { v: round2(group.qty) },
          { v: group.unit },
          null,
          null,
          null,
          { v: group.cost > 0 ? round2(group.cost) : null }
        ]);
      });
    }
    (section.notes || []).forEach((note) => {
      rows.push([{ v: note }]);
    });
  });
  rows.push([]);
  used.forEach((section) => {
    rows.push([{ v: `\u0625\u062C\u0645\u0627\u0644\u064A ${section.title}`, s: 1 }, null, null, null, null, null, null, null, null, null, null, null, { v: round2(section.subtotal), s: 1 }]);
  });
  if (model.mix && model.mix.filled) {
    rows.push([]);
    rows.push([{ v: "\u062E\u0644\u0637\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628", s: 1 }, null, null, null, null, null, null, null, null, null, { v: round2(model.mix.total), s: 1 }]);
    rows.push([
      { v: "\u0628\u0646\u062F \u0627\u0644\u062E\u0644\u0637\u0629", s: 3 },
      { v: "\u0627\u0644\u0643\u0645\u064A\u0629", s: 3 },
      { v: "\u0627\u0644\u0648\u062D\u062F\u0629", s: 3 },
      { v: "\u0627\u0644\u0633\u0639\u0631", s: 3 },
      { v: "\u0648\u062D\u062F\u0629 \u0627\u0644\u0633\u0639\u0631", s: 3 },
      { v: "\u0627\u0644\u062A\u0643\u0644\u0641\u0629", s: 3 }
    ]);
    model.mix.lines.forEach((line) => {
      rows.push([
        { v: line.label },
        { v: round2(line.qty) },
        { v: line.unit },
        { v: round2(line.price) },
        { v: line.priceUnit },
        { v: round2(line.cost) }
      ]);
    });
    rows.push([{ v: "\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 (\u062C.\u0645 / \u0645\xB3)", s: 1 }, null, null, null, null, { v: round2(model.mix.total), s: 1 }]);
    rows.push([{ v: "\u0625\u062C\u0645\u0627\u0644\u064A \u0643\u0645\u064A\u0629 \u0627\u0644\u062E\u0631\u0633\u0627\u0646\u0629 (\u0645\xB3)", s: 1 }, null, null, null, null, { v: round2(model.mix.qty), s: 1 }]);
    rows.push([{ v: "\u0625\u062C\u0645\u0627\u0644\u064A \u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u062E\u0631\u0633\u0627\u0646\u0629 (\u062C.\u0645)", s: 1 }, null, null, null, null, { v: round2(model.mix.cost), s: 1 }]);
  }
  rows.push([]);
  rows.push([
    { v: "\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u0627\u0645", s: 1 },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { v: round2(model.grand), s: 1 }
  ]);
  if (model.unpriced > 0) {
    rows.push([{ v: `\u0641\u064A ${model.unpriced} \u0628\u0646\u062F \u0645\u0646 \u063A\u064A\u0631 \u0633\u0639\u0631\u060C \u0645\u0634 \u062F\u0627\u062E\u0644\u064A\u0646 \u0641\u064A \u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A.` }]);
  }
  // the actual cost beside the takeoff, under the grand total in the same sheet
  if (model.cost) {
    const cost = model.cost;
    rows.push([]);
    rows.push([{ v: "سعر المقايسة والتكلفة الفعلية والربح", s: 3 }, null, null, null, null, null, null, null, null, null, null, null, { v: "القيمة", s: 3 }]);
    rows.push([
      { v: "سعر المقايسة", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
      { v: cost.contract_value === null || cost.contract_value === void 0 ? "مش محدد" : round2(cost.contract_value), s: 1 }
    ]);
    rows.push([
      { v: "التكلفة الفعلية", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
      { v: round2(cost.actual), s: 1 }
    ]);
    rows.push([
      { v: "الربح", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
      { v: cost.profit === null || cost.profit === void 0 ? "—" : round2(cost.profit), s: 1 }
    ]);
    if (cost.profit_pct !== null && cost.profit_pct !== void 0) {
      rows.push([
        { v: "نسبة الربح من المقايسة %", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
        { v: round2(cost.profit_pct), s: 1 }
      ]);
    }
    if (Number(cost.variations_approved) || Number(cost.variations_pending)) {
      rows.push([
        { v: "أوامر التغيير — معتمد", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
        { v: round2(cost.variations_approved || 0), s: 1 }
      ]);
      rows.push([
        { v: "أوامر التغيير — معلق", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
        { v: round2(cost.variations_pending || 0), s: 1 }
      ]);
    }
    rows.push([
      { v: "المقايسة التقديرية (الحصر) — مرجع", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
      { v: round2(cost.takeoff), s: 1 }
    ]);
    rows.push([
      { v: "الفعلي − الحصر (مرجع)", s: 1 }, null, null, null, null, null, null, null, null, null, null, null,
      { v: round2(cost.difference), s: 1 }
    ]);
    rows.push([{ v: "\u0645\u0648\u0627\u062F \u0645\u0646 \u0627\u0644\u0645\u062E\u0632\u0646", s: 1 }, null, null, null, null, null, null, null, null, null, null, null, { v: round2(cost.material), s: 1 }]);
    rows.push([{ v: "\u0645\u0635\u0646\u0639\u064A\u0629 \u0645\u0633\u062C\u0644\u0629", s: 1 }, null, null, null, null, null, null, null, null, null, null, null, { v: round2(cost.labour), s: 1 }]);
    rows.push([{ v: "\u0645\u0635\u0627\u0631\u064A\u0641 \u0645\u0633\u062C\u0644\u0629", s: 1 }, null, null, null, null, null, null, null, null, null, null, null, { v: round2(cost.expenses), s: 1 }]);
    if (cost.unlinked_issues > 0) {
      rows.push([{ v: `\u0641\u064A ${cost.unlinked_issues} \u0635\u0631\u0641 \u0645\u0646 \u063A\u064A\u0631 \u0645\u0634\u0631\u0648\u0639\u060C \u0645\u0634 \u0645\u062D\u0633\u0648\u0628 \u0641\u064A \u0627\u0644\u0641\u0639\u0644\u064A.` }]);
    }
    (cost.items || []).forEach((row) => {
      rows.push([{ v: "\u0645\u0648\u0627\u062F \u0645\u0646 \u0627\u0644\u0645\u062E\u0632\u0646" }, { v: row.item }, null, null, null, null, null, { v: round2(row.qty) }, { v: row.unit }, null, null, null, { v: round2(row.cost) }]);
    });
  }
  const filter = lastItemRow >= firstItemRow ? `A${firstItemRow}:M${lastItemRow}` : void 0;
  const files = [
    {
      name: "[Content_Types].xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${model.plan ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : ''}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`)
    },
    {
      name: "_rels/.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`)
    },
    {
      name: "xl/workbook.xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="\u0627\u0644\u062D\u0635\u0631" sheetId="1" r:id="rId1"/>${model.plan ? '<sheet name="\u0627\u0644\u0634\u0628\u0643\u0629" sheetId="2" r:id="rId3"/>' : ''}</sheets></workbook>`)
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${model.plan ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' : ''}</Relationships>`)
    },
    {
      name: "xl/styles.xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="5"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font><font><b/><sz val="16"/><color rgb="FF2A1810"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FF2A1810"/><name val="Arial"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2EDE7"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF6D9C6"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFCFD9E8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFE9E1"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD8D0C8"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs></styleSheet>`)
    },
    { name: "xl/worksheets/sheet1.xml", data: encoder.encode(sheetXml(rows, widths, { freeze: 7, filter, heights: { 1: 20, 3: 22, 4: 17 } })) },
    {
      name: "xl/worksheets/_rels/sheet1.xml.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`)
    },
    {
      name: "xl/drawings/drawing1.xml",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="1524000" cy="952500"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="\u0634\u0639\u0627\u0631 \u0627\u0644\u0645\u0628\u0627\u0646\u064A"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1524000" cy="952500"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`)
    },
    ...(model.plan
      ? [{
          name: "xl/worksheets/sheet2.xml",
          data: encoder.encode(
            sheetXml(gridSheetRows(model.plan, model.planMeta), [14, ...new Array(model.plan.cols).fill(7)], { drawing: false, selected: false }),
          ),
        }]
      : []),
    {
      name: "xl/drawings/_rels/drawing1.xml.rels",
      data: encoder.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>`)
    }
  ];
  const logo = logoBytes(model.logo);
  if (logo) files.push({ name: "xl/media/logo.png", data: logo });
  return zip(files);
}
export function readBase64(blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const comma = result.indexOf(",");
      resolve(comma === -1 ? "" : result.slice(comma + 1));
    };
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}
export async function saveBlob(blob, filename) {
  const bridge = window.AndroidSaver;
  if (bridge && typeof bridge.saveBlob === "function") {
    try {
      const base64 = await readBase64(blob);
      if (!base64) return false;
      bridge.saveBlob(filename, base64, blob.type || "application/octet-stream");
      return true;
    } catch (error) {
      return false;
    }
  }
  const nl = window.Neutralino;
  if (nl) {
    try {
      if (!window.__nlReady) {
        try { nl.init(); } catch (e) {}
        window.__nlReady = true;
      }
      if (nl.os && nl.filesystem) {
        const buf = await blob.arrayBuffer();
        let dir = "";
        try { dir = await nl.os.getPath("downloads"); } catch (e) { dir = ""; }
        const folder = dir ? dir + "/HasrShamel" : "";
        if (folder) { try { await nl.filesystem.createDirectory(folder); } catch (e) {} }
        const target = folder ? folder + "/" + filename : filename;
        await nl.filesystem.writeBinaryFile(target, new Uint8Array(buf));
        return true;
      }
    } catch (error) {
      return false;
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch (error) {
      }
    }, 5e3);
    return true;
  } catch (error) {
    return false;
  }
}
export function inFrame() {
  try {
    return window.self !== window.top;
  } catch (error) {
    return true;
  }
}

// ../tmp/offline/shim-jsx.js
