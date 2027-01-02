import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ICON_DATA_URI } from './lib/icon';
import { BRAND } from './brand';
import { arError } from './lib/errors';
import { lineDetail, lineTitle, normalize, reportModelFrom } from './lib/model';
import { useAuth } from './auth/AuthProvider';
import { useTakeoffProject } from './data/useTakeoffProject';
import { ProjectsBar } from './components/ProjectsBar';
import { OwnerPanel, ReviewView } from './components/OwnerPanel';
import { WarehouseView } from './components/WarehouseView';
import { CostView } from './components/CostView';
import { CertificatesView } from './components/CertificatesView';
import { VariationsView } from './components/VariationsView';
import { AuditView } from './components/AuditView';
import { QualityView } from './components/QualityView';
import { AccountMenu } from './components/AccountMenu';
import { TopBar } from './components/TopBar';
import type { FinanceItem } from './components/FinanceMenu';
import { ConflictPanel } from './components/ConflictPanel';
import { SurveyImport } from './components/GridSurvey';
import { fetchMyAccess, fetchOrgOverview, type MyAccess, type OrgOverview, type OrgProject } from './data/org';
import { deleteProject, listProjectBin, loadProjectDoc, restoreProject } from './data/projects';
import { unreadCount } from './data/quality';
import { recordReport, type ReportStamp } from './data/reports';
import { fetchInterlockRates, fetchPileRates, rateKey, saveInterlockRate, savePileRate } from './data/rates';
import type { WireDoc } from './data/doc';
import {
    Callout, Caption, Closing, FileButton, FileCard, Group, Header, Paragraph,
} from './ui/FileKit';
import {
    CARP_BANDS,
    carpBand,
    CONCRETE_ELEMENTS,
    DIA_MAX,
    DIA_MIN,
    ELEC_BANDS,
    FINISH_BANDS,
    REBAR_DIAMETERS,
    SECTIONS,
    SECTION_IDS,
    bracketTotals,
    concreteElement,
    countPhrase,
    elecBand,
    fillKindOf,
    fillMixCost,
    fillType,
    finishBand,
    finishSize,
    fmt,
    INTERLOCK_THICKNESS,
    INTERLOCK_TILES,
    interlockThickness,
    interlockPerM2,
    interlockPavers,
    interlockQty,
    interlockSand,
    interlockArea,
    isPile,
    PILE_TYPES,
    pileType,
    pileParts,
    pilePartRate,
    pilePartQty,
    pilePartUnit,
    pilePartText,
    PILE_MIX_DEFAULTS,
    pileMixOf,
    pileMixCost,
    mixLines,
    MIX_PARTS,
    pileRatio,
    pilePartsCost,
    pileUnitPrice,
    pileDiaCm,
    pileDepth,
    pileVol,
    lineLaborCost,
    lineMaterialCost,
    grandTotal,
    gridCalc,
    itemsPhrase,
    lineCost,
    lineDigits,
    lineQty,
    lineUnit,
    money,
    parseNum,
    partsText,
    priceNum,
    reportText,
    sectionDef,
    sectionGroups,
    sectionHeadline,
    sectionNotes,
    sectionSummary,
    settingsOf,
    sizeLabel,
} from './lib/calc';
import { inFrame, num } from './lib/frame';
import {
    useTakeoffState,
} from './lib/store';

var OWNER = BRAND.owner;
var OWNER_PHONE = BRAND.ownerPhone;
var APP_TITLE = BRAND.title;
var COMPANY = BRAND.company;
var STORE_KEY = "unified-takeoff.v1";
var EMPTY = {
  active: "rebar",
  rebar: { brackets: [{ id: "rebar-b1", lines: [] }], activeId: "rebar-b1", lap: "", wastage: "", price: "" },
  concrete: { brackets: [{ id: "concrete-b1", lines: [] }], activeId: "concrete-b1", wastage: "", price: "", totalQty: "", mix: {} },
  finishing: { brackets: [{ id: "finishing-b1", lines: [] }], activeId: "finishing-b1", wastage: "" },
  carp: { brackets: [{ id: "carp-b1", lines: [] }], activeId: "carp-b1", wastage: "" },
  elec: { brackets: [{ id: "elec-b1", lines: [] }], activeId: "elec-b1", wastage: "" }
};
var EMPTY_DRAFTS = {
  grid: { count: "", len: "", wid: "", hgt: "", price: "" },
  rebar: { dia: "16", count: "", len: "" },
  concrete: { type: "qawaed", pile: "bentonite", count: "", len: "", wid: "", hgt: "", dia: "", price: "", labor: "", parts: {}, ratios: {}, pileMix: { ...PILE_MIX_DEFAULTS } },
  finishing: {
    band: "ceramic", count: "", len: "", wid: "", price: "", labor: "",
    area: "", tileLen: "20", tileWid: "20", waste: "5", kerb: "", sandThk: "5", thk: "6"
  },
  carp: { band: "door_int", count: "", len: "", wid: "", price: "", labor: "" },
  elec: { band: "lighting", count: "", len: "", size: "", price: "" },
  dig: { count: "", len: "", wid: "", hgt: "", price: "" },
  fill: { type: "sand", count: "", len: "", wid: "", hgt: "", price: "" }
};
var NOTES = {
  grid: "\u0627\u0643\u062A\u0628 \u0643\u0644 \u0642\u0631\u0627\u0621\u0627\u062A \u0627\u0644\u0645\u0646\u0627\u0633\u064A\u0628 \u0645\u0631\u0629 \u0648\u0627\u062D\u062F\u0629\u060C \u0648\u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062C \u0628\u064A\u062C\u0645\u0639\u0647\u0627 \u0648\u064A\u0642\u0633\u0645 \u0639\u0644\u0649 \u0639\u062F\u062F\u0647\u0627\u060C \u0648\u062A\u0637\u0631\u062D \u0645\u0646\u0647\u0627 \u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062D\u0641\u0631 \u0648\u062A\u0636\u0631\u0628 \u0641\u064A \u0645\u0633\u0627\u062D\u0629 \u0627\u0644\u0645\u0648\u0642\u0639.",
  rebar: "\u0627\u0644\u0642\u0637\u0631 \u0648\u0627\u0644\u0639\u062F\u062F \u0648\u0627\u0644\u0637\u0648\u0644 \u0628\u0627\u0644\u0645\u062A\u0631\u060C \u0648\u0627\u0644\u0648\u0632\u0646 \u0628\u0627\u0644\u0643\u064A\u0644\u0648 \u0639\u0644\u0649 \u0637\u0648\u0644. \u0633\u0639\u0631 \u0627\u0644\u0637\u0646 \u0627\u062E\u062A\u064A\u0627\u0631\u064A.",
  concrete: "كل سطر عنصر بعدد وأبعاد بالمتر: الخوازيق بالعدد والقطر والعمق وحجمها أسطوانة، وحوائط الساند بالطول والارتفاع والسمك، والباقي عدد × طول × عرض × ارتفاع.",
  dig: "\u0627\u0644\u062D\u062C\u0645 = \u0627\u0644\u0639\u062F\u062F \xD7 \u0627\u0644\u0637\u0648\u0644 \xD7 \u0627\u0644\u0639\u0631\u0636 \xD7 \u0627\u0644\u0639\u0645\u0642\u060C \u0648\u0645\u0639\u0627\u0645\u0644 \u0627\u0644\u0627\u0646\u062A\u0641\u0627\u0634 \u0627\u062E\u062A\u064A\u0627\u0631\u064A \u0648\u0628\u064A\u0632\u0648\u062F \u0627\u0644\u0643\u0645\u064A\u0629 \u0627\u0644\u0644\u064A \u0628\u064A\u062A\u062D\u0633\u0628 \u0639\u0644\u064A\u0647\u0627 \u0627\u0644\u0633\u0639\u0631 \u0648\u0627\u0644\u0645\u0635\u0646\u0639\u064A\u0629.",
  fill: "\u0627\u0644\u062D\u062C\u0645 = \u0627\u0644\u0639\u062F\u062F \xD7 \u0627\u0644\u0637\u0648\u0644 \xD7 \u0627\u0644\u0639\u0631\u0636 \xD7 \u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639\u060C \u0648\u0627\u0644\u062E\u0644\u0637\u0629 \u0628\u0646\u0633\u0628\u0629 \u0631\u0645\u0644 \u0648\u0631\u0643\u0627\u0645 \u0648\u0633\u0639\u0631 \u0643\u0644 \u0648\u0627\u062D\u062F\u060C \u0648\u0645\u0639\u0627\u0645\u0644 \u0627\u0644\u062F\u0645\u0643 \u0627\u062E\u062A\u064A\u0627\u0631\u064A.",
  finishing: "\u0643\u0644 \u0628\u0646\u062F \u0628\u0648\u062D\u062F\u062A\u0647: \u0627\u0644\u0645\u0633\u0627\u062D\u0627\u062A \u0628\u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0631\u0628\u0639 \u0648\u0627\u0644\u0639\u062F\u062F \u0628\u0627\u0644\u0642\u0637\u0639\u0629.",
  elec: "\u0627\u0644\u0646\u0642\u0637 \u0648\u0627\u0644\u0642\u0637\u0639 \u0628\u0627\u0644\u0639\u062F\u062F\u060C \u0648\u0627\u0644\u0645\u0648\u0627\u0633\u064A\u0631 \u0648\u0627\u0644\u0623\u0633\u0644\u0627\u0643 \u0628\u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0637\u0648\u0644\u064A \u0645\u0639 \u0627\u0644\u0642\u0637\u0631 \u0623\u0648 \u0627\u0644\u0645\u0642\u0627\u0633.",
  carp: "كل بند بوحدته: الأبواب بالعدد، والشبابيك والدواليب بالمتر المربع أو الطولي، والمطابخ بالمتر الطولي. والسعر والمصنعية على الوحدة."
};
var EMPTY_PROMPT = {
  grid: "\u0627\u0643\u062A\u0628 \u0627\u0644\u0642\u0631\u0627\u0621\u0627\u062A \u0641\u064A \u0627\u0644\u062E\u0627\u0646\u0629 \u0641\u0648\u0642.",
  rebar: "\u0627\u0643\u062A\u0628 \u0627\u0644\u0642\u0637\u0631 \u0648\u0627\u0644\u0639\u062F\u062F \u0648\u0627\u0644\u0637\u0648\u0644 \u0627\u0644\u0623\u0648\u0644\u060C \u0648\u0628\u0639\u062F\u0647\u0627 = \u0628\u064A\u062C\u0645\u0639.",
  concrete: "\u0627\u0643\u062A\u0628 \u0627\u0644\u0639\u062F\u062F \u0648\u0627\u0644\u0623\u0628\u0639\u0627\u062F \u0627\u0644\u0623\u0648\u0644\u060C \u0648\u0628\u0639\u062F\u0647\u0627 = \u0628\u064A\u062C\u0645\u0639.",
  finishing: "\u0627\u0643\u062A\u0628 \u0627\u0644\u0639\u062F\u062F \u0648\u0627\u0644\u0645\u0642\u0627\u0633\u0627\u062A \u0627\u0644\u0623\u0648\u0644\u060C \u0648\u0628\u0639\u062F\u0647\u0627 = \u0628\u064A\u062C\u0645\u0639.",
  elec: "\u0627\u0643\u062A\u0628 \u0627\u0644\u0639\u062F\u062F \u0623\u0648 \u0627\u0644\u0637\u0648\u0644 \u0627\u0644\u0623\u0648\u0644\u060C \u0648\u0628\u0639\u062F\u0647\u0627 = \u0628\u064A\u062C\u0645\u0639.",
  carp: "اختار البند واكتب العدد والمقاسات، وبعدها = بيجمع."
};
var seq = 0;
function newId(prefix) {
  seq += 1;
  return prefix + "-" + Date.now().toString(36) + "-" + seq;
}
function todayLabel() {
  try {
    return (new Date()).toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
  } catch (error) {
    return (new Date()).toISOString().slice(0, 10);
  }
}
function stamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
function useAppMetas() {
  useEffect(() => {
    const head = document.head;
    const made = [];
    const add = (tag, attrs) => {
      const el = document.createElement(tag);
      Object.keys(attrs).forEach((key) => el.setAttribute(key, attrs[key]));
      head.appendChild(el);
      made.push(el);
    };
    const metas = [
      ["mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-title", APP_TITLE],
      ["apple-mobile-web-app-status-bar-style", "default"],
      ["application-name", APP_TITLE],
      ["theme-color", "#0f6b5f"]
    ];
    metas.forEach(([name, content]) => {
      if (!head.querySelector('meta[name="' + name + '"]')) add("meta", { name, content });
    });
    const apple = head.querySelector('link[rel="apple-touch-icon"]');
    if (apple) apple.setAttribute('href', BRAND.icons.appleTouch);
    else add("link", { rel: "apple-touch-icon", sizes: "180x180", href: BRAND.icons.appleTouch });
    const favicon = head.querySelector('link[rel="icon"]');
    if (favicon) favicon.setAttribute('href', BRAND.icons.favicon);
    else add("link", { rel: "icon", href: BRAND.icons.favicon });
    document.title = APP_TITLE;
    return () => {
      made.forEach((el) => el.remove());
    };
  }, []);
}
function Num({ value, digits = 2 }) {
  return <bdi dir={"ltr"} className={"hz-num"}>{fmt(value, digits)}</bdi>;
}
function Money({ value }) {
  return <bdi dir={"ltr"} className={"hz-num"}>{money(value)}</bdi>;
}
function Unit({ children }) {
  return <span className={"hz-unit"}>{children}</span>;
}
function Parts({ parts }) {
  return <span className={"hz-parts"}>{parts.map(
    (part, index) => part.ltr ? <bdi dir={"ltr"} key={index}>{part.t}</bdi> : <span key={index}>{part.t}</span>
  )}</span>;
}
function clearDraft(section, draft) {
  if (section === "rebar") return { ...draft, count: "", len: "" };
  if (section === "concrete") return { ...draft, count: "", len: "", wid: "", hgt: "", dia: "", price: "", labor: "" };
  if (section === "finishing") {
    return { ...draft, count: "", len: "", wid: "", price: "", labor: "", area: "", kerb: "" };
  }
  if (section === "carp") return { ...draft, count: "", len: "", wid: "", price: "", labor: "" };
  if (section === "dig" || section === "fill") return { ...draft, count: "", len: "", wid: "", hgt: "", price: "" };
  return { ...draft, count: "", len: "", size: "", price: "" };
}
// the live line of what the interlock numbers come to, before it is added
function interlockPreview(draft) {
  const line = {
    band: "interlock",
    area: draft.area,
    tileLen: draft.tileLen,
    tileWid: draft.tileWid,
    waste: draft.waste,
    kerb: draft.kerb,
    sandThk: draft.sandThk,
    thk: draft.thk
  };
  const parts = [];
  const per = interlockPerM2(line);
  if (per) parts.push(`${fmt(per, 2)} بلاطة/م²`);
  const qty = interlockQty(line);
  if (qty) parts.push(`الكمية بالهالك ${fmt(qty, 2)} م²`);
  const pavers = interlockPavers(line);
  if (pavers) parts.push(`${fmt(pavers, 0)} بلاطة`);
  const sand = interlockSand(line);
  if (sand) parts.push(`رمل فرشة ${fmt(sand, 2)} م³`);
  const area = interlockArea(line);
  if (area) parts.push(`المساحة ${fmt(area, 2)} م²`);
  parts.push(`سماكة ${fmt(interlockThickness(line), 0)} سم`);
  return parts.join(" · ");
}
// the live line of what a pile comes to, before it is added
function pilePreview(draft) {
  const line = { type: "khawaziq", count: draft.count, dia: draft.dia, len: draft.len };
  const dia = pileDiaCm(line);
  const depth = pileDepth(line);
  const volume = pileVol(line);
  const count = Number(draft.count) || 0;
  if (!dia || !depth || !volume) return "اكتب العدد والقطر والعمق، وحجم الخازوق هيظهر هنا.";
  return `الحجم ${fmt(volume)} م³ · للخازوق الواحد ${fmt(volume / count)} م³ · مقطع الخازوق ${fmt(Math.PI / 4 * (dia / 100) * (dia / 100), 4)} م²`;
}
// the components that make a pile's price, and their sum
function pilePartsPreview(draft) {
  const line = { type: "khawaziq", pile: draft.pile, count: draft.count, dia: draft.dia, len: draft.len, parts: draft.parts, ratios: draft.ratios, mix: draft.pileMix };
  const priced = pileParts(draft.pile).filter((part) => (part.mix ? pileMixCost(line) > 0 : pilePartRate(line, part) > 0));
  if (!priced.length) return "اكتب سعر أي مكوّن، ومجموع المكونات هو سعر الخازوق.";
  const body = priced.map((part) => pilePartText(line, part)).join(" · ");
  return `${body} · سعر الخازوق ${fmt(pilePartsCost(line))} ج.م`;
}
function buildPending(section, draft, s) {
  const priceRaw = String(draft.price || "").trim();
  if (priceRaw) {
    const price = parseNum(priceRaw);
    if (!Number.isFinite(price) || price <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0633\u0639\u0631 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0623\u0648 \u0633\u064A\u0628\u0647 \u0641\u0627\u0636\u064A." };
    }
  }
  if (section === "rebar") {
    const diaRaw = String(draft.dia === void 0 || draft.dia === null ? "" : draft.dia).trim();
    const countRaw2 = String(draft.count || "").trim();
    const lenRaw2 = String(draft.len || "").trim();
    if (!countRaw2 && !lenRaw2) return { kind: "none" };
    const dia = parseNum(diaRaw);
    if (!diaRaw || !Number.isFinite(dia) || dia < DIA_MIN || dia > DIA_MAX) {
      return { kind: "invalid", message: `\u0627\u0644\u0642\u0637\u0631 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0628\u064A\u0646 ${DIA_MIN} \u0648 ${DIA_MAX} \u0645\u0645.` };
    }
    const count2 = parseNum(countRaw2);
    const len = parseNum(lenRaw2);
    if (!countRaw2) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0639\u062F\u062F \u0627\u0644\u0623\u0633\u064A\u0627\u062E." };
    if (!Number.isInteger(count2) || count2 < 1) {
      return { kind: "invalid", message: "\u0639\u062F\u062F \u0627\u0644\u0623\u0633\u064A\u0627\u062E \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0635\u062D\u064A\u062D \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631." };
    }
    if (!lenRaw2) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0627\u0644\u0637\u0648\u0644 \u0628\u0627\u0644\u0645\u062A\u0631." };
    if (!Number.isFinite(len) || len <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0637\u0648\u0644 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
    }
    return { kind: "ready", line: { id: newId("l"), dia, count: count2, len } };
  }
  if (section === "concrete" || section === "dig" || section === "fill") {
    const laborRaw2 = String(draft.labor || "").trim();
    const laborRate = laborRaw2 ? parseNum(laborRaw2) : 0;
    if (laborRaw2 && (!Number.isFinite(laborRate) || laborRate <= 0)) {
      return { kind: "invalid", message: "مصنعية المتر للبند لازم تكون رقم أكبر من صفر، أو سيبها فاضية." };
    }
    // a pile is not a box: it is counted, and measured by its diameter and its
    // depth, and the volume comes out of those three
    if (section === "concrete" && concreteElement(draft.type).id === "khawaziq") {
      const pileCountRaw = String(draft.count || "").trim();
      const pileDiaRaw = String(draft.dia || "").trim();
      const pileDepthRaw = String(draft.len || "").trim();
      if (!pileCountRaw && !pileDiaRaw && !pileDepthRaw) return { kind: "none" };
      const pileCount = parseNum(pileCountRaw);
      if (!pileCountRaw) return { kind: "invalid", message: "ناقص عدد الخوازيق." };
      if (!Number.isInteger(pileCount) || pileCount < 1) {
        return { kind: "invalid", message: "عدد الخوازيق لازم يكون رقم صحيح أكبر من صفر." };
      }
      if (!pileDiaRaw) return { kind: "invalid", message: "ناقص قطر الخازوق بالسنتيمتر." };
      const pileDia = parseNum(pileDiaRaw);
      if (!Number.isFinite(pileDia) || pileDia <= 0) {
        return { kind: "invalid", message: "قطر الخازوق لازم يكون رقم أكبر من صفر، بالسنتيمتر." };
      }
      if (!pileDepthRaw) return { kind: "invalid", message: "ناقص عمق الخازوق بالمتر." };
      const pileDepthValue = parseNum(pileDepthRaw);
      if (!Number.isFinite(pileDepthValue) || pileDepthValue <= 0) {
        return { kind: "invalid", message: "عمق الخازوق لازم يكون رقم أكبر من صفر، بالمتر." };
      }
      const pilePrice = priceRaw ? parseNum(priceRaw) : 0;
      if (priceRaw && (!Number.isFinite(pilePrice) || pilePrice <= 0)) {
        return { kind: "invalid", message: "سعر المتر للبند لازم يكون رقم أكبر من صفر، أو سيبه فاضي." };
      }
      return {
        kind: "ready",
        line: {
          id: newId("l"),
          type: "khawaziq",
          pile: pileType(draft.pile).id,
          count: pileCount,
          dia: pileDia,
          len: pileDepthValue,
          parts: { ...(draft.parts || {}) },
          ratios: { ...(draft.ratios || {}) },
          mix: { ...(draft.pileMix || PILE_MIX_DEFAULTS) },
          price: pilePrice > 0 ? pilePrice : null,
          labor: laborRate > 0 ? laborRate : null
        }
      };
    }
    const countRaw2 = String(draft.count || "").trim();
    const lenRaw2 = String(draft.len || "").trim();
    const widRaw = String(draft.wid || "").trim();
    const hgtRaw = String(draft.hgt || "").trim();
    if (!countRaw2 && !lenRaw2 && !widRaw && !hgtRaw) return { kind: "none" };
    const count2 = parseNum(countRaw2);
    if (!countRaw2) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0639\u062F\u062F \u0627\u0644\u0642\u0637\u0639." };
    if (!Number.isInteger(count2) || count2 < 1) {
      return { kind: "invalid", message: "\u0639\u062F\u062F \u0627\u0644\u0642\u0637\u0639 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0635\u062D\u064A\u062D \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631." };
    }
    if (!lenRaw2) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0627\u0644\u0637\u0648\u0644 \u0628\u0627\u0644\u0645\u062A\u0631." };
    const len = parseNum(lenRaw2);
    if (!Number.isFinite(len) || len <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0637\u0648\u0644 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
    }
    if (!widRaw) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0627\u0644\u0639\u0631\u0636 \u0628\u0627\u0644\u0645\u062A\u0631." };
    const wid = parseNum(widRaw);
    if (!Number.isFinite(wid) || wid <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0639\u0631\u0636 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
    }
    if (!hgtRaw) return { kind: "invalid", message: "\u0646\u0627\u0642\u0635 \u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639 \u0623\u0648 \u0627\u0644\u0633\u0645\u0643 \u0628\u0627\u0644\u0645\u062A\u0631." };
    const hgt = parseNum(hgtRaw);
    if (!Number.isFinite(hgt) || hgt <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639 \u0623\u0648 \u0627\u0644\u0633\u0645\u0643 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
    }
    const rowPrice = priceRaw ? parseNum(priceRaw) : 0;
    if (priceRaw && (!Number.isFinite(rowPrice) || rowPrice <= 0)) {
      return { kind: "invalid", message: "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0644\u0644\u0628\u0646\u062F \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0623\u0648 \u0633\u064A\u0628\u0647 \u0641\u0627\u0636\u064A." };
    }
    return {
      kind: "ready",
      line: {
        id: newId("l"),
        type: section === "fill" ? fillKindOf((s.fillMix || {}).sandPct || 0, (s.fillMix || {}).aggPct || 0) : section === "dig" ? "dig" : concreteElement(draft.type).id,
        count: count2,
        len,
        wid,
        hgt,
        price: rowPrice > 0 ? rowPrice : null,
        labor: section === "concrete" && laborRate > 0 ? laborRate : null
      }
    };
  }
  if (section === "finishing") {
    const band2 = finishBand(draft.band);
    const area = band2.unit === "m2";
    const laborRaw = String(draft.labor || "").trim();
    const laborRate = laborRaw ? parseNum(laborRaw) : 0;
    if (laborRaw && (!Number.isFinite(laborRate) || laborRate <= 0)) {
      return { kind: "invalid", message: "مصنعية الوحدة لازم تكون رقم أكبر من صفر، أو سيبها فاضية." };
    }
    // interlock is measured by area and paver size, not by count × length × width
    if (band2.id === "interlock") {
      const areaRaw = String(draft.area || "").trim();
      const kerbRaw = String(draft.kerb || "").trim();
      const sandRaw = String(draft.sandThk || "").trim();
      const wasteRaw = String(draft.waste || "").trim();
      const tileLenRaw = String(draft.tileLen || "").trim();
      const tileWidRaw = String(draft.tileWid || "").trim();
      if (!areaRaw && !kerbRaw && !priceRaw) return { kind: "none" };
      const areaValue = parseNum(areaRaw);
      if (!areaRaw) return { kind: "invalid", message: "بند الإنترلوك بالمساحة، وناقص المساحة بالمتر المربع." };
      if (!Number.isFinite(areaValue) || areaValue <= 0) {
        return { kind: "invalid", message: "المساحة لازم تكون رقم أكبر من صفر، بالمتر المربع." };
      }
      const tileLen = parseNum(tileLenRaw);
      const tileWid = parseNum(tileWidRaw);
      if (!Number.isFinite(tileLen) || tileLen <= 0 || !Number.isFinite(tileWid) || tileWid <= 0) {
        return { kind: "invalid", message: "مقاس البلاطة ناقص: اكتب طولها وعرضها بالسنتيمتر، أو اختار 20×20." };
      }
      const waste = wasteRaw ? parseNum(wasteRaw) : 5;
      if (!Number.isFinite(waste) || waste < 0 || waste > 100) {
        return { kind: "invalid", message: "نسبة الهالك لازم تكون بين 0 و 100، والافتراضي 5%." };
      }
      const kerb = kerbRaw ? parseNum(kerbRaw) : 0;
      if (kerbRaw && (!Number.isFinite(kerb) || kerb < 0)) {
        return { kind: "invalid", message: "البردورات بالمتر الطولي، ولازم تكون رقم أو تسيبها فاضية." };
      }
      const sandThk = sandRaw ? parseNum(sandRaw) : 5;
      if (!Number.isFinite(sandThk) || sandThk < 0) {
        return { kind: "invalid", message: "سماكة رمل الفرشة بالسنتيمتر، والافتراضي 5 سم." };
      }
      const thkRaw = String(draft.thk === void 0 || draft.thk === null ? "" : draft.thk).trim();
      const thk = thkRaw ? parseNum(thkRaw) : 6;
      if (!Number.isFinite(thk) || thk <= 0) {
        return { kind: "invalid", message: "سماكة الإنترلوك بالسنتيمتر: 6 أو 8، أو اكتب السماكة." };
      }
      return {
        kind: "ready",
        line: {
          id: newId("l"),
          band: "interlock",
          area: areaValue,
          tileLen,
          tileWid,
          waste,
          kerb: kerb || 0,
          sandThk,
          thk,
          price: priceRaw,
          labor: laborRaw
        }
      };
    }
    const countRaw2 = String(draft.count || "").trim();
    const lenRaw2 = String(draft.len || "").trim();
    const widRaw = String(draft.wid || "").trim();
    if (!countRaw2 && !lenRaw2 && !widRaw && !priceRaw) return { kind: "none" };
    const count2 = parseNum(countRaw2);
    if (!countRaw2) return { kind: "invalid", message: `\u0628\u0646\u062F ${band2.label} \u0646\u0627\u0642\u0635 \u0627\u0644\u0639\u062F\u062F.` };
    if (!Number.isInteger(count2) || count2 < 1) {
      return { kind: "invalid", message: "\u0627\u0644\u0639\u062F\u062F \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0635\u062D\u064A\u062D \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631." };
    }
    if (area) {
      if (!lenRaw2) return { kind: "invalid", message: `\u0628\u0646\u062F ${band2.label} \u0628\u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0631\u0628\u0639\u060C \u0648\u0646\u0627\u0642\u0635 \u0627\u0644\u0637\u0648\u0644.` };
      const len2 = parseNum(lenRaw2);
      if (!Number.isFinite(len2) || len2 <= 0) {
        return { kind: "invalid", message: "\u0627\u0644\u0637\u0648\u0644 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
      }
      if (!widRaw) return { kind: "invalid", message: `\u0628\u0646\u062F ${band2.label} \u0628\u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0631\u0628\u0639\u060C \u0648\u0646\u0627\u0642\u0635 \u0627\u0644\u0639\u0631\u0636.` };
      const wid2 = parseNum(widRaw);
      if (!Number.isFinite(wid2) || wid2 <= 0) {
        return { kind: "invalid", message: "\u0627\u0644\u0639\u0631\u0636 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
      }
      return {
        kind: "ready",
        line: { id: newId("l"), band: band2.id, count: count2, len: len2, wid: wid2, price: priceRaw, labor: laborRaw }
      };
    }
    const len = lenRaw2 ? parseNum(lenRaw2) : 0;
    const wid = widRaw ? parseNum(widRaw) : 0;
    if (lenRaw2 && (!Number.isFinite(len) || len <= 0)) {
      return { kind: "invalid", message: "\u0627\u0644\u0637\u0648\u0644 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0623\u0648 \u0633\u064A\u0628\u0647 \u0641\u0627\u0636\u064A." };
    }
    if (widRaw && (!Number.isFinite(wid) || wid <= 0)) {
      return { kind: "invalid", message: "\u0627\u0644\u0639\u0631\u0636 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0623\u0648 \u0633\u064A\u0628\u0647 \u0641\u0627\u0636\u064A." };
    }
    return {
      kind: "ready",
      line: { id: newId("l"), band: band2.id, count: count2, len: lenRaw2 ? len : 0, wid: widRaw ? wid : 0, price: priceRaw, labor: laborRaw }
    };
  }
  if (section === "carp") {
    const band2 = carpBand(draft.band);
    const laborRaw = String(draft.labor || "").trim();
    const laborRate = laborRaw ? parseNum(laborRaw) : 0;
    if (laborRaw && (!Number.isFinite(laborRate) || laborRate <= 0)) {
      return { kind: "invalid", message: "مصنعية الوحدة لازم تكون رقم أكبر من صفر، أو سيبها فاضية." };
    }
    const countRaw2 = String(draft.count || "").trim();
    const lenRaw2 = String(draft.len || "").trim();
    const widRaw = String(draft.wid || "").trim();
    if (!countRaw2 && !lenRaw2 && !widRaw && !priceRaw) return { kind: "none" };
    const count2 = parseNum(countRaw2);
    if (!countRaw2) return { kind: "invalid", message: `بند ${band2.label} ناقص العدد.` };
    if (!Number.isInteger(count2) || count2 < 1) {
      return { kind: "invalid", message: "العدد لازم يكون رقم صحيح أكبر من صفر." };
    }
    if (band2.unit !== "count" && !lenRaw2) {
      return { kind: "invalid", message: `بند ${band2.label} بالمتر، وناقص الطول.` };
    }
    if (band2.unit === "m2" && !widRaw) {
      return { kind: "invalid", message: `بند ${band2.label} بالمتر المربع، وناقص العرض.` };
    }
    const len = lenRaw2 ? parseNum(lenRaw2) : 0;
    const wid = widRaw ? parseNum(widRaw) : 0;
    if (lenRaw2 && (!Number.isFinite(len) || len <= 0)) {
      return { kind: "invalid", message: "الطول لازم يكون رقم أكبر من صفر، أو سيبه فاضي." };
    }
    if (widRaw && (!Number.isFinite(wid) || wid <= 0)) {
      return { kind: "invalid", message: "العرض لازم يكون رقم أكبر من صفر، أو سيبه فاضي." };
    }
    return {
      kind: "ready",
      line: { id: newId("l"), band: band2.id, count: count2, len: lenRaw2 ? len : 0, wid: widRaw ? wid : 0, price: priceRaw, labor: laborRaw }
    };
  }
  const band = elecBand(draft.band);
  const metre = band.unit === "m";
  const countRaw = String(draft.count || "").trim();
  const lenRaw = String(draft.len || "").trim();
  const sizeRaw = String(draft.size || "").trim();
  if (!countRaw && !lenRaw && !sizeRaw && !priceRaw) return { kind: "none" };
  if (metre) {
    if (!lenRaw) return { kind: "invalid", message: `\u0628\u0646\u062F ${band.label} \u0628\u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0637\u0648\u0644\u064A\u060C \u0648\u0646\u0627\u0642\u0635 \u0627\u0644\u0637\u0648\u0644.` };
    const len = parseNum(lenRaw);
    if (!Number.isFinite(len) || len <= 0) {
      return { kind: "invalid", message: "\u0627\u0644\u0637\u0648\u0644 \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0628\u0627\u0644\u0645\u062A\u0631." };
    }
    const count2 = parseNum(countRaw);
    if (countRaw && (!Number.isInteger(count2) || count2 < 1)) {
      return { kind: "invalid", message: "\u0627\u0644\u0639\u062F\u062F \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0635\u062D\u064A\u062D \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631\u060C \u0623\u0648 \u0633\u064A\u0628\u0647 \u0641\u0627\u0636\u064A (\u0645\u0633\u0627\u0631 \u0648\u0627\u062D\u062F)." };
    }
    if (!sizeRaw) {
      return {
        kind: "invalid",
        message: `\u0628\u0646\u062F ${band.label}\u060C \u0648\u0646\u0627\u0642\u0635 \u0627\u0644\u0642\u0637\u0631 \u0623\u0648 \u0627\u0644\u0645\u0642\u0627\u0633 (\u0645\u062B\u0644 1/2 \u0628\u0648\u0635\u0629 \u0623\u0648 3 \xD7 2.5 \u0645\u0645\xB2).`
      };
    }
    return {
      kind: "ready",
      line: { id: newId("l"), band: band.id, count: countRaw ? count2 : 0, len, size: sizeRaw, price: priceRaw }
    };
  }
  const count = parseNum(countRaw);
  if (!countRaw) return { kind: "invalid", message: `\u0628\u0646\u062F ${band.label} \u0646\u0627\u0642\u0635 \u0627\u0644\u0639\u062F\u062F.` };
  if (!Number.isInteger(count) || count < 1) {
    return { kind: "invalid", message: "\u0627\u0644\u0639\u062F\u062F \u0644\u0627\u0632\u0645 \u064A\u0643\u0648\u0646 \u0631\u0642\u0645 \u0635\u062D\u064A\u062D \u0623\u0643\u0628\u0631 \u0645\u0646 \u0635\u0641\u0631." };
  }
  return { kind: "ready", line: { id: newId("l"), band: band.id, count, len: 0, size: "", price: priceRaw } };
}
function Field({ label, value, onChange, onKey, placeholder, mode, wide, bold, big }: {
  label: any; value: any; onChange: any;
  onKey?: any; placeholder?: any; mode?: any; wide?: any; bold?: any; big?: any;
}) {
  const classes = ["hz-field"];
  if (wide) classes.push("hz-field-wide");
  return <label className={classes.join(" ")}>{<span className={bold ? "hz-label hz-label-bold" : "hz-label"}>{label}</span>}{<input className={big ? "hz-input hz-input-size" : "hz-input"} inputMode={mode || "decimal"} enterKeyHint={"done"} autoComplete={"off"} dir={"ltr"} value={value} placeholder={placeholder} onChange={onChange} onKeyDown={onKey} />}</label>;
}
function Chips({ items, value, onPick, label }) {
  return <div className={"hz-chips"} role={"group"} aria-label={label}>{items.map((item) => <button type={"button"} className={value === item.id ? "hz-chip is-on" : "hz-chip"} aria-pressed={value === item.id} onClick={() => onPick(item.id)} key={item.id}>{item.label}</button>)}</div>;
}
function PasswordForm({ title, note, onClose }: { title: string; note: string; onClose?: () => void }) {
  const { updatePassword } = useAuth();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    if (busy) return;
    setMsg("");
    if (pw.length < 6) { setMsg("كلمة السر 6 حروف أو أرقام على الأقل"); return; }
    if (pw !== pw2) { setMsg("التأكيد مش مطابق"); return; }
    setBusy(true);
    try {
      await updatePassword(pw);
      setPw("");
      setPw2("");
      setMsg("تم حفظ كلمة السر. ادخل بيها من شاشة الدخول.");
      if (onClose) onClose();
    } catch (error) {
      setMsg(arError(error));
    }
    setBusy(false);
  }
  return <FileCard lang={"ar"} dir={"rtl"}>{<div className={"hz-owner"}>{<span className={"hz-owner-title"}>{title}</span>}{<p className={"hz-hint"}>{note}</p>}{<label className={"hz-field"}>{<span className={"hz-label"}>كلمة السر الجديدة</span>}{<input className={"hz-input"} dir={"ltr"} type={"password"} autoComplete={"new-password"} value={pw} onChange={(event) => setPw(event.target.value)} />}</label>}{<label className={"hz-field"}>{<span className={"hz-label"}>تأكيد كلمة السر</span>}{<input className={"hz-input"} dir={"ltr"} type={"password"} autoComplete={"new-password"} value={pw2} onChange={(event) => setPw2(event.target.value)} />}</label>}{<div className={"hz-result-actions"}>{<FileButton variant={"primary"} disabled={busy} onClick={() => void save()}>{busy ? "بيتحفظ..." : "احفظ كلمة السر"}</FileButton>}{onClose ? <FileButton variant={"ghost"} onClick={onClose}>رجوع</FileButton> : null}</div>}{msg ? <p className={"hz-copymsg"} role={"status"}>{msg}</p> : null}</div>}</FileCard>;
}
function GridForm({ value, onChange }) {
  const g = gridCalc(value);
  return <div className={"hz-block hz-grid"}>{<SurveyImport value={value} onChange={onChange} />}{!g.survey && <Fragment>{<span className={"hz-label"}>قراءات المناسيب</span>}{<textarea className={"hz-text hz-grid-readings"} dir={"ltr"} rows={5} value={value.readings || ""} placeholder={"مثال: 12.40 12.10 11.95 11.80"} onChange={(event) => onChange({ readings: event.target.value })} />}{<span className={"hz-hint"}>اكتب كل القراءات مرة واحدة، وبين كل قراءة وقراءة مسافة. البرنامج بيعدّها ويجمعها ويقسم على عددها لوحده. أو استورد ملف الرفع المساحي فوق وتتحسب شبكة كاملة.</span>}{g.count === 0 && <p className={"hz-error"} role={"status"}>مفيش قراءات لسه: الصندوق ده فاضي، والأرقام اللي جواه مثال مش قراءات. اكتب مناسيبك بإيدك (أو استورد ملف SDR فوق) عشان «عدد القراءات» يزيد.</p>}{g.count > 0 && g.level === null && <p className={"hz-error"} role={"status"}>القراءات اتقريت ({fmt(g.count, 0)} قراءة، متوسط {fmt(g.avg, 3)} م)، وناقص «منسوب الحفر» — من غيره مفيش عمق ولا حجم.</p>}{<div className={"hz-fields"}>{<Field label={"منسوب الحفر — منسوب التصميم (م)"} value={value.level || ""} placeholder={"11.50"} onKey={undefined} onChange={(event) => onChange({ level: event.target.value })} />}{<Field label={"مساحة الموقع (م²)"} value={value.area || ""} placeholder={"600"} onKey={undefined} onChange={(event) => onChange({ area: event.target.value })} />}</div>}</Fragment>}{<div className={"hz-extra"}>{<Field label={"سعر المتر المكعب (ج.م)"} value={value.price || ""} placeholder={"اختياري"} onKey={undefined} onChange={(event) => onChange({ price: event.target.value })} />}{<Field label={"انتفاش %"} value={value.factor || ""} placeholder={"0"} onKey={undefined} onChange={(event) => onChange({ factor: event.target.value })} />}{<Field label={"مصنعية المتر المكعب (ج.م)"} value={value.labor || ""} placeholder={"اختياري"} onKey={undefined} onChange={(event) => onChange({ labor: event.target.value })} />}</div>}{<div className={"hz-grid-out"}>{!g.survey && <span className={"hz-hint"}>الرسم الشبكي بيظهر لما تستورد ملف رفع مساحي (SDR) — القراءات اليدوية بتحسب المتوسط والعمق والحجم بس.</span>}{g.survey ? <Fragment>{<span>حفر <b>{fmt(g.cut, 2)}</b> م³</span>}{<span>ردم <b>{fmt(g.fill, 2)}</b> م³</span>}{<span>الصافي <b>{fmt(g.net, 2)}</b> م³</span>}{<span>بعد الانتفاش <b>{fmt(g.buy, 2)}</b> م³</span>}{<span>التكلفة <b>{money(g.total)}</b> ج.م</span>}</Fragment> : <Fragment>{<span>عدد القراءات <b>{fmt(g.count, 0)}</b></span>}{<span>المتوسط <b>{fmt(g.avg, 3)}</b> م</span>}{<span>العمق <b>{fmt(Math.max(g.depth, 0), 3)}</b> م</span>}{<span>الكمية <b>{fmt(g.cut, 2)}</b> م³</span>}{<span>بعد الانتفاش <b>{fmt(g.buy, 2)}</b> م³</span>}{<span>التكلفة <b>{money(g.total)}</b> ج.م</span>}</Fragment>}</div>}{!g.survey && g.depth < 0 && <p className={"hz-error"} role={"alert"}>المنسوب أعلى من متوسط القراءات، فمفيش حفر بالحسبة دي.</p>}{g.survey && !g.designMissing && g.cut === 0 && g.fill === 0 && <p className={"hz-error"} role={"alert"}>منسوب التصميم مساوي للأرض في كل الخانات، فمفيش حفر ولا ردم. غيّر منسوب التصميم.</p>}</div>;
}
export function TakeoffShell() {
  useAppMetas();
  const { user, signOut, recovery } = useAuth();
  const totalRef = useRef(0);
  // the total belongs to the document being written, not to whatever the screen
  // showed a moment ago
  const totalOf = useCallback((doc: any) => grandTotal(normalize(doc)).cost, []);
  const {
    data, setData, status: syncStatus, error: syncError, savedAt,
    project, projects, switchProject, createNewProject, renameCurrent, deleteCurrent, saveNow, backupAt,
    conflictInfo, resolveConflict,
  } = useTakeoffProject(EMPTY, totalOf);
  const [settling, setSettling] = useState(false);
  const [org, setOrg] = useState<OrgOverview | null>(null);
  const [binned, setBinned] = useState<Array<{ id: string; name: string; owner_email: string; days_left: number }>>([]);
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showOwner, setShowOwner] = useState(false);
  const [showStore, setShowStore] = useState(false);
  const [showCost, setShowCost] = useState(false);
  const [showCerts, setShowCerts] = useState(false);
  const [showVars, setShowVars] = useState(false);
  const [showAudit, setShowAudit] = useState(false);
  const [showQuality, setShowQuality] = useState(false);
  // the count on the quality button: what came back and nobody has read yet
  const [qcUnread, setQcUnread] = useState(0);
  const [review, setReview] = useState<{ doc: WireDoc; email: string } | null>(null);
  useEffect(() => {
    if (!user) { setOrg(null); setAccess(null); setShowOwner(false); setReview(null); setShowStore(false); return; }
    let live = true;
    fetchOrgOverview().then((value) => { if (live) setOrg(value); }).catch(() => { if (live) setOrg(null); });
    fetchMyAccess().then((value) => { if (live) setAccess(value); }).catch(() => { if (live) setAccess(null); });
    return () => { live = false; };
  }, [user]);
  useEffect(() => {
    if (!user) { setQcUnread(0); return; }
    let live = true;
    const tick = () => {
      unreadCount().then((value) => { if (live) setQcUnread(value); }).catch(() => { /* a failed count is not a failure */ });
    };
    tick();
    const timer = window.setInterval(tick, 60000);
    return () => { live = false; window.clearInterval(timer); };
  }, [user]);
  const [drafts, setDrafts] = useState(EMPTY_DRAFTS);
  // the last price he used for each interlock thickness, kept per company and
  // offered back when he picks that thickness again; never a lock, only a fill
  const [rates, setRates] = useState({});
  const [suggested, setSuggested] = useState(null);
  // the last price per pile he used for each kind of pile, offered back when he
  // picks that kind again; never a lock, only a fill
  const [pileRates, setPileRates] = useState({});
  const [pileSuggested, setPileSuggested] = useState(null);
  useEffect(() => {
    if (!user) { setRates({}); return; }
    let live = true;
    fetchInterlockRates().then((map) => { if (live) setRates(map || {}); }).catch(() => { if (live) setRates({}); });
    fetchPileRates().then((map) => { if (live) setPileRates(map || {}); }).catch(() => { if (live) setPileRates({}); });
    return () => { live = false; };
  }, [user]);
  const [notice, setNotice] = useState("");
  const [showResult, setShowResult] = useState(false);
  const [showText, setShowText] = useState(false);
  const [copyMsg, setCopyMsg] = useState("");
  const [history, setHistory] = useState([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [fileMsg, setFileMsg] = useState("");
  const [busy, setBusy] = useState("");
  const clearTimer = useRef(null);
  const textRef = useRef(null);
  const resultRef = useRef(null);
  const norm = useMemo(() => normalize(data), [data]);
  const active = norm.active;
  const stored = norm[active];
  const activeId = stored.activeId;
  const settings = settingsOf(active, stored);
  const draft = drafts[active] || EMPTY_DRAFTS[active];
  // the price he last used for the type on show comes up with it: an empty
  // price fills, a price already there or one he typed is left alone
  useEffect(() => {
    if (active !== "concrete" || draft.type !== "khawaziq") return;
    const key = pileType(draft.pile).id;
    const saved = pileRates[key];
    if (!saved) return;
    if (String(draft.price || "").trim()) return;
    setDraft({ price: String(saved) });
    setPileSuggested({ key, price: String(saved) });
  }, [pileRates, active, draft.type, draft.pile]);
  const pending = buildPending(active, draft, settings);
  const liveNorm = useMemo(() => {
    if (pending.kind !== "ready") return norm;
    const line = { ...pending.line, id: "pending-row" };
    return {
      ...norm,
      [active]: {
        ...stored,
        brackets: stored.brackets.map(
          (bracket) => bracket.id === stored.activeId ? { ...bracket, lines: [...bracket.lines || [], line] } : bracket
        )
      }
    };
  }, [norm, active, pending.kind === "ready" ? JSON.stringify(pending.line) : ""]);
  const section = liveNorm[active];
  const brackets = section.brackets;
  const sum = sectionSummary(active, section);
  const grand = grandTotal(liveNorm);
  totalRef.current = grand.cost;
  const text = reportText(liveNorm, todayLabel(), OWNER);
  const ready = syncStatus !== "loading";
  // "saved" is only ever said after the account accepted this copy
  const persists = syncStatus !== 'local';
  const saveLabel =
    syncStatus === 'loading' ? 'بيحمّل من حسابك…'
    : syncStatus === 'saving' ? 'بيتحفظ…'
    : syncStatus === 'saved' ? 'محفوظ على حسابك'
    : syncStatus === 'conflict' ? 'فيه نسختين مختلفتين — محتاج تختار تكمّل بأنهي واحدة'
    : syncStatus === 'error' ? 'فيه تغييرات مش محفوظة'
    : 'مش محفوظ لسه — النسخة دي على الجهاز بس';
  const saveAction = syncStatus === 'saving' ? 'بيتحفظ…' : syncStatus === 'error' ? 'حاول تاني' : 'حفظ على حسابي';
  // the money screens live behind one button; the screens themselves are unchanged
  const financeItems: FinanceItem[] = access?.warehouse || access?.is_manager
    ? [
        { key: 'cost', label: 'التكلفة الفعلية', hint: 'المصروف والمصنعية والربح', onOpen: () => setShowCost(true) },
        { key: 'certs', label: 'المستخلصات', hint: 'المستخلص وملفه', onOpen: () => setShowCerts(true) },
        { key: 'vars', label: 'أوامر التغيير', hint: 'الزيادة والنقص في قيمة العقد', onOpen: () => setShowVars(true) },
      ]
    : [];
  const activeBracket = brackets.find((bracket) => bracket.id === activeId) || brackets[brackets.length - 1];
  const concretePart = sectionSummary("concrete", liveNorm.concrete);
  const concreteMix = concretePart.settings.mix;

  function reportModel(stamp?: { author?: string; signedIn?: string } | null) {
    return reportModelFrom(liveNorm, project ? project.name : "", todayLabel(), stamp || void 0);
  }
  // The report prints the takeoff; with the project's cost read alongside it,
  // it prints what actually happened too. A failed read leaves the cost off
  // rather than printing a zero that reads like "it cost nothing".
  async function withCost(model: any) {
    const id = project && (project as any).id ? String((project as any).id) : "";
    if (!id) return model;
    try {
      const { fetchProjectCost } = await import('./data/cost');
      const cost = await fetchProjectCost(id);
      return { ...model, cost };
    } catch (problem) {
      console.error('project cost', problem);
      return model;
    }
  }
  // Who made the report is the signed-in account; the record in public.reports
  // is the one that prints, and this is only the fallback for when the record
  // cannot be written (offline, for instance).
  function fallbackStamp() {
    const email = user && user.email ? user.email : "";
    const author = email.indexOf("@members.hasr.app") !== -1 ? email.split("@")[0] : email;
    return { author, signedIn: "" };
  }
  async function reportStampFor(kind: "pdf" | "xlsx") {
    const model = reportModel();
    const grid = model.sections.find((item) => item.id === "grid");
    const method = grid && grid.rows && grid.rows.length ? "TIN" : "";
    try {
      const stamp = await recordReport({
        kind,
        projectId: project && (project as any).id ? (project as any).id : null,
        projectName: project ? project.name : "",
        method,
        regions: "",
        total: money(model.grand)
      });
      if (stamp) return { author: stamp.author, signedIn: stamp.signedIn };
    } catch (error) {
      console.error("report record", error);
    }
    return fallbackStamp();
  }
  async function downloadPdf() {
    if (busy) return;
    setBusy("pdf");
    setFileMsg("");
    try {
      const { buildPdf, saveBlob } = await import('./lib/report');
      const made = await reportStampFor("pdf");
      const blob = await buildPdf(await withCost(reportModel(made)));
      const ok = await saveBlob(blob, `hasr-shamel-${stamp()}.pdf`);
      setFileMsg(ok ? "\u0645\u0644\u0641 \u0627\u0644\u0640 PDF \u062C\u0627\u0647\u0632\u060C \u062F\u0648\u0631 \u0639\u0644\u064A\u0647 \u0641\u064A \u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A." : "\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u0645\u0646\u0639 \u0627\u0644\u062A\u062D\u0645\u064A\u0644 \u0645\u0646 \u0647\u0646\u0627.");
    } catch (error) {
      console.error("pdf", error);
      setFileMsg("\u062D\u0635\u0644\u062A \u0645\u0634\u0643\u0644\u0629 \u0641\u064A \u062A\u062C\u0647\u064A\u0632 \u0627\u0644\u0640 PDF. \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A. [" + (error && error.message) + "]");
    }
    setBusy("");
  }
  async function downloadXlsx() {
    if (busy) return;
    setBusy("xlsx");
    setFileMsg("");
    try {
      const { buildXlsx, saveBlob } = await import('./lib/report');
      const made = await reportStampFor("xlsx");
      const blob = await buildXlsx(await withCost(reportModel(made)));
      const ok = await saveBlob(blob, `hasr-shamel-${stamp()}.xlsx`);
      setFileMsg(ok ? "\u0645\u0644\u0641 \u0627\u0644\u0625\u0643\u0633\u0644 \u062C\u0627\u0647\u0632\u060C \u062F\u0648\u0631 \u0639\u0644\u064A\u0647 \u0641\u064A \u0627\u0644\u062A\u0646\u0632\u064A\u0644\u0627\u062A." : "\u0627\u0644\u0645\u062A\u0635\u0641\u062D \u0645\u0646\u0639 \u0627\u0644\u062A\u062D\u0645\u064A\u0644 \u0645\u0646 \u0647\u0646\u0627.");
    } catch (error) {
      console.error("xlsx", error);
      setFileMsg("\u062D\u0635\u0644\u062A \u0645\u0634\u0643\u0644\u0629 \u0641\u064A \u062A\u062C\u0647\u064A\u0632 \u0645\u0644\u0641 \u0627\u0644\u0625\u0643\u0633\u0644. \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A. [" + (error && error.message) + "]");
    }
    setBusy("");
  }
  function write(next, remember) {
    if (remember) setHistory((past) => [...past, norm].slice(-40));
    setData(next);
  }
  function updateSection(patch, remember) {
    write({ ...norm, [active]: { ...stored, ...patch } }, remember);
  }
  function updateMix(key, value) {
    updateSection({ mix: { ...stored && stored.mix || {}, [key]: value } }, false);
  }
  function setDraft(patch) {
    setDrafts((all) => ({ ...all, [active]: { ...all[active], ...patch } }));
    setNotice("");
  }
  // picking a thickness offers the price he last used for it. An empty price
  // fills, a price that was itself a suggestion is replaced, and a price he
  // typed is left alone: his number always wins over the memory.
  function pickThickness(value) {
    const key = rateKey(value);
    const saved = key ? rates[key] : null;
    const current = String(draft.price || "").trim();
    const wasSuggested = suggested && current === String(suggested.price);
    const patch: { thk: string; price?: string } = { thk: String(value === void 0 || value === null ? "" : value) };
    if (saved && (!current || wasSuggested)) patch.price = String(saved);
    setDraft(patch);
    setSuggested(saved ? { key, price: String(saved) } : null);
  }
  // picking a pile type offers the price he last used for it. An empty price
  // fills, a price that was itself a suggestion is replaced, and a price he
  // typed is left alone: his number always wins over the memory.
  function pickPile(value) {
    const key = pileType(value).id;
    const saved = key ? pileRates[key] : null;
    const current = String(draft.price || "").trim();
    const wasSuggested = pileSuggested && current === String(pileSuggested.price);
    const patch: { pile: string; price?: string } = { pile: key };
    if (saved && (!current || wasSuggested)) patch.price = String(saved);
    setDraft(patch);
    setPileSuggested(saved ? { key, price: String(saved) } : null);
  }
  function typePrice(value) {
    setSuggested(null);
    setDraft({ price: value });
  }
  function rememberPileRate(line) {
    if (!line || line.type !== "khawaziq") return;
    const key = pileType(line.pile).id;
    if (!key) return;
    // the line prices itself from its components, so the memory takes the price
    // the line actually shows: the sum of the parts when any of them is priced,
    // and the number he typed when it is not
    const price = Math.round(pileUnitPrice(line) * 100) / 100;
    if (!price || price <= 0) return;
    setPileRates((all) => ({ ...all, [key]: price }));
    savePileRate(key, price);
  }
  function rememberRate(line) {
    if (!line || line.band !== "interlock") return;
    const price = priceNum(line.price);
    const key = rateKey(line.thk);
    if (!price || !key) return;
    setRates((all) => ({ ...all, [key]: price }));
    saveInterlockRate(line.thk, price);
  }
  function commitPending() {
    if (pending.kind !== "ready") return stored.brackets;
    return stored.brackets.map(
      (bracket) => bracket.id === activeId ? { ...bracket, lines: [...bracket.lines || [], pending.line] } : bracket
    );
  }
  function addLine() {
    if (!ready) return;
    if (pending.kind === "invalid") {
      setNotice(pending.message);
      return;
    }
    if (pending.kind === "none") {
      setNotice(EMPTY_PROMPT[active]);
      return;
    }
    const next = commitPending();
    if (active === "finishing") rememberRate(pending.line);
    if (active === "concrete") rememberPileRate(pending.line);
    setDrafts((all) => ({ ...all, [active]: clearDraft(active, all[active]) }));
    setNotice("");
    updateSection({ brackets: next }, true);
  }
  function addBracket() {
    if (!ready) return;
    if (pending.kind === "invalid") {
      setNotice(pending.message);
      return;
    }
    const next = commitPending();
    if (pending.kind === "ready") setDrafts((all) => ({ ...all, [active]: clearDraft(active, all[active]) }));
    const bracket = { id: newId("b"), lines: [] };
    setNotice("");
    updateSection({ brackets: [...next, bracket], activeId: bracket.id }, true);
  }
  function showTotal() {
    if (!ready) return false;
    if (pending.kind === "invalid") {
      setNotice(pending.message);
      return false;
    }
    if (grand.lines === 0) return false;
    if (pending.kind === "ready") {
      const next = commitPending();
      setDrafts((all) => ({ ...all, [active]: clearDraft(active, all[active]) }));
      updateSection({ brackets: next }, true);
    }
    setShowResult(true);
    setCopyMsg("");
    return true;
  }
  function openReport() {
    if (!showTotal()) return;
    setTimeout(() => {
      const node = resultRef.current;
      if (node && node.scrollIntoView) node.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }
  function removeLine(bracketId, lineId) {
    updateSection(
      {
        brackets: stored.brackets.map(
          (bracket) => bracket.id === bracketId ? { ...bracket, lines: (bracket.lines || []).filter((line) => line.id !== lineId) } : bracket
        )
      },
      true
    );
  }
  function removeBracket(bracketId) {
    const left = stored.brackets.filter((bracket) => bracket.id !== bracketId);
    if (!left.length) return;
    updateSection({ brackets: left, activeId: left[left.length - 1].id }, true);
  }
  /**
   * Bring the section into view when a tab is tapped. On a phone the tab row sits
   * below the fold, so switching a section used to change something the person
   * could not see: it looked like the tab did nothing. This scrolls the page's
   * own scrolling box (not the window) to just above the tab row, smoothly.
   */
  function revealSection() {
    const target = document.querySelector(".hz-tabs");
    if (!target) return;
    let box: HTMLElement | null = target.parentElement;
    while (box) {
      const style = window.getComputedStyle(box);
      if (/(auto|scroll)/.test(style.overflowY) && box.scrollHeight > box.clientHeight + 4) break;
      box = box.parentElement;
    }
    const rect = target.getBoundingClientRect();
    const gap = 12;
    if (box) {
      const top = rect.top - box.getBoundingClientRect().top + box.scrollTop - gap;
      box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      return;
    }
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - gap), behavior: "smooth" });
  }

  function pickSection(id) {
    if (id === active) {
      // already the open section: a tap still takes the person to it
      revealSection();
      return;
    }
    setData({ ...norm, active: id });
    setNotice("");
    setConfirmClear(false);
    window.requestAnimationFrame(revealSection);
  }
  function pickBracket(bracketId) {
    updateSection({ activeId: bracketId }, false);
  }
  function clearSection() {
    if (!ready) return;
    const fresh = { id: newId("b"), lines: [] };
    updateSection({ brackets: [fresh], activeId: fresh.id }, true);
    setNotice("");
    setShowResult(false);
    setConfirmClear(false);
  }
  function undo() {
    if (!history.length) return;
    setData(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setNotice("");
  }
  function askClear() {
    if (confirmClear) {
      clearSection();
      return;
    }
    setConfirmClear(true);
    if (clearTimer.current) clearTimeout(clearTimer.current);
    clearTimer.current = setTimeout(() => setConfirmClear(false), 5e3);
  }
  function fallbackCopy(value) {
    try {
      const area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (error) {
      return false;
    }
  }
  function copyReport() {
    const done = (ok) => {
      setCopyMsg(ok ? "\u0627\u062A\u0646\u0633\u062E. \u0627\u0644\u0635\u0642\u0647 \u0641\u064A \u0648\u0627\u062A\u0633\u0627\u0628 \u0623\u0648 \u0625\u0643\u0633\u0644." : "\u0627\u0644\u0646\u0633\u062E \u0644\u0648\u062D\u062F\u0647 \u0645\u0634 \u0634\u063A\u0627\u0644 \u0647\u0646\u0627. \u0639\u0644\u0645 \u0639\u0644\u0649 \u0627\u0644\u0646\u0635 \u062A\u062D\u062A \u0648\u0627\u0646\u0633\u062E\u0647.");
      if (!ok) setShowText(true);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => done(true),
        () => done(fallbackCopy(text))
      );
    } else {
      done(fallbackCopy(text));
    }
  }
  function onKey(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      addLine();
    }
  }
  const liveQty = pending.kind === "ready" ? lineQty(active, pending.line, settings) : null;
  const liveCost = pending.kind === "ready" ? lineCost(active, pending.line, settings) : null;
  const liveUnit = pending.kind === "ready" ? lineUnit(active, pending.line) : "";
  const liveDigits = pending.kind === "ready" ? lineDigits(active, pending.line) : 0;
  const chipDraft = draft;
  const reportActions = <div className={"hz-result-actions"}>{<FileButton variant={"primary"} onClick={downloadPdf} disabled={busy === "pdf"}>{busy === "pdf" ? "\u0628\u062C\u0647\u0632 \u0627\u0644\u0640 PDF..." : "\u062A\u062D\u0645\u064A\u0644 PDF"}</FileButton>}{<FileButton variant={"primary"} onClick={downloadXlsx} disabled={busy === "xlsx"}>{busy === "xlsx" ? "\u0628\u062C\u0647\u0632 \u0627\u0644\u0625\u0643\u0633\u0644..." : "\u062A\u062D\u0645\u064A\u0644 Excel"}</FileButton>}{<FileButton variant={"secondary"} onClick={copyReport}>انسخ التقرير</FileButton>}{<FileButton variant={"ghost"} onClick={() => setShowText((open) => !open)}>{showText ? "\u0627\u0642\u0641\u0644 \u0627\u0644\u0646\u0635" : "\u0623\u0648 \u0639\u0644\u0645 \u0639\u0644\u0649 \u0627\u0644\u0646\u0635"}</FileButton>}</div>;
  if (recovery) {
    return <PasswordForm title={"كلمة سر جديدة"} note={"فتحت اللينك اللي في الإيميل، فاكتب كلمة السر الجديدة هنا. بعد كده ادخل بيها عادي."} />;
  }
  if (showPassword) {
    return <PasswordForm title={"تغيير كلمة السر"} note={"اكتب كلمة السر الجديدة مرتين، وهتشتغل على طول."} onClose={() => setShowPassword(false)} />;
  }
  if (review) {
    return <ReviewView doc={review.doc} ownerEmail={review.email} onClose={() => setReview(null)} />;
  }
  if (showQuality) {
    return (
      <QualityView
        onClose={() => {
          setShowQuality(false);
          unreadCount().then(setQcUnread).catch(() => { /* keep the last count */ });
        }}
      />
    );
  }
  if (showAudit && (access?.is_manager || access?.is_owner)) {
    return <AuditView onClose={() => setShowAudit(false)} />;
  }
  if (showVars && (access?.warehouse || access?.is_manager)) {
    return <VariationsView onClose={() => setShowVars(false)} />;
  }
  // the certificates are money too: same gate as the cost screen
  if (showCerts && (access?.warehouse || access?.is_manager)) {
    return <CertificatesView onClose={() => setShowCerts(false)} />;
  }
  // the cost screen is money: the owner, a manager, and whoever runs the store
  if (showCost && (access?.warehouse || access?.is_manager)) {
    return <CostView onClose={() => setShowCost(false)} />;
  }
  if (showStore && access?.warehouse) {
    return <WarehouseView onClose={() => setShowStore(false)} />;
  }
  if (showOwner && org) {
    void listProjectBin().then(setBinned).catch(() => setBinned([]));
    // the bin is read when the owner panel opens; a delete or restore refreshes it
    return (
      <OwnerPanel
        overview={org}
        canDeleteAny={Boolean(access?.is_owner)}
        myEmail={user?.email || ''}
        binned={binned}
        onRestoreProject={async (projectId: string) => {
          try {
            await restoreProject(projectId);
            setBinned(await listProjectBin());
            setOrg(await fetchOrgOverview());
          } catch (error: any) {
            setFileMsg(String(error?.message || error));
          }
        }}
        onDeleteProject={async (projectId: string) => {
          try {
            await deleteProject(projectId);
            setBinned(await listProjectBin());
            setOrg(await fetchOrgOverview());
          } catch (error: any) {
            setFileMsg(String(error?.message || error));
          }
        }}
        onClose={() => setShowOwner(false)}
        onChanged={async () => {
          try { setOrg(await fetchOrgOverview()); } catch (error) { /* keep the last view */ }
        }}
        onOpen={async (item: OrgProject) => {
          try {
            const doc = await loadProjectDoc(item.id);
            setReview({ doc, email: item.owner_email });
          } catch (error: any) {
            setFileMsg(String(error?.message || error));
          }
        }}
      />
    );
  }
  return <FileCard lang={"ar"} dir={"rtl"}>{<div className={"hz-logo"}>{<img src={BRAND.logo} alt={BRAND.logoAlt} width={360} height={226} />}{BRAND.caption ? <span className={"hz-logo-caption"}>{BRAND.caption}</span> : null}</div>}{<TopBar quality={{ onOpen: () => setShowQuality(true), unread: qcUnread }} store={access?.warehouse ? { onOpen: () => setShowStore(true) } : undefined} finance={financeItems} account={<AccountMenu email={user ? user.email || "" : ""} state={syncStatus === "saving" ? "بيتحفظ..." : syncStatus === "error" ? "الحفظ مش شغال دلوقتي" : savedAt ? "محفوظ على حسابك" : ""} isOwner={Boolean(access?.is_owner)} canOwner={Boolean(access?.is_owner)} onPassword={() => setShowPassword(true)} onOwner={() => setShowOwner(true)} onAudit={access?.is_manager || access?.is_owner ? () => setShowAudit(true) : undefined} onSignOut={() => void signOut()} />} />}{syncStatus !== 'local' && <div className={"hz-savebar"} data-state={syncStatus} role={"status"}>{<span className={"hz-savebar-text"}>{saveLabel}</span>}{syncStatus !== 'conflict' && <button type={"button"} className={"hz-savebar-btn"} onClick={() => void saveNow()} disabled={syncStatus === 'saving'}>{saveAction}</button>}</div>}{syncStatus === 'conflict' && conflictInfo && <ConflictPanel info={conflictInfo} projectName={project ? project.name : ""} busy={settling} onResolve={(choice) => { setSettling(true); void resolveConflict(choice).finally(() => setSettling(false)); }} />}{<ProjectsBar projects={projects} current={project} disabled={syncStatus === "loading"} onOpen={(id) => void switchProject(id)} onNew={(name) => void createNewProject(name)} onRename={(name) => void renameCurrent(name)} onDelete={() => void deleteCurrent()} />}{<Header title={APP_TITLE} fact={grand.cost > 0 ? `${money(grand.cost)} \u062C.\u0645` : void 0} factKnown={grand.cost > 0} intro={<Fragment>{<span className={"hz-company"}>{COMPANY}</span>}{<span className={"hz-byline"}>{<bdi dir={"rtl"}>{OWNER}</bdi>}{<bdi dir={"ltr"} className={"hz-phone"}>{OWNER_PHONE}</bdi>}</span>}برنامج واحد لكل بنود الحصر: ميزانية شبكية وحفر وإحلال وحديد وخرسانة وكهرباء وسباكة وتشطيبات ونجارة. كل قسم بوحدته وبأقواسه، وعلامة = بتجمع الأقسام كلها في تقرير واحد بإجمالي عام.</Fragment>} />}{<Group label={"\u0627\u0644\u0642\u0633\u0645"} heading={sectionDef(active).title}>{<div className={"hz-tabs"} role={"tablist"} aria-label={"\u0627\u0644\u0623\u0642\u0633\u0627\u0645"}>{SECTIONS.map((item) => {
        const count = liveNorm[item.id].brackets.reduce(
          (total, bracket) => total + (bracket.lines || []).length,
          0
        );
        const on2 = active === item.id;
        return <button type={"button"} role={"tab"} aria-selected={on2} className={on2 ? "hz-tab is-on" : "hz-tab"} onClick={() => pickSection(item.id)} key={item.id}>{item.label}{count > 0 && <span className={"hz-tab-count"}>{count}</span>}</button>;
      })}</div>}{active === "grid" && <GridForm value={stored} onChange={(patch) => updateSection(patch, true)} />}{<p className={"hz-sec-note"}>{NOTES[active]}</p>}{<div className={"hz-stack"}>{brackets.map((bracket, index) => {
        const on2 = bracket.id === activeId;
        const lines = bracket.lines || [];
        const totals = bracketTotals(active, bracket, settings);
        return <div className={on2 ? "hz-bracket is-active" : "hz-bracket"} key={bracket.id}>{<div className={"hz-head"}>{<button type={"button"} className={"hz-name"} onClick={() => pickBracket(bracket.id)} aria-pressed={on2}>قوس {index + 1}{lines.length > 0 && <span className={"hz-count"}> · {itemsPhrase(lines.length)}</span>}</button>}{<div className={"hz-head-end"}>{<span className={"hz-sum"}>{totals.cost > 0 && !(active === "concrete" && settings.typedQty) ? <Fragment>{<Money value={totals.cost} />}{<Unit>ج.م</Unit>}</Fragment> : active === "finishing" || active === "elec" || active === "carp" ? <span className={"hz-sum-quiet"}>{itemsPhrase(totals.lines)}</span> : <Fragment>{<Num value={totals.qty} />}{<Unit>{active === "rebar" ? "\u0643\u062C\u0645" : "\u0645\xB3"}</Unit>}</Fragment>}</span>}{brackets.length > 1 && <button type={"button"} className={"hz-del"} onClick={() => removeBracket(bracket.id)} aria-label={`\u062D\u0630\u0641 \u0642\u0648\u0633 ${index + 1}`}>×</button>}</div>}</div>}{lines.length > 0 && <div className={"hz-lines"}>{lines.map((line) => {
            const value = lineQty(active, line, settings);
            const digits = lineDigits(active, line);
            const cost = lineCost(active, line, settings);
            const material = lineMaterialCost(active, line, settings);
            const laborCost = lineLaborCost(active, line, settings);
            return <div className={"hz-line"} key={line.id}>{<div className={"hz-line-main"}>{<span className={"hz-line-title"}>{lineTitle(active, line)}</span>}{<span className={"hz-line-detail"}>{<Parts parts={lineDetail(active, line)} />}</span>}{(active === "finishing" || active === "concrete") && (material !== null || laborCost !== null) && <span className={"hz-split"}>{<span>{"مواد "}<b>{material === null ? "—" : <Money value={material} />}</b></span>}{<span>{"مصنعية "}<b>{laborCost === null ? "—" : <Money value={laborCost} />}</b></span>}{<span>{"الإجمالي "}<b>{cost === null ? "—" : <Money value={cost} />}</b></span>}</span>}</div>}{<div className={"hz-line-end"}>{<span className={"hz-line-qty"}>{<span className={"hz-qty"}>{<Num value={value} digits={digits} />}{<Unit>{lineUnit(active, line)}</Unit>}</span>}{cost !== null && <span className={"hz-cost"}>{<Money value={cost} />}{<Unit>ج.م</Unit>}</span>}</span>}{line.id !== "pending-row" && <button type={"button"} className={"hz-del"} onClick={() => removeLine(bracket.id, line.id)} aria-label={"\u062D\u0630\u0641 \u0627\u0644\u0633\u0637\u0631"}>×</button>}</div>}</div>;
          })}</div>}{on2 && <div className={"hz-form"}>{active === "rebar" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>القطر (مم)</span>}{<div className={"hz-dia-row"}>{<input className={"hz-input hz-input-dia"} inputMode={"numeric"} enterKeyHint={"done"} autoComplete={"off"} dir={"ltr"} value={chipDraft.dia} placeholder={"16"} onChange={(event) => setDraft({ dia: event.target.value })} onKeyDown={onKey} />}{<div className={"hz-dia-chips"}>{REBAR_DIAMETERS.map((dia) => <button type={"button"} className={Number(chipDraft.dia) === dia ? "hz-dia is-on" : "hz-dia"} aria-pressed={Number(chipDraft.dia) === dia} onClick={() => setDraft({ dia: String(dia) })} key={dia}>{dia}</button>)}</div>}</div>}</div>}{<div className={"hz-fields"}>{<Field label={"\u0639\u062F\u062F \u0627\u0644\u0623\u0633\u064A\u0627\u062E"} value={chipDraft.count} placeholder={"4"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"\u0627\u0644\u0637\u0648\u0644 (\u0645)"} value={chipDraft.len} placeholder={"12.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}</div>}{<div className={"hz-extra"}>{<Field label={"\u0648\u0635\u0644\u0629 %"} value={section.lap} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ lap: event.target.value }, false)} />}{<Field label={"\u0647\u0627\u0644\u0643 %"} value={section.wastage} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ wastage: event.target.value }, false)} />}{<Field label={"\u0633\u0639\u0631 \u0627\u0644\u0637\u0646 (\u062C.\u0645)"} value={section.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ price: event.target.value }, false)} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0637\u0646 (\u062C.\u0645)"} value={section.labor} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}{<span className={"hz-hint"}>الوصلة والهالك زيادات اختيارية على الوزن، وسعر الطن انت اللي بتكتبه.</span>}</div>}</Fragment>}{active === "concrete" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>العنصر</span>}{<Chips items={CONCRETE_ELEMENTS} value={chipDraft.type} label={"\u0627\u0644\u0639\u0646\u0635\u0631"} onPick={(id) => setDraft({ type: id })} />}{<span className={"hz-unitnote"}>{chipDraft.type === "khawaziq" ? "الخازوق أسطوانة: الحجم = العدد × (π ÷ 4) × القطر² × العمق، والقطر بالسنتيمتر زي ما هو في اللوحة." : chipDraft.type === "hawait_sand" ? "حائط الساند: الحجم = العدد × الطول × الارتفاع × السمك، كله بالمتر." : "الحجم = العدد × الطول × العرض × الارتفاع، كله بالمتر."}</span>}</div>}{<Fragment><div className={"hz-fields"}>{chipDraft.type === "khawaziq" ? <Fragment>{<Field label={"العدد"} value={chipDraft.count} placeholder={"12"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"القطر (سم)"} value={chipDraft.dia} placeholder={"60"} onKey={onKey} onChange={(event) => setDraft({ dia: event.target.value })} />}{<Field label={"العمق (م)"} value={chipDraft.len} placeholder={"12.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}</Fragment> : chipDraft.type === "hawait_sand" ? <Fragment>{<Field label={"العدد"} value={chipDraft.count} placeholder={"2"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"الطول (م)"} value={chipDraft.len} placeholder={"12.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"الارتفاع (م)"} value={chipDraft.hgt} placeholder={"3.00"} onKey={onKey} onChange={(event) => setDraft({ hgt: event.target.value })} />}{<Field label={"السمك (م)"} value={chipDraft.wid} placeholder={"0.30"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}</Fragment> : <Fragment>{<Field label={"\u0627\u0644\u0639\u062F\u062F"} value={chipDraft.count} placeholder={"4"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"\u0627\u0644\u0637\u0648\u0644 (\u0645)"} value={chipDraft.len} placeholder={"2.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"\u0627\u0644\u0639\u0631\u0636 (\u0645)"} value={chipDraft.wid} placeholder={"1.50"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}{<Field label={"\u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639 \u0623\u0648 \u0627\u0644\u0633\u0645\u0643 (\u0645)"} value={chipDraft.hgt} placeholder={"0.40"} onKey={onKey} onChange={(event) => setDraft({ hgt: event.target.value })} />}</Fragment>}</div>{chipDraft.type === "khawaziq" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>نوع الخازوق</span>}{<Chips items={PILE_TYPES} value={chipDraft.pile} label={"نوع الخازوق"} onPick={(id) => pickPile(id)} />}{<span className={"hz-unitnote"}>النوع بيفرّق السعر بس: العدد والقطر والعمق وحساب الأسطوانة واحد في النوعين.</span>}{pileSuggested && String(pileSuggested.price) === String(chipDraft.price || "").trim() && <span className={"hz-hint"}>{`سعر محفوظ من آخر مرة لـ${pileType(chipDraft.pile).label.replace("خوازيق ", "")}: ${money(Number(pileSuggested.price))} ج.م — تقدر تغيّره.`}</span>}</div>}{<span className={"hz-unitnote"}>{pilePreview(chipDraft)}</span>}{<div className={"hz-block"}>{<span className={"hz-label"}>مكونات الخازوق — {pileType(chipDraft.pile).label}</span>}{<div className={"hz-fields"}>{pileParts(chipDraft.pile).map((part) => <Fragment key={part.id}>{part.ratio && <Field label={`${part.label} — الكمية لكل متر مكعب (م³)`} value={(chipDraft.ratios || {})[part.id] || ""} placeholder={"1.00"} onKey={onKey} onChange={(event) => setDraft({ ratios: { ...(chipDraft.ratios || {}), [part.id]: event.target.value } })} />}{!part.mix && <Field label={`${part.label} (ج.م/${pilePartUnit(part)})`} value={(chipDraft.parts || {})[part.id] || ""} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ parts: { ...(chipDraft.parts || {}), [part.id]: event.target.value } })} />}</Fragment>)}</div>}{<span className={"hz-unitnote"}>{pilePartsPreview(chipDraft)}</span>}{pileParts(chipDraft.pile).some((part) => part.mix) && <div className={"hz-mix"}>{<div className={"hz-mix-head"}>{<span className={"hz-mix-title"}>خلطة متر الخرسانة للخازوق</span>}{<span className={"hz-mix-total"}>{<Money value={pileMixCost({ mix: chipDraft.pileMix })} />} ج.م / م³</span>}</div>}{mixLines(pileMixOf({ mix: chipDraft.pileMix })).map((row) => <div className={"hz-mix-item"} key={row.id}>{<div className={"hz-mix-item-head"}>{<span className={"hz-label hz-label-bold"}>{row.label}</span>}{<span className={"hz-mix-item-cost"}>{row.cost > 0 ? <Fragment>{<Money value={row.cost} />} ج.م</Fragment> : "—"}</span>}</div>}{<div className={"hz-fields"}>{<Field label={`الكمية للمتر (${row.unit})`} value={(chipDraft.pileMix || {})[row.qtyKey] !== undefined ? (chipDraft.pileMix || {})[row.qtyKey] : PILE_MIX_DEFAULTS[row.qtyKey] || ""} placeholder={row.id === "cement" ? "400" : "0.80"} onKey={onKey} onChange={(event) => setDraft({ pileMix: { ...(chipDraft.pileMix || {}), [row.qtyKey]: event.target.value } })} />}{<Field label={row.priceUnit === "طن" ? "سعر الطن (ج.م)" : "سعر المتر المكعب (ج.م)"} value={(chipDraft.pileMix || {})[row.priceKey] || ""} placeholder={row.id === "cement" ? "2200" : "350"} onKey={onKey} onChange={(event) => setDraft({ pileMix: { ...(chipDraft.pileMix || {}), [row.priceKey]: event.target.value } })} />}</div>}</div>)}</div>}</div>}</Fragment>}</Fragment>}{<div className={"hz-extra"}>{<Field label={chipDraft.type === "khawaziq" ? "سعر الخازوق (ج.م)" : "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0644\u0644\u0628\u0646\u062F (\u062C.\u0645)"} value={chipDraft.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => { setPileSuggested(null); setDraft({ price: event.target.value }); }} />}{<Field label={chipDraft.type === "khawaziq" ? "مصنعية الخازوق (ج.م)" : "مصنعية المتر للبند (ج.م)"} value={chipDraft.labor} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ labor: event.target.value })} />}{<Field label={"\u0647\u0627\u0644\u0643 %"} value={section.wastage} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ wastage: event.target.value }, false)} />}{<span className={"hz-hint"}>سعر البند لو كتبته بيلغي الخلطة للبند ده لوحده، ومصنعية السطر لو كتبتها بتحل مكان مصنعية القسم للبند ده بس. والهالك زيادة اختيارية على الحجم.</span>}</div>}{chipDraft.type !== "khawaziq" && <div className={"hz-mix"}>{<div className={"hz-mix-head"}>{<span className={"hz-mix-title"}>خلطة المتر المكعب</span>}{<span className={"hz-mix-total"}>{<Money value={concreteMix.total} />} ج.م / م³</span>}</div>}{concreteMix.lines.map((line) => <div className={"hz-mix-item"} key={line.id}>{<div className={"hz-mix-item-head"}>{<span className={"hz-label hz-label-bold"}>{line.label}</span>}{<span className={"hz-mix-item-cost"}>{line.cost > 0 ? <Fragment>{<Money value={line.cost} />} ج.م</Fragment> : "\u2014"}</span>}</div>}{<div className={"hz-fields"}>{<Field label={`\u0627\u0644\u0643\u0645\u064A\u0629 \u0644\u0644\u0645\u062A\u0631 (${line.unit})`} value={section.mix && section.mix[line.qtyKey] || ""} placeholder={line.id === "cement" ? "350" : "0.80"} onKey={onKey} onChange={(event) => updateMix(line.qtyKey, event.target.value)} />}{<Field label={line.priceUnit === "\u0637\u0646" ? "\u0633\u0639\u0631 \u0627\u0644\u0637\u0646 (\u062C.\u0645)" : "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 (\u062C.\u0645)"} value={section.mix && section.mix[line.priceKey] || ""} placeholder={line.id === "cement" ? "2200" : "350"} onKey={onKey} onChange={(event) => updateMix(line.priceKey, event.target.value)} />}</div>}</div>)}</div>}{(chipDraft.type !== "khawaziq" || pileType(chipDraft.pile).id !== "bentonite") && <div className={"hz-mix-total-qty"}>{<div className={"hz-fields"}>{<Field label={"\u0627\u0644\u0643\u0645\u064A\u0629 \u0627\u0644\u0643\u0644\u064A\u0629 \u0644\u0644\u062E\u0631\u0633\u0627\u0646\u0629 (\u0645\xB3)"} value={section.totalQty} placeholder={concretePart.buy > 0 ? fmt(concretePart.buy) : "0.00"} onKey={onKey} onChange={(event) => updateSection({ totalQty: event.target.value }, false)} />}{<Field label={"\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0628\u062F\u0644 \u0627\u0644\u062E\u0644\u0637\u0629 (\u062C.\u0645)"} value={section.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ price: event.target.value }, false)} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 (\u062C.\u0645)"} value={section.labor} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}</div>}{<span className={"hz-hint"}>{concretePart.typedQty ? "\u0627\u0644\u0643\u0645\u064A\u0629 \u062F\u064A \u0627\u0644\u0644\u064A \u0627\u0646\u062A \u0643\u062A\u0628\u062A\u0647\u0627\u060C \u0648\u0627\u0644\u062A\u0643\u0644\u0641\u0629 \u0628\u062A\u062A\u062D\u0633\u0628 \u0639\u0644\u064A\u0647\u0627." : `\u0633\u0627\u064A\u0628\u0647\u0627 \u0641\u0627\u0636\u064A\u0629\u060C \u0641\u0647\u064A \u0645\u062C\u0645\u0648\u0639 \u0633\u0637\u0648\u0631 \u0627\u0644\u0639\u0646\u0627\u0635\u0631 (${fmt(
                  concretePart.buy
                )} \u0645\xB3) \u0648\u0628\u062A\u062A\u062D\u062F\u062F \u0644\u0648\u062D\u062F\u0647\u0627.`}</span>}</div>}{<div className={"hz-mix-eq"}>{<div className={"hz-mix-eq-cell"}>{<span className={"hz-mix-eq-label"}>الكمية الكلية</span>}{<span className={"hz-mix-eq-value"}>{<Num value={concretePart.totalQty} digits={2} />}{<Unit>م³</Unit>}</span>}</div>}{<span className={"hz-mix-eq-op"}>×</span>}{<div className={"hz-mix-eq-cell"}>{<span className={"hz-mix-eq-label"}>تكلفة المتر</span>}{<span className={"hz-mix-eq-value"}>{<Money value={concretePart.unitPrice} />}{<Unit>ج.م</Unit>}</span>}</div>}{<span className={"hz-mix-eq-op"}>=</span>}{<div className={"hz-mix-eq-cell hz-mix-eq-total"}>{<span className={"hz-mix-eq-label"}>التكلفة الكلية</span>}{<span className={"hz-mix-eq-value"}>{<Money value={concretePart.cost} />}{<Unit>ج.م</Unit>}</span>}</div>}</div>}{concretePart.labor > 0 && <p className={"hz-hint"}>المصنعية على المصبوب بس: {<Money value={concretePart.labor} />} ج.م × {<Money value={concretePart.laborQty} />} م³ = {<Money value={concretePart.laborCost} />} ج.م.</p>}{concretePart.ownCost > 0 && <p className={"hz-hint"}>في {itemsPhrase(concretePart.lines)} بسعر مورد خاص بيها: {<Money value={concretePart.ownQty} />} م³ بتكلفة {<Money value={concretePart.ownCost} />} ج.م، محسوبة بسعرها ومش داخلة في الضرب.</p>}</Fragment>}{(active === "dig" || active === "fill") && <Fragment>{active === "fill" && <div className={"hz-block"}>{<span className={"hz-label"}>خلطة الإحلال</span>}{<div className={"hz-fields"}>{<Field label={"\u0646\u0633\u0628\u0629 \u0627\u0644\u0631\u0645\u0644 %"} value={section.mix && section.mix.sandPct || ""} placeholder={"50"} onKey={onKey} onChange={(event) => updateMix("sandPct", event.target.value)} />}{<Field label={"\u0646\u0633\u0628\u0629 \u0627\u0644\u0631\u0643\u0627\u0645 %"} value={section.mix && section.mix.aggPct || ""} placeholder={"50"} onKey={onKey} onChange={(event) => updateMix("aggPct", event.target.value)} />}</div>}{<div className={"hz-fields"}>{<Field label={"\u0633\u0639\u0631 \u0645\u062A\u0631 \u0627\u0644\u0631\u0645\u0644 (\u062C.\u0645)"} value={section.mix && section.mix.sandPrice || ""} placeholder={"180"} onKey={onKey} onChange={(event) => updateMix("sandPrice", event.target.value)} />}{<Field label={"\u0633\u0639\u0631 \u0645\u062A\u0631 \u0627\u0644\u0631\u0643\u0627\u0645 (\u062C.\u0645)"} value={section.mix && section.mix.aggPrice || ""} placeholder={"240"} onKey={onKey} onChange={(event) => updateMix("aggPrice", event.target.value)} />}</div>}{<span className={"hz-unitnote"}>{"تكلفة المتر من الخلطة: " + fmt(fillMixCost(section.mix).total) + " ج.م"}</span>}</div>}{<div className={"hz-fields"}>{<Field label={"\u0627\u0644\u0639\u062F\u062F"} value={chipDraft.count} placeholder={"4"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"\u0627\u0644\u0637\u0648\u0644 (\u0645)"} value={chipDraft.len} placeholder={"2.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"\u0627\u0644\u0639\u0631\u0636 (\u0645)"} value={chipDraft.wid} placeholder={"1.50"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}{<Field label={active === "dig" ? "\u0627\u0644\u0639\u0645\u0642 (\u0645)" : "\u0627\u0644\u0627\u0631\u062A\u0641\u0627\u0639 (\u0645)"} value={chipDraft.hgt} placeholder={"0.40"} onKey={onKey} onChange={(event) => setDraft({ hgt: event.target.value })} />}</div>}{<div className={"hz-extra"}>{<Field label={"\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0644\u0644\u0628\u0646\u062F (\u062C.\u0645)"} value={chipDraft.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => setDraft({ price: event.target.value })} />}{<Field label={active === "dig" ? "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 (\u062C.\u0645)" : "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 \u0628\u062F\u0644 \u0627\u0644\u062E\u0644\u0637\u0629 (\u062C.\u0645)"} value={section.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ price: event.target.value }, false)} />}{<Field label={active === "dig" ? "\u0645\u0639\u0627\u0645\u0644 \u0627\u0644\u0627\u0646\u062A\u0641\u0627\u0634 %" : "\u0645\u0639\u0627\u0645\u0644 \u0627\u0644\u062F\u0645\u0643 %"} value={section.factor} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ factor: event.target.value }, false)} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0643\u0639\u0628 (\u062C.\u0645)"} value={section.labor} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}{<span className={"hz-hint"}>السعر والمصنعية على المتر المكعب، والمعامل اختياري وبيتحسب عليه السعر والمصنعية.</span>}</div>}</Fragment>}{active === "finishing" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>البند</span>}{<Chips items={FINISH_BANDS} value={chipDraft.band} label={"\u0627\u0644\u0628\u0646\u062F"} onPick={(id) => setDraft({ band: id })} />}{<span className={"hz-unitnote"}>{chipDraft.band === "interlock" ? "الإنترلوك بالمساحة: مقاس البلاطة بيحدد عدد البلاطات في المتر، والهالك 5% افتراضي وبيتضاف على الكمية، والبردورات بالمتر الطولي، ورمل الفرشة من سماكتها." : finishBand(chipDraft.band).unit === "m2" ? "الوحدة: م² · الكمية = العدد × الطول × العرض" : "الوحدة: عدد · الكمية = العدد، والمقاس اختياري للوصف"}</span>}</div>}{chipDraft.band === "interlock" ? <Fragment>{<div className={"hz-fields"}>{<Field label={"المساحة (م²)"} value={chipDraft.area} placeholder={"120.00"} onKey={onKey} onChange={(event) => setDraft({ area: event.target.value })} />}{<Field label={"البردورات (م.ط)"} value={chipDraft.kerb} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ kerb: event.target.value })} />}{<Field label={"سماكة رمل الفرشة (سم)"} value={chipDraft.sandThk} placeholder={"5"} onKey={onKey} onChange={(event) => setDraft({ sandThk: event.target.value })} />}</div>}{<div className={"hz-block"}>{<span className={"hz-label"}>مقاس البلاطة</span>}{<div className={"hz-chips"} role={"group"} aria-label={"مقاس البلاطة"}>{INTERLOCK_TILES.map((tile) => <button type={"button"} className={Number(chipDraft.tileLen) === tile.len && Number(chipDraft.tileWid) === tile.wid ? "hz-chip is-on" : "hz-chip"} aria-pressed={Number(chipDraft.tileLen) === tile.len && Number(chipDraft.tileWid) === tile.wid} onClick={() => setDraft({ tileLen: String(tile.len), tileWid: String(tile.wid) })} key={tile.id}>{tile.label}</button>)}</div>}{<div className={"hz-fields hz-fields-3"}>{<Field label={"طول البلاطة (سم)"} value={chipDraft.tileLen} placeholder={"20"} onKey={onKey} onChange={(event) => setDraft({ tileLen: event.target.value })} />}{<Field label={"عرض البلاطة (سم)"} value={chipDraft.tileWid} placeholder={"20"} onKey={onKey} onChange={(event) => setDraft({ tileWid: event.target.value })} />}{<Field label={"هالك %"} value={chipDraft.waste} placeholder={"5"} onKey={onKey} onChange={(event) => setDraft({ waste: event.target.value })} />}</div>}{<span className={"hz-unitnote"}>{interlockPreview(chipDraft)}</span>}</div>}{<div className={"hz-block"}>{<span className={"hz-label"}>سماكة الإنترلوك</span>}{<div className={"hz-chips"} role={"group"} aria-label={"سماكة الإنترلوك"}>{INTERLOCK_THICKNESS.map((cm) => <button type={"button"} className={Number(chipDraft.thk) === cm ? "hz-chip is-on" : "hz-chip"} aria-pressed={Number(chipDraft.thk) === cm} onClick={() => pickThickness(cm)} key={cm}>{`${cm} سم`}</button>)}</div>}{<div className={"hz-fields"}>{<Field label={"السماكة (سم)"} value={chipDraft.thk} placeholder={"6"} onKey={onKey} onChange={(event) => pickThickness(event.target.value)} />}</div>}{<span className={"hz-unitnote"}>السمك هو اللي بيفرّق السعر: 6 سم و 8 سم بسعرين مختلفين، وكل سطر بيحتفظ بسعره.</span>}{suggested && String(suggested.price) === String(chipDraft.price || "").trim() && <span className={"hz-hint"}>{`سعر محفوظ من آخر مرة لسماكة ${fmt(interlockThickness({ thk: chipDraft.thk }), 0)} سم: ${money(Number(suggested.price))} ج.م — تقدر تغيّره.`}</span>}</div>}{<div className={"hz-extra"}>{<Field label={"سعر المتر (ج.م)"} value={chipDraft.price} placeholder={"اختياري"} onKey={onKey} onChange={(event) => typePrice(event.target.value)} />}{<Field label={"مصنعية المتر المربع (ج.م)"} value={chipDraft.labor} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ labor: event.target.value })} />}{<span className={"hz-hint"}>السعر والمصنعية على المتر المربع بالهالك، والإجمالي = مواد + مصنعية. البردورات ورمل الفرشة بينزلوا في الوصف بالكميات.</span>}</div>}</Fragment> : <Fragment>{<div className={finishBand(chipDraft.band).unit === "m2" ? "hz-fields hz-fields-3" : "hz-fields"}>{<Field label={"\u0627\u0644\u0639\u062F\u062F"} value={chipDraft.count} placeholder={finishBand(chipDraft.band).unit === "m2" ? "1" : "5"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={finishBand(chipDraft.band).unit === "m2" ? "\u0627\u0644\u0637\u0648\u0644 (\u0645)" : "\u0627\u0644\u0637\u0648\u0644 (\u0645) \u0627\u062E\u062A\u064A\u0627\u0631\u064A"} value={chipDraft.len} placeholder={"3.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={finishBand(chipDraft.band).unit === "m2" ? "\u0627\u0644\u0639\u0631\u0636 (\u0645)" : "\u0627\u0644\u0639\u0631\u0636 (\u0645) \u0627\u062E\u062A\u064A\u0627\u0631\u064A"} value={chipDraft.wid} placeholder={"2.50"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}</div>}{<div className={"hz-extra"}>{<Field label={finishBand(chipDraft.band).unit === "m2" ? "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 (\u062C.\u0645)" : "\u0633\u0639\u0631 \u0627\u0644\u0648\u062D\u062F\u0629 (\u062C.\u0645)"} value={chipDraft.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => setDraft({ price: event.target.value })} />}{<Field label={"مصنعية الوحدة (ج.م)"} value={chipDraft.labor} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ labor: event.target.value })} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0645\u0631\u0628\u0639 (\u062C.\u0645)"} value={section.labor} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0639\u062F\u062F / \u0627\u0644\u0646\u0642\u0637\u0629 (\u062C.\u0645)"} value={section.laborCount} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ laborCount: event.target.value }, false)} />}{<Field label={"\u0647\u0627\u0644\u0643 % (\u0645\u0633\u0627\u062D\u0627\u062A)"} value={section.wastage} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ wastage: event.target.value }, false)} />}{<span className={"hz-hint"}>مصنعية الوحدة على السطر نفسه، وبتظهر مع المواد في التقرير والشيت. والسعر اختياري، ومفيش أي تكلفة لحد ما تكتبه. والهالك بيتحسب على بنود المساحات بس، مش على الأبواب والشبابيك.</span>}</div>}</Fragment>}</Fragment>}{active === "elec" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>البند</span>}{<Chips items={ELEC_BANDS} value={chipDraft.band} label={"\u0627\u0644\u0628\u0646\u062F"} onPick={(id) => setDraft({ band: id })} />}{<span className={"hz-unitnote"}>{elecBand(chipDraft.band).unit === "m" ? "\u0627\u0644\u0648\u062D\u062F\u0629: \u0645.\u0637 \xB7 \u0627\u0644\u0643\u0645\u064A\u0629 = \u0627\u0644\u0639\u062F\u062F \xD7 \u0627\u0644\u0637\u0648\u0644\u060C \u0648\u0627\u0644\u0642\u0637\u0631 \u0623\u0648 \u0627\u0644\u0645\u0642\u0627\u0633 \u0645\u0637\u0644\u0648\u0628" : "\u0627\u0644\u0648\u062D\u062F\u0629: \u0639\u062F\u062F \xB7 \u0627\u0644\u0643\u0645\u064A\u0629 = \u0627\u0644\u0639\u062F\u062F\u060C \u0648\u0627\u0644\u0633\u0639\u0631 \u0644\u0644\u0642\u0637\u0639\u0629"}</span>}</div>}{<div className={elecBand(chipDraft.band).unit === "m" ? "hz-fields" : "hz-fields is-single"}>{<Field label={elecBand(chipDraft.band).unit === "m" ? "\u0627\u0644\u0639\u062F\u062F (\u0645\u0633\u0627\u0631\u0627\u062A)" : "\u0627\u0644\u0639\u062F\u062F"} value={chipDraft.count} placeholder={elecBand(chipDraft.band).unit === "m" ? "1" : "4"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{elecBand(chipDraft.band).unit === "m" && <Fragment>{<Field label={"\u0627\u0644\u0637\u0648\u0644 (\u0645)"} value={chipDraft.len} placeholder={"12.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"\u0642\u0637\u0631 \u0627\u0644\u0645\u0627\u0633\u0648\u0631\u0629 \u0623\u0648 \u0645\u0642\u0627\u0633 \u0627\u0644\u0633\u0644\u0643"} value={chipDraft.size} placeholder={"1/2 \u0628\u0648\u0635\u0629 \u0623\u0648 3 \xD7 2.5 \u0645\u0645\xB2"} mode={"text"} wide bold big onKey={onKey} onChange={(event) => setDraft({ size: event.target.value })} />}</Fragment>}</div>}{<div className={"hz-extra"}>{<Field label={elecBand(chipDraft.band).unit === "m" ? "\u0633\u0639\u0631 \u0627\u0644\u0645\u062A\u0631 (\u062C.\u0645)" : "\u0633\u0639\u0631 \u0627\u0644\u0648\u062D\u062F\u0629 (\u062C.\u0645)"} value={chipDraft.price} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => setDraft({ price: event.target.value })} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0645\u062A\u0631 \u0627\u0644\u0637\u0648\u0644\u064A (\u062C.\u0645)"} value={section.labor} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}{<Field label={"\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0646\u0642\u0637\u0629 (\u062C.\u0645)"} value={section.laborCount} placeholder={"\u0627\u062E\u062A\u064A\u0627\u0631\u064A"} onKey={onKey} onChange={(event) => updateSection({ laborCount: event.target.value }, false)} />}{<Field label={"\u0647\u0627\u0644\u0643 % (\u0645\u0648\u0627\u0633\u064A\u0631 \u0648\u0623\u0633\u0644\u0627\u0643)"} value={section.wastage} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ wastage: event.target.value }, false)} />}{<span className={"hz-hint"}>السعر اختياري، ومفيش أي تكلفة لحد ما تكتبه. والهالك بيتحسب على المواسير والأسلاك بس، مش على النقط والقطع.</span>}</div>}</Fragment>}{active === "carp" && <Fragment>{<div className={"hz-block"}>{<span className={"hz-label"}>البند</span>}{<Chips items={CARP_BANDS} value={chipDraft.band} label={"البند"} onPick={(id) => setDraft({ band: id })} />}{<span className={"hz-unitnote"}>{carpBand(chipDraft.band).unit === "m2" ? "الوحدة: م² · الكمية = العدد × الطول × العرض" : carpBand(chipDraft.band).unit === "m" ? "الوحدة: م.ط · الكمية = العدد × الطول" : "الوحدة: عدد · الكمية = العدد، والمقاس اختياري للوصف"}</span>}</div>}{carpBand(chipDraft.band).unit === "m2" ? <div className={"hz-fields"}>{<Field label={"العدد"} value={chipDraft.count} placeholder={"1"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"الطول (م)"} value={chipDraft.len} placeholder={"1.20"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"العرض (م)"} value={chipDraft.wid} placeholder={"1.20"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}</div> : carpBand(chipDraft.band).unit === "m" ? <div className={"hz-fields"}>{<Field label={"العدد"} value={chipDraft.count} placeholder={"1"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"الطول (م)"} value={chipDraft.len} placeholder={"3.00"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}</div> : <div className={"hz-fields"}>{<Field label={"العدد"} value={chipDraft.count} placeholder={"5"} mode={"numeric"} onKey={onKey} onChange={(event) => setDraft({ count: event.target.value })} />}{<Field label={"العرض (م) اختياري"} value={chipDraft.len} placeholder={"0.90"} onKey={onKey} onChange={(event) => setDraft({ len: event.target.value })} />}{<Field label={"الارتفاع (م) اختياري"} value={chipDraft.wid} placeholder={"2.10"} onKey={onKey} onChange={(event) => setDraft({ wid: event.target.value })} />}</div>}{<div className={"hz-extra"}>{<Field label={carpBand(chipDraft.band).unit === "count" ? "سعر الوحدة (ج.م)" : "سعر المتر (ج.م)"} value={chipDraft.price} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ price: event.target.value })} />}{<Field label={"مصنعية الوحدة على السطر (ج.م)"} value={chipDraft.labor} placeholder={"اختياري"} onKey={onKey} onChange={(event) => setDraft({ labor: event.target.value })} />}{<Field label={"مصنعية القسم للمتر أو العدد (ج.م)"} value={section.labor} placeholder={"اختياري"} onKey={onKey} onChange={(event) => updateSection({ labor: event.target.value }, false)} />}{<Field label={"مصنعية العدد / النقطة (ج.م)"} value={section.laborCount} placeholder={"اختياري"} onKey={onKey} onChange={(event) => updateSection({ laborCount: event.target.value }, false)} />}{<Field label={"هالك %"} value={section.wastage} placeholder={"0"} onKey={onKey} onChange={(event) => updateSection({ wastage: event.target.value }, false)} />}{<span className={"hz-hint"}>سعر البند ومصنعيته على السطر نفسه. ومصنعية القسم للمتر أو للعدد لو حبيت تحسبها مرة واحدة لكل القسم. والهالك على المساحات والأطوال بس، مش على الأبواب.</span>}</div>}</Fragment>}{<div className={"hz-live"} aria-live={"polite"}>{<span className={"hz-live-line"}>{liveQty !== null ? <Fragment>كمية السطر ده {<b>{<Num value={liveQty} digits={liveDigits} />}{<Unit>{liveUnit}</Unit>}</b>}</Fragment> : "\u0627\u0643\u062A\u0628 \u0627\u0644\u0623\u0631\u0642\u0627\u0645\u060C \u0648\u0627\u0644\u0643\u0645\u064A\u0629 \u0628\u062A\u0638\u0647\u0631 \u0647\u0646\u0627"}</span>}{liveCost !== null && <span className={"hz-live-line"}>تكلفته {<b>{<Money value={liveCost} />}{<Unit>ج.م</Unit>}</b>}</span>}{<span className={"hz-live-total"}>إجمالي القسم {<b>{<Money value={sum.cost} />}{<Unit>ج.م</Unit>}</b>}</span>}{<span className={"hz-live-total"}>الإجمالي العام {<b>{<Money value={grand.cost} />}{<Unit>ج.م</Unit>}</b>}</span>}</div>}{<FileButton variant={"secondary"} onClick={addLine}>أضف السطر للقوس</FileButton>}{notice && <p className={"hz-error"} role={"alert"}>{notice}</p>}</div>}</div>;
      })}</div>}{<Caption>دوس على أي قوس عشان تكتب فيه، والأرقام بتتحفظ على حسابك.</Caption>}{<div className={"hz-actions"}>{active !== "grid" && <FileButton variant={"secondary"} onClick={addBracket}>+ قوس جديد</FileButton>}{<FileButton variant={"primary"} onClick={showTotal}>= الجمع النهائي</FileButton>}</div>}{<div className={"hz-actions hz-actions-quiet"}>{<FileButton variant={"ghost"} onClick={undo} disabled={!history.length}>تراجع</FileButton>}{<FileButton variant={"ghost"} onClick={askClear}>{confirmClear ? "\u0645\u062A\u0623\u0643\u062F\u061F \u0627\u0645\u0633\u062D \u0627\u0644\u0642\u0633\u0645" : "\u0645\u0633\u062D \u0627\u0644\u0642\u0633\u0645"}</FileButton>}</div>}</Group>}{showResult && grand.lines > 0 && <Group label={"\u0627\u0644\u062A\u0642\u0631\u064A\u0631"} heading={"\u0627\u0644\u062C\u0645\u0639 \u0627\u0644\u0646\u0647\u0627\u0626\u064A"}>{<div className={"hz-result"} ref={resultRef}>{<div className={"hz-result-head"}>{<span className={"hz-result-title"}>إجمالي الأقسام</span>}{<span className={"hz-company hz-company-report"}>{COMPANY}</span>}{<button type={"button"} className={"hz-del"} onClick={() => setShowResult(false)} aria-label={"\u0642\u0641\u0644 \u0627\u0644\u0646\u062A\u064A\u062C\u0629"}>×</button>}</div>}{project && <p className={"hz-result-project"}>{`المشروع: ${project.name}`}</p>}{<p className={"hz-result-owner"}>{<bdi dir={"rtl"} className={"hz-sign"}>{OWNER}</bdi>}{<bdi dir={"ltr"} className={"hz-phone"}>{OWNER_PHONE}</bdi>}{<span className={"hz-result-date"}>{todayLabel()}</span>}</p>}{<div className={"hz-result-total"}>{<span className={"hz-result-money"}>{<Money value={grand.cost} />}{<span className={"hz-result-unit"}>ج.م</span>}</span>}{<span className={"hz-result-sub"}>{grand.lines ? `${countPhrase(grand.sections, {
          one: "\u0642\u0633\u0645 \u0648\u0627\u062D\u062F",
          two: "\u0642\u0633\u0645\u064A\u0646",
          few: "\u0623\u0642\u0633\u0627\u0645",
          many: "\u0642\u0633\u0645"
        })} \xB7 ${itemsPhrase(grand.lines)}` : ""}</span>}{grand.unpriced > 0 && <span className={"hz-result-note"}>في {itemsPhrase(grand.unpriced)} من غير سعر، فمش داخلين في الإجمالي.</span>}</div>}{<div className={"hz-report"}>{SECTIONS.filter(
        (item) => (liveNorm[item.id].brackets || []).reduce(
          (total, bracket) => total + (bracket.lines || []).length,
          0
        ) > 0 || (parseNum(liveNorm[item.id].totalQty || 0) || 0) > 0
      ).map((item) => {
        const data2 = liveNorm[item.id];
        const part = sectionSummary(item.id, data2);
        const groups = sectionGroups(item.id, data2);
        return <div className={"hz-sec"} key={item.id}>{<div className={"hz-sec-head"}>{<span className={"hz-sec-title"}>{item.title}</span>}{(part.lines > 0 || part.totalQty > 0) && <span className={"hz-sec-qty"}>{<Parts parts={sectionHeadline(item.id, part)} />}</span>}</div>}{(part.lines > 0 || part.cost > 0) && <Fragment>{<div className={"hz-sec-meta"}>{<span>{part.lines > 0 ? itemsPhrase(part.lines) : "\u0643\u0645\u064A\u0629 \u0643\u0644\u064A\u0629"}</span>}{part.cost > 0 && <Fragment>{<span className={"hz-sep"}>•</span>}{<span>{<Money value={part.cost} />} ج.م</span>}</Fragment>}{part.priced < part.lines && <Fragment>{<span className={"hz-sep"}>•</span>}{<span>في بنود من غير سعر</span>}</Fragment>}</div>}{groups.map((group) => <div className={"hz-rep"} key={group.key}>{<div className={"hz-rep-head"}>{<span className={"hz-rep-name"}>{group.label}</span>}{<span className={"hz-rep-qty"}>{<Num value={group.qty} digits={group.digits} />}{<Unit>{group.unit}</Unit>}</span>}</div>}{<div className={"hz-rep-meta"}>{<span>{itemsPhrase(group.lines.length)}</span>}{group.priced > 0 && <Fragment>{<span className={"hz-sep"}>•</span>}{<span>{<Money value={group.cost} />} ج.م</span>}</Fragment>}</div>}{<ul className={"hz-lens"}>{group.lines.map((entry, index) => <li key={index}>{<Parts parts={entry.parts} />}</li>)}</ul>}</div>)}{item.id === "concrete" && part.settings.mix.filled && <div className={"hz-mix-report"}>{<div className={"hz-mix-report-head"}>{<span>تكلفة متر الخرسانة</span>}{<span>{<Money value={part.settings.mix.total} />} ج.م / م³</span>}</div>}{part.settings.mix.lines.map((line) => <div className={"hz-mix-report-row"} key={line.id}>{<span className={"hz-mix-report-name"}>{line.label}</span>}{<span className={"hz-mix-report-cell"}>{<Num value={line.qty} digits={2} />}{<Unit>{line.unit}</Unit>}</span>}{<span className={"hz-mix-report-cell"}>{<Num value={line.price} digits={Number.isInteger(line.price) ? 0 : 2} />} / {line.priceUnit}</span>}{<span className={"hz-mix-report-cost"}>{<Money value={line.cost} />} ج.م</span>}</div>)}</div>}{sectionNotes(item.id, part).map((note, index) => <p className={"hz-note"} key={index}>{note}</p>)}</Fragment>}</div>;
      })}</div>}{reportActions}{fileMsg && <p className={"hz-copymsg"} role={"status"}>{fileMsg}</p>}{inFrame() && <p className={"hz-hint"}>التحميل من داخل صفحة العرض ممكن المتصفح يمنعه. نزّل نسخة البرنامج وافتحها من عندك، التحميل بيشتغل منها على طول.</p>}{copyMsg && <p className={"hz-copymsg"} role={"status"}>{copyMsg}</p>}{showText && <textarea ref={textRef} className={"hz-text"} readOnly dir={"rtl"} rows={10} value={text} onFocus={(event) => (event.target as HTMLTextAreaElement).select()} onClick={(event) => (event.target as HTMLTextAreaElement).select()} />}</div>}</Group>}{<Group label={"\u0627\u0644\u0648\u062D\u062F\u0627\u062A"} heading={"\u0643\u0644 \u0642\u0633\u0645 \u0628\u064A\u062D\u0633\u0628 \u0625\u0632\u0627\u064A"}>{<Callout title={"\u0642\u0628\u0644 \u0645\u0627 \u062A\u0639\u062A\u0645\u062F \u0627\u0644\u0623\u0631\u0642\u0627\u0645"} tone={"note"}>{<Paragraph>الحديد: القطر والعدد والطول بالمتر، والوزن = الطول × (القطر² ÷ 162) لكل قطر، والوصلة والهالك زيادات اختيارية، وسعر الطن اختياري. الخرسانة: كل سطر عنصر بعدده وأبعاده، والحجم = العدد × الطول × العرض × الارتفاع، والخوازيق بالعدد والقطر والعمق وحجمها أسطوانة، وحوائط الساند بالطول والارتفاع والسمك. التشطيبات: بنود المساحات بالمتر المربع (العدد × الطول × العرض) وبنود العدد بالقطعة، والهالك على المساحات بس. الكهرباء والسباكة: النقط والقطع بالعدد، والمواسير والأسلاك بالمتر الطولي (العدد × الطول) ومعاها القطر أو المقاس. النجارة: الأبواب بالعدد، والشبابيك بالمتر المربع، والمطابخ والدواليب بالمتر الطولي، والسعر والمصنعية على الوحدة.</Paragraph>}</Callout>}{<Caption>الأسعار انت اللي بتكتبها، والبرنامج مش عارف أسعار السوق.</Caption>}</Group>}{<Closing>ثمانية بنود في برنامج واحد، وكل قسم بوحدته والتقرير بيجمعهم بإجمالي عام بالجنيه. والتقرير بيتنسخ نص، وبيتنزل ملف PDF وملف إكسل. {syncStatus === 'saved' ? "\u0627\u0644\u0628\u0646\u0648\u062F \u0648\u0627\u0644\u0623\u0633\u0639\u0627\u0631 \u0645\u062D\u0641\u0648\u0638\u0629 \u0639\u0644\u0649 \u062D\u0633\u0627\u0628\u0643\u060C \u0648\u0628\u062A\u0641\u0636\u0644 \u0645\u0648\u062C\u0648\u062F\u0629 \u0639\u0644\u0649 \u0623\u064A \u062C\u0647\u0627\u0632 \u062A\u062F\u062E\u0644 \u0645\u0646\u0647." : persists ? "\u0627\u0644\u062A\u063A\u064A\u064A\u0631\u0627\u062A \u0644\u0633\u0647 \u0645\u0634 \u0645\u062D\u0641\u0648\u0638\u0629 \u0639\u0644\u0649 \u062D\u0633\u0627\u0628\u0643. \u062F\u0648\u0633 \u00AB\u062D\u0641\u0638 \u0639\u0644\u0649 \u062D\u0633\u0627\u0628\u064A\u00BB \u0641\u0648\u0642." : "\u0627\u0644\u062D\u0641\u0638 \u0645\u0634 \u0645\u062A\u0627\u062D \u0641\u064A \u0627\u0644\u0635\u0641\u062D\u0629 \u062F\u064A\u060C \u0641\u0627\u0644\u0623\u0631\u0642\u0627\u0645 \u0628\u062A\u0641\u0636\u0644 \u0637\u0648\u0644 \u0645\u0627 \u0627\u0644\u0635\u0641\u062D\u0629 \u0645\u0641\u062A\u0648\u062D\u0629 \u0628\u0633. \u0646\u0632\u0651\u0644 \u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062C \u0648\u0627\u0641\u062A\u062D\u0647 \u0645\u0646 \u0639\u0646\u062F\u0643 \u0639\u0634\u0627\u0646 \u062A\u062A\u062D\u0641\u0638."}</Closing>}{syncStatus === "error" && <p className={"hz-error"}>مش قادر أحفظ على السيرفر: {syncError}</p>}{<div className={"hz-bar-spacer"} aria-hidden={"true"} />}{<div className={"hz-bottombar"}>{<div className={"hz-bottombar-row"}>{<FileButton variant={"primary"} onClick={openReport}>التقرير</FileButton>}{<FileButton variant={"secondary"} onClick={downloadPdf} disabled={busy === "pdf"}>{busy === "pdf" ? "..." : "PDF"}</FileButton>}{<FileButton variant={"secondary"} onClick={downloadXlsx} disabled={busy === "xlsx"}>{busy === "xlsx" ? "..." : "Excel"}</FileButton>}</div>}{fileMsg && <p className={"hz-copymsg"} role={"status"}>{fileMsg}</p>}</div>}</FileCard>;
}

// ---------------------------------------------------------------- the shells
// A consultant's app: the quality section on its own, with his account and a way
// out. He never reaches the takeoff — the database would refuse him the rows
// anyway, and this shell does not render the screens at all.
function ConsultantShell({ email }: { email: string }) {
  const { signOut } = useAuth();
  return (
    <FileCard lang="ar" dir="rtl">
      <div className="hz-qc-shell">
        <div className="hz-qc-shell-head">
          <div className="hz-qc-shell-brand">
            <img src={BRAND.logo} alt={BRAND.logoAlt} width={200} height={126} />
            <span className="hz-qc-shell-title">قسم الجودة</span>
            <span className="hz-qc-shell-sub">{BRAND.company}{email ? ` · ${email}` : ''}</span>
          </div>
          <button type="button" className="hz-qc-shell-out" onClick={() => void signOut()}>
            خروج
          </button>
        </div>
        <QualityView bare consultantOnly />
      </div>
    </FileCard>
  );
}

// Which app a signed-in account gets: the consultant sees the quality section,
// everybody else sees the takeoff with the quality section beside it.
export function App() {
  const { user } = useAuth();
  const [access, setAccess] = useState<MyAccess | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    if (!user) {
      setAccess(null);
      setReady(true);
      return;
    }
    setReady(false);
    fetchMyAccess()
      .then((value) => {
        if (live) {
          setAccess(value);
          setReady(true);
        }
      })
      .catch(() => {
        if (live) {
          setAccess(null);
          setReady(true);
        }
      });
    return () => {
      live = false;
    };
  }, [user]);

  if (!ready) {
    return (
      <FileCard lang="ar" dir="rtl">
        <p className="hz-hint">بنجهّز حسابك...</p>
      </FileCard>
    );
  }
  if (access?.is_consultant) return <ConsultantShell email={user?.email || ''} />;
  return <TakeoffShell />;
}
