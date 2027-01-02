// Takeoff arithmetic for the six bands: dig, fill, rebar, concrete,
// electrical/plumbing and finishing. Recovered from the shipped build and
// verified statement-for-statement against it.

import { computeGrid, surveyBounds, tinVolume, tinVolumeFromFaces, regionVolumes, boundaryArea, designSurfaceOf, type GridResult, type SurveyPoint, type TinResult, type BoundaryPoint } from "./survey";

export const SECTIONS = [
  { id: "grid", label: "\u0645\u064A\u0632\u0627\u0646\u064A\u0629 \u0634\u0628\u0643\u064A\u0629", title: "\u062D\u0635\u0631 \u0627\u0644\u062D\u0641\u0631 \u0628\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0629 \u0627\u0644\u0634\u0628\u0643\u064A\u0629", unit: "\u0645\u00B3" },
  { id: "dig", label: "\u062D\u0641\u0631", title: "\u062D\u0635\u0631 \u0627\u0644\u062D\u0641\u0631", unit: "\u0645\u00B3" },
  { id: "fill", label: "\u0625\u062D\u0644\u0627\u0644", title: "\u062D\u0635\u0631 \u0627\u0644\u0625\u062D\u0644\u0627\u0644", unit: "\u0645\u00B3" },
  { id: "rebar", label: "\u062D\u062F\u064A\u062F", title: "\u062D\u0635\u0631 \u0627\u0644\u062D\u062F\u064A\u062F", unit: "\u0643\u062C\u0645" },
  { id: "concrete", label: "\u062E\u0631\u0633\u0627\u0646\u0629", title: "\u062D\u0635\u0631 \u0627\u0644\u062E\u0631\u0633\u0627\u0646\u0627\u062A", unit: "\u0645\u00B3" },
  { id: "elec", label: "\u0643\u0647\u0631\u0628\u0627\u0621 \u0648\u0633\u0628\u0627\u0643\u0629", title: "\u062D\u0635\u0631 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621 \u0648\u0627\u0644\u0633\u0628\u0627\u0643\u0629", unit: "" },
  { id: "finishing", label: "\u062A\u0634\u0637\u064A\u0628\u0627\u062A", title: "\u062D\u0635\u0631 \u0627\u0644\u062A\u0634\u0637\u064A\u0628\u0627\u062A", unit: "" },
  { id: "carp", label: "نجارة", title: "حصر أعمال النجارة", unit: "" }
];
export const SECTION_IDS = SECTIONS.map((item) => item.id);
export function sectionDef(id) {
  return SECTIONS.find((item) => item.id === id) || SECTIONS[0];
}
export function parseNum(raw) {
  if (raw === null || raw === void 0) return NaN;
  let text = String(raw).trim();
  if (!text) return NaN;
  const arabic = "\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669";
  const persian = "\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9";
  text = text.replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d))).replace(/[۰-۹]/g, (d) => String(persian.indexOf(d))).replace(/[٫،]/g, ".").replace(/[\s\u00a0]/g, "");
  // a typographic minus (−, –, —) is a minus sign, not an unreadable character:
  // some Arabic keyboards produce one, and reading it as garbage used to drop
  // the whole design level without a word
  text = text.replace(/[\u2212\u2013\u2014]/g, "-");
  if (text.indexOf(",") !== -1) {
    text = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replace(/,/g, "") : text.replace(/,/g, ".");
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}
export function pct(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 100);
}
export function priceNum(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export function fmt(value, digits = 2) {
  const places = typeof digits === "number" ? digits : 2;
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places
  }).format(n);
}
export function money(value) {
  return fmt(value, 0);
}
export function countPhrase(n, forms) {
  const value = Number(n) || 0;
  if (value === 1) return forms.one;
  if (value === 2) return forms.two;
  if (value >= 3 && value <= 10) return `${value} ${forms.few}`;
  return `${value} ${forms.many}`;
}
export function itemsPhrase(n) {
  return countPhrase(n, { one: "\u0628\u0646\u062F \u0648\u0627\u062D\u062F", two: "\u0628\u0646\u062F\u064A\u0646", few: "\u0628\u0646\u0648\u062F", many: "\u0628\u0646\u062F" });
}
export const REBAR_DIAMETERS = [6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 32, 36, 40];
export const DIA_MIN = 4;
export const DIA_MAX = 40;
export function unitWeight(dia) {
  const d = Number(dia);
  if (!Number.isFinite(d) || d <= 0) return 0;
  return d * d / 162;
}
export function rebarMetres(line) {
  return (Number(line.count) || 0) * (Number(line.len) || 0);
}
export function rebarCutKg(line) {
  return rebarMetres(line) * unitWeight(line.dia);
}
export function rebarBuyKg(line, s) {
  return rebarCutKg(line) * (1 + pct(s.lap) / 100) * (1 + pct(s.wastage) / 100);
}
export const CONCRETE_ELEMENTS = [
  { id: "aadiya", label: "\u0639\u0627\u062F\u064A\u0629" },
  { id: "qawaed", label: "\u0642\u0648\u0627\u0639\u062F" },
  { id: "samalat", label: "\u0633\u0645\u0644\u0627\u062A" },
  { id: "aamda", label: "\u0623\u0639\u0645\u062F\u0629" },
  { id: "kamar", label: "\u0643\u0645\u0631\u0627\u062A" },
  { id: "balatat", label: "\u0628\u0644\u0627\u0637\u0627\u062A" },
  { id: "hawait", label: "\u062D\u0648\u0627\u0626\u0637" },
  { id: "salam", label: "\u0633\u0644\u0627\u0644\u0645" },
  // piles and retaining walls are items of their own: a pile is a cylinder
  // measured by its diameter and depth, a retaining wall by length, height and
  // thickness. Both keep "okhra" as the fallback, so an unknown old type still
  // reads as أخرى.
  { id: "khawaziq", label: "خوازيق" },
  { id: "hawait_sand", label: "حوائط ساند" },
  { id: "okhra", label: "\u0623\u062E\u0631\u0649" }
];
export const FILL_TYPES = [
  { id: "sand", label: "\u0631\u0645\u0644" },
  { id: "agg", label: "\u0631\u0643\u0627\u0645" },
  { id: "mix", label: "\u062E\u0644\u064A\u0637 \u0631\u0645\u0644 \u0648\u0631\u0643\u0627\u0645" }
];
export function fillType(id) {
  return FILL_TYPES.find((item) => item.id === id) || FILL_TYPES[0];
}
export function fillMixCost(mix) {
  const m = mix || {};
  const sandPct = pct(parseNum(m.sandPct) || 0);
  const aggPct = pct(parseNum(m.aggPct) || 0);
  const sandPrice = priceNum(parseNum(m.sandPrice) || 0);
  const aggPrice = priceNum(parseNum(m.aggPrice) || 0);
  const total = (sandPct * sandPrice + aggPct * aggPrice) / 100;
  return { sandPct, aggPct, sandPrice, aggPrice, total, filled: total > 0 };
}
export function fillKindOf(sandPct, aggPct) {
  if (sandPct >= 100) return "sand";
  if (aggPct >= 100) return "agg";
  return "mix";
}
export function digVol(line) {
  return (Number(line.count) || 0) * (Number(line.len) || 0) * (Number(line.wid) || 0) * (Number(line.hgt) || 0);
}
export const MIX_PARTS = [
  { id: "agg", label: "\u0631\u0643\u0627\u0645", qtyKey: "aggQty", priceKey: "aggPrice", unit: "\u0645\xB3", priceUnit: "\u0645\xB3", per: 1 },
  { id: "sand", label: "\u0631\u0645\u0644", qtyKey: "sandQty", priceKey: "sandPrice", unit: "\u0645\xB3", priceUnit: "\u0645\xB3", per: 1 },
  { id: "water", label: "\u0645\u064A\u0627\u0647", qtyKey: "waterQty", priceKey: "waterPrice", unit: "\u0645\xB3", priceUnit: "\u0645\xB3", per: 1 },
  { id: "cement", label: "\u0623\u0633\u0645\u0646\u062A", qtyKey: "cementQty", priceKey: "cementPrice", unit: "\u0643\u062C\u0645", priceUnit: "\u0637\u0646", per: 1e-3 }
];
export const MIX_KEYS = MIX_PARTS.reduce((keys, part) => keys.concat([part.qtyKey, part.priceKey]), []);
export function mixLines(mix) {
  const source = mix || {};
  return MIX_PARTS.map((part) => {
    const qty = parseNum(source[part.qtyKey]) || 0;
    const price = parseNum(source[part.priceKey]) || 0;
    return { ...part, qty, price, cost: priceNum(qty * part.per * price) };
  });
}
export function mixCost(mix) {
  const lines = mixLines(mix);
  const total = priceNum(lines.reduce((sum, line) => sum + line.cost, 0));
  const filled = lines.some((line) => line.qty > 0 && line.price > 0);
  return { lines, total, filled };
}
export function concreteElement(id) {
  return CONCRETE_ELEMENTS.find((item) => item.id === id) || CONCRETE_ELEMENTS[CONCRETE_ELEMENTS.length - 1];
}
export function concreteVol(line) {
  // a pile is a cylinder, not a box: count × (π/4) × d² × depth, with the
  // diameter typed in centimetres the way it comes off the drawing
  if (isPile(line)) return pileVol(line);
  return (Number(line.count) || 0) * (Number(line.len) || 0) * (Number(line.wid) || 0) * (Number(line.hgt) || 0);
}
// Two ways a pile is made: a bored concrete pile, and a bentonite pile for
// shoring a neighbouring building or wet soil. Same cylinder, same count, its
// own price. The list is data: a third type is one line here, and the price
// table takes it without a migration.
export const PILE_TYPES = [
  { id: "bentonite", label: "خوازيق بنتونايت" },
  { id: "concrete", label: "خوازيق خرسانية" }
];
export function pileType(id) {
  return PILE_TYPES.find((item) => item.id === id) || PILE_TYPES[0];
}
export function pileTypeId(id) {
  return pileType(id).id;
}
export function isPile(line) {
  return concreteElement(line && line.type).id === "khawaziq";
}
export function pileDiaCm(line) {
  const d = Number(line && line.dia);
  return Number.isFinite(d) && d > 0 ? d : 0;
}
export function pileDepth(line) {
  const v = Number(line && line.len);
  return Number.isFinite(v) && v > 0 ? v : 0;
}
// A pile is not one price: it is the work and the material that go into it.
// A bentonite pile is drilling plus the bentonite material; a concrete pile is
// drilling plus its reinforcement mesh plus the concrete itself. The line's own
// مصنعية is the labour part, kept apart the way every other line keeps it. Each
// component carries its own rate on its own basis — the pile, the metre of
// depth, or the cubic metre of pile — and the pile's material price is their
// sum. The list is data: change a label or add a component here, and the form,
// the line, the report and the sheet all follow.
export const PILE_PARTS = [
  { id: "drill", label: "حفر", unit: "m", types: ["bentonite", "concrete"] },
  // the bentonite is a mix, not a volume: so many kilos per cubic metre of
  // pile, at a price per kilo, the same way the concrete mix is written
  { id: "bentonite", label: "بنتونايت", unit: "m3", ratio: true, types: ["bentonite"] },
  { id: "mesh", label: "شبكة حديد", unit: "pile", types: ["concrete"] },
  { id: "concrete", label: "خرسانة", unit: "m3", mix: true, types: ["concrete"] }
];
export function pileParts(type) {
  const id = pileTypeId(type);
  return PILE_PARTS.filter((part) => (part.types || []).indexOf(id) !== -1);
}
export function pilePartUnit(part) {
  return part && part.unit === "m" ? "\u0645.\u0637" : part && (part.unit === "m3" || part.ratio) ? "\u0645\xB3" : "\u062E\u0627\u0632\u0648\u0642";
}
// the kilos of a mix component per cubic metre of pile
export function pileRatio(line, part) {
  const raw = line && line.ratios && line.ratios[part.id];
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
// how much of a component one pile takes: one pile, its depth in metres, or
// its own cubic metres
export function pilePartQty(line, part) {
  const count = Number(line && line.count) || 0;
  const perPile = count > 0 ? pileVol(line) / count : 0;
  // a mix component is the kilos its ratio gives for one pile
  if (part && part.ratio) return perPile * pileRatio(line, part);
  if (part && part.unit === "m") return pileDepth(line);
  if (part && part.unit === "m3") return perPile;
  return 1;
}
// one component as a sentence: the ratio, the quantity it makes, and the cost
// The mix a pile is poured to, per cubic metre: the same shape as the section's
// concrete mix, and the same arithmetic. 400 kg of cement is the minimum for a
// pile, with 0.40 m³ sand, 0.80 m³ aggregate (1 : 1.5 : 3 by volume) and a
// water/cement of 0.50. All of it is editable on the line.
export const PILE_MIX_DEFAULTS = {
  cementQty: "400",
  sandQty: "0.40",
  aggQty: "0.80",
  waterQty: "0.20"
};
export function pileMixOf(line) {
  const source = line && line.mix && typeof line.mix === "object" ? line.mix : {};
  const out = { ...PILE_MIX_DEFAULTS };
  Object.keys(source).forEach((key) => {
    const value = source[key];
    if (value === null || value === undefined || String(value).trim() === "") return;
    out[key] = String(value);
  });
  return out;
}
export function pileMixCost(line) {
  return mixCost(pileMixOf(line)).total;
}
export function pilePartText(line, part) {
  const rate = pilePartRate(line, part);
  const qty = pilePartQty(line, part);
  if (part && part.mix) {
    const perPile = (Number(line && line.count) || 0) > 0 ? pileVol(line) / (Number(line.count) || 1) : 0;
    const per = pileMixCost(line);
    const body = mixLines(pileMixOf(line)).filter((row) => row.qty > 0).map((row) => `${row.label} ${fmt(row.qty, 2)} ${row.unit}`).join(" + ");
    return `${part.label} ${body} = ${fmt(per)} \u062C.\u0645/\u0645\xB3 \xD7 ${fmt(perPile)} \u0645\xB3 = ${fmt(per * perPile)}`;
  }
  if (part && part.ratio) {
    const perPile = (Number(line && line.count) || 0) > 0 ? pileVol(line) / (Number(line.count) || 1) : 0;
    return `${part.label} ${fmt(pileRatio(line, part))} \xD7 ${fmt(perPile)} \u0645\xB3 = ${fmt(qty)} \u0645\xB3 \xD7 ${fmt(rate)} = ${fmt(rate * qty)}`;
  }
  return `${part.label} ${fmt(rate)} \xD7 ${fmt(qty)} = ${fmt(rate * qty)}`;
}
export function pilePartRate(line, part) {
  const raw = line && line.parts && line.parts[part.id];
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
export function pilePartsCost(line) {
  const count = Number(line && line.count) || 0;
  const perPile = count > 0 ? pileVol(line) / count : 0;
  let total = 0;
  pileParts(line && line.pile).forEach((part) => {
    if (part.mix) {
      total += pileMixCost(line) * perPile;
      return;
    }
    total += pilePartRate(line, part) * pilePartQty(line, part);
  });
  return total;
}
// the price of one pile: the components when any of them is priced, otherwise
// the single price he typed
export function pileUnitPrice(line) {
  const parts = pilePartsCost(line);
  return parts > 0 ? parts : priceNum(line.price);
}
export function pileVol(line) {
  const d = pileDiaCm(line) / 100;
  return (Number(line && line.count) || 0) * Math.PI / 4 * d * d * pileDepth(line);
}
export function concreteBuy(line, s) {
  return concreteVol(line) * (1 + pct(s.wastage) / 100);
}
export const FINISH_BANDS = [
  { id: "ceramic", label: "\u0633\u064A\u0631\u0627\u0645\u064A\u0643", unit: "m2" },
  { id: "marble", label: "\u0631\u062E\u0627\u0645", unit: "m2" },
  { id: "mahara", label: "\u0645\u062D\u0627\u0631\u0629", unit: "m2" },
  { id: "bayad", label: "\u0628\u064A\u0627\u0636", unit: "m2" },
  { id: "mabani", label: "\u0645\u0628\u0627\u0646\u0649", unit: "m2" },
  { id: "gypsum", label: "\u062C\u064A\u0628\u0633\u0648\u0646 \u0628\u0648\u0631\u062F", unit: "m2" },
  { id: "interlock", label: "إنترلوك", unit: "m2" },
  { id: "doors", label: "\u0623\u0628\u0648\u0627\u0628", unit: "count" },
  { id: "windows", label: "\u0634\u0628\u0627\u0628\u064A\u0643", unit: "count" },
  { id: "electric", label: "\u0643\u0647\u0631\u0628\u0627\u0621", unit: "count" },
  { id: "plumbing", label: "\u0633\u0628\u0627\u0643\u0629", unit: "count" },
  { id: "other", label: "\u0623\u062E\u0631\u0649", unit: "m2" }
];
export function finishBand(id) {
  return FINISH_BANDS.find((item) => item.id === id) || FINISH_BANDS[FINISH_BANDS.length - 1];
}
export function finishQty(line) {
  // interlock carries its own area and its own waste
  if (isInterlock(line)) return interlockQty(line);
  if (finishBand(line.band).unit !== "m2") return Number(line.count) || 0;
  return (Number(line.count) || 0) * (Number(line.len) || 0) * (Number(line.wid) || 0);
}
export function finishBuy(line, s) {
  if (isInterlock(line)) return interlockQty(line);
  const qty = finishQty(line);
  return finishBand(line.band).unit === "m2" ? qty * (1 + pct(s.wastage) / 100) : qty;
}
export function finishSize(line) {
  const len = Number(line.len) || 0;
  const wid = Number(line.wid) || 0;
  if (!len || !wid) return "";
  return `${fmt(len)} \xD7 ${fmt(wid)} \u0645`;
}

// ---------------------------------------------------------------- carpentry
// Doors, windows, kitchens and wardrobes. Each item has its own unit: doors by
// the piece, windows and wardrobes by the square metre, a kitchen run by the
// linear metre. The list is data, so another item is one line here and a
// migration that lets the section id be stored.
export const CARP_BANDS = [
  { id: "door_int", label: "أبواب داخلية", unit: "count" },
  { id: "door_ext", label: "أبواب خارجية", unit: "count" },
  { id: "window_wood", label: "شبابيك خشب", unit: "m2" },
  { id: "window_alum", label: "شبابيك ألومنيوم", unit: "m2" },
  { id: "window_upvc", label: "شبابيك UPVC", unit: "m2" },
  { id: "kitchen", label: "مطابخ", unit: "m" },
  { id: "wardrobe", label: "دواليب حائط", unit: "m" },
  { id: "other", label: "أخرى", unit: "count" }
];
export function carpBand(id) {
  return CARP_BANDS.find((item) => item.id === id) || CARP_BANDS[CARP_BANDS.length - 1];
}
export function carpUnit(line) {
  const unit = carpBand(line && line.band).unit;
  return unit === "m2" ? "\u0645\xB2" : unit === "m" ? "\u0645.\u0637" : "\u0639\u062F\u062F";
}
export function carpQty(line) {
  const unit = carpBand(line && line.band).unit;
  const count = Number(line && line.count) || 0;
  if (unit === "m2") return count * (Number(line.len) || 0) * (Number(line.wid) || 0);
  if (unit === "m") return count * (Number(line.len) || 0);
  return count;
}
export function carpBuy(line, s) {
  const qty = carpQty(line);
  return carpBand(line && line.band).unit === "count" ? qty : qty * (1 + pct(s && s.wastage) / 100);
}
export function carpSize(line) {
  // a door is counted, but its leaf size belongs in the description
  const len = Number(line && line.len) || 0;
  const wid = Number(line && line.wid) || 0;
  if (!len || !wid) return "";
  return `${fmt(len)} \xD7 ${fmt(wid)} \u0645`;
}

// ---------------------------------------------------------------- interlock
// Interlock is not measured like the other finishing bands: the man types the
// area, picks the paver size (or types it), and the count of pavers, the kerbs
// and the bedding sand follow from it. Waste defaults to 5% and is already
// inside the quantity, so it is never added a second time.
export const INTERLOCK_TILES = [
  { id: "20x10", label: "20 × 10 سم", len: 20, wid: 10 },
  { id: "20x20", label: "20 × 20 سم", len: 20, wid: 20 },
  { id: "30x30", label: "30 × 30 سم", len: 30, wid: 30 }
];
export const INTERLOCK_WASTE = 5;
export const INTERLOCK_SAND_CM = 5;
// The paver's own thickness. 6 cm and 8 cm are the two he sells, and they are
// not the same price, so the thickness rides on the line beside the price and
// the report names the item by it: "إنترلوك 6 سم".
export const INTERLOCK_THICKNESS = [6, 8];
export const INTERLOCK_THICK_CM = 6;
export function isInterlock(line) {
  return String(line && line.band || "") === "interlock";
}
export function interlockArea(line) {
  const area = parseNum(line && line.area);
  return Number.isFinite(area) && area > 0 ? area : 0;
}
export function interlockTile(line) {
  const len = parseNum(line && line.tileLen);
  const wid = parseNum(line && line.tileWid);
  if (!Number.isFinite(len) || !Number.isFinite(wid) || len <= 0 || wid <= 0) return null;
  return { len, wid };
}
export function interlockTileLabel(line) {
  const tile = interlockTile(line);
  if (!tile) return "";
  return `${fmt(tile.len, 0)} × ${fmt(tile.wid, 0)} سم`;
}
export function interlockPerM2(line) {
  const tile = interlockTile(line);
  if (!tile) return 0;
  return 1 / ((tile.len / 100) * (tile.wid / 100));
}
export function interlockWaste(line) {
  const waste = parseNum(line && line.waste);
  return Number.isFinite(waste) && waste >= 0 ? Math.min(waste, 100) : INTERLOCK_WASTE;
}
export function interlockQty(line) {
  return interlockArea(line) * (1 + interlockWaste(line) / 100);
}
export function interlockPavers(line) {
  return Math.ceil(interlockQty(line) * interlockPerM2(line));
}
export function interlockKerb(line) {
  const kerb = parseNum(line && line.kerb);
  return Number.isFinite(kerb) && kerb > 0 ? kerb : 0;
}
export function interlockSandCm(line) {
  const cm = parseNum(line && line.sandThk);
  return Number.isFinite(cm) && cm >= 0 ? cm : INTERLOCK_SAND_CM;
}
export function interlockSand(line) {
  return interlockArea(line) * interlockSandCm(line) / 100;
}
export function interlockThickness(line) {
  const cm = parseNum(line && line.thk);
  return Number.isFinite(cm) && cm > 0 ? cm : INTERLOCK_THICK_CM;
}
export function interlockThickLabel(line) {
  return `${fmt(interlockThickness(line), 0)} سم`;
}
export const ELEC_BANDS = [
  { id: "lighting", label: "\u0625\u0646\u0627\u0631\u0629", unit: "count" },
  { id: "socket", label: "\u0628\u0631\u064A\u0632", unit: "count" },
  { id: "switch", label: "\u0645\u0641\u062A\u0627\u062D", unit: "count" },
  { id: "ac", label: "\u062A\u0643\u064A\u064A\u0641", unit: "count" },
  { id: "panel", label: "\u0644\u0648\u062D\u0629 \u0643\u0647\u0631\u0628\u0627\u0621", unit: "count" },
  { id: "heater", label: "\u0633\u062E\u0627\u0646", unit: "count" },
  { id: "pump", label: "\u0637\u0644\u0645\u0628\u0629", unit: "count" },
  { id: "mixer", label: "\u062E\u0644\u0627\u0637", unit: "count" },
  { id: "basin", label: "\u062D\u0648\u0636", unit: "count" },
  { id: "drain", label: "\u0635\u0631\u0641 \u0623\u0631\u0636\u064A", unit: "count" },
  { id: "other", label: "\u0623\u062E\u0631\u0649", unit: "count" },
  { id: "supply", label: "\u0645\u0648\u0627\u0633\u064A\u0631 \u062A\u063A\u0630\u064A\u0629", unit: "m" },
  { id: "drainage", label: "\u0645\u0648\u0627\u0633\u064A\u0631 \u0635\u0631\u0641", unit: "m" },
  { id: "conduit", label: "\u0645\u0648\u0627\u0633\u064A\u0631 \u0643\u0647\u0631\u0628\u0627\u0621", unit: "m" },
  { id: "wire", label: "\u0623\u0633\u0644\u0627\u0643", unit: "m" }
];
export function elecBand(id) {
  return ELEC_BANDS.find((item) => item.id === id) || ELEC_BANDS[ELEC_BANDS.length - 1];
}
export function elecRuns(line) {
  const n = Number(line.count);
  return n > 0 ? n : 1;
}
export function elecQty(line) {
  if (elecBand(line.band).unit !== "m") return Number(line.count) || 0;
  return elecRuns(line) * (Number(line.len) || 0);
}
export function elecBuy(line, s) {
  const qty = elecQty(line);
  return elecBand(line.band).unit === "m" ? qty * (1 + pct(s.wastage) / 100) : qty;
}
export function sizeLabel(line) {
  return String(line && line.size || "").trim();
}
export function settingsOf(section, data) {
  const d = data || {};
  const manual = priceNum(parseNum(d.price) || 0);
  const mix = mixCost(d.mix);
  const fillMix = fillMixCost(d.mix);
  const price = manual || (section === "concrete" ? mix.total : section === "fill" ? fillMix.total : 0);
  const labor = priceNum(parseNum(d.labor) || 0);
  const laborCount = priceNum(parseNum(d.laborCount) || 0);
  return {
    labor,
    laborCount,
    fillMix,
    factor: pct(parseNum(d.factor) || 0),
    lap: pct(parseNum(d.lap) || 0),
    wastage: pct(parseNum(d.wastage) || 0),
    price,
    manualPrice: manual,
    mix,
    typedQty: parseNum(d && d.totalQty || 0) > 0,
    priceSource: manual ? "manual" : mix.total ? "mix" : "none"
  };
}
export function lineQty(section, line, s) {
  if (section === "rebar") return rebarBuyKg(line, s);
  // a pile is counted and priced by the pile; its concrete volume is measured
  // beside the count and feeds the section's cubic metres
  if (section === "concrete") return isPile(line) ? (Number(line.count) || 0) : concreteBuy(line, s);
  if (section === "dig" || section === "fill") return digVol(line) * (1 + pct(s.factor) / 100);
  if (section === "finishing") return finishBuy(line, s);
  if (section === "carp") return carpBuy(line, s);
  return elecBuy(line, s);
}
export function lineUnit(section, line) {
  if (section === "rebar") return "\u0643\u062C\u0645";
  if (section === "concrete") return isPile(line) ? "\u0639\u062F\u062F" : "\u0645\xB3";
  if (section === "dig" || section === "fill") return "\u0645\xB3";
  if (section === "finishing") return finishBand(line.band).unit === "m2" ? "\u0645\xB2" : "\u0639\u062F\u062F";
  if (section === "carp") return carpUnit(line);
  return elecBand(line.band).unit === "m" ? "\u0645.\u0637" : "\u0639\u062F\u062F";
}
export function lineDigits(section, line) {
  const unit = lineUnit(section, line);
  return unit === "\u0639\u062F\u062F" ? 0 : 2;
}
// The material of one line, on its own. The finishing band also takes a
// labour rate per unit on the line itself (مصنعية), so material and labour are
// kept apart for the row, the PDF and the sheet, and only added up in the total.
export function lineMaterialCost(section, line, s) {
  if (section === "concrete" && isPile(line)) {
    // the pile's own price is per pile; with no price of its own its concrete is
    // priced at the section's cubic-metre rate like the rest of the pour
    const own = pileUnitPrice(line);
    if (own) return (Number(line.count) || 0) * own;
    const volume = concreteBuy(line, s);
    return s.price ? volume * s.price : null;
  }
  const qty = lineQty(section, line, s);
  if (section === "rebar") return s.price ? qty / 1e3 * s.price : null;
  if (section === "concrete" || section === "dig" || section === "fill") {
    const unit = priceNum(line.price) || s.price;
    return unit ? qty * unit : null;
  }
  const price = priceNum(line.price);
  return price ? qty * price : null;
}
export function lineLaborRate(section, line) {
  // a finishing line carries its own مصنعية per unit; a concrete line may carry
  // its own per cubic metre, which then replaces the section rate for that line
  if (section !== "finishing" && section !== "concrete" && section !== "carp") return 0;
  const rate = Number(line && line.labor);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
}
export function lineLaborCost(section, line, s) {
  const rate = lineLaborRate(section, line);
  if (!rate) return null;
  // concrete labour is on the poured volume, without wastage, the same rule the
  // section-level rate follows; a pile's own rate is per pile
  if (section === "concrete") return isPile(line) ? (Number(line.count) || 0) * rate : concreteVol(line) * rate;
  return lineQty(section, line, s) * rate;
}
export function lineCost(section, line, s) {
  const material = lineMaterialCost(section, line, s);
  const labor = lineLaborCost(section, line, s);
  if (material === null && labor === null) return null;
  return (material || 0) + (labor || 0);
}
export function bracketTotals(section, bracket, s) {
  const lines = bracket && bracket.lines || [];
  let qty = 0;
  let cost = 0;
  let priced = 0;
  let ownQty = 0;
  let ownCost = 0;
  lines.forEach((line) => {
    qty += section === "concrete" ? concreteBuy(line, s) : lineQty(section, line, s);
    if (section === "concrete") {
      const own = isPile(line) ? pileUnitPrice(line) : priceNum(line.price);
      if (own) {
        const volume = concreteBuy(line, s);
        ownQty += volume;
        ownCost += isPile(line) ? (Number(line.count) || 0) * own : volume * own;
      }
      return;
    }
    const value = lineCost(section, line, s);
    if (value !== null) {
      cost += value;
      priced += 1;
    }
  });
  if (section === "concrete") {
    const rest = Math.max(qty - ownQty, 0);
    let cutQty = 0;
    let ownLaborQty = 0;
    let ownLaborCost = 0;
    lines.forEach((line) => {
      const cut = concreteVol(line);
      cutQty += cut;
      const rate = lineLaborRate("concrete", line);
      if (rate) {
        ownLaborQty += cut;
        ownLaborCost += lineLaborCost("concrete", line, s);
      }
    });
    cost = ownCost + (s.price ? rest * s.price : 0) + (s.labor ? Math.max(cutQty - ownLaborQty, 0) * s.labor : 0) + ownLaborCost;
    priced = s.price || s.labor
      ? lines.length
      : lines.filter((line) => (isPile(line) ? pileUnitPrice(line) : priceNum(line.price)) || lineLaborRate("concrete", line)).length;
  }
  if (section !== "concrete" && (s.labor || s.laborCount)) {
    let qtyN = 0;
    let cntN = 0;
    lines.forEach((line) => {
      if (section === "rebar") qtyN += rebarBuyKg(line, s) / 1e3;
      else if (section === "dig" || section === "fill") qtyN += digVol(line) * (1 + pct(s.factor) / 100);
      else if (section === "finishing") {
        if (isInterlock(line)) qtyN += interlockArea(line);
        else if (finishBand(line.band).unit === "m2") qtyN += finishQty(line);
        else cntN += finishQty(line);
      } else if (section === "carp") {
        if (carpBand(line.band).unit === "count") cntN += carpQty(line);
        else qtyN += carpQty(line);
      } else if (elecBand(line.band).unit === "m") qtyN += elecQty(line);
      else cntN += elecQty(line);
    });
    cost += (s.labor ? qtyN * s.labor : 0) + (s.laborCount ? cntN * s.laborCount : 0);
  }
  return { qty, cost, priced, lines: lines.length };
}
// the site boundary as stored on the record: a list of {e,n} corners
export function boundaryPoints(raw): BoundaryPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: BoundaryPoint[] = [];
  raw.forEach((item) => {
    if (!item || typeof item !== "object") return;
    const e = Number(item.e);
    const n = Number(item.n);
    if (Number.isFinite(e) && Number.isFinite(n)) out.push({ e, n });
  });
  return out;
}

export function gridCalc(data) {
  const d = data || {};
  // an empty readings box is no readings: splitting "" gives one empty piece,
  // which used to count as a single reading of zero and printed an empty grid
  // section in every report
  const readings = String(d.readings || "")
    .split(/[^0-9.]+/)
    .filter((piece) => String(piece).trim() !== "")
    .map((piece) => Number(piece))
    .filter((value) => Number.isFinite(value));
  const factor = pct(parseNum(d.factor) || 0);
  const price = priceNum(parseNum(d.price) || 0);
  const labor = priceNum(parseNum(d.labor) || 0);

  // a survey file turns the section into a real grid: every cell gets a ground
  // level from the points, and its cut or fill against the design level
  const survey = surveyPoints(d.survey);
  const bounds = surveyBounds(survey);
  const size = parseNum(d.gridSize) || 5;
  const designTyped = parseNum(d.design);
  // no silent fallback to the mean ground: a design level that was not typed is
  // missing, and the app says so instead of measuring the site against its own
  // average and printing that average as if it were the design
  const design = Number.isFinite(designTyped) ? designTyped : NaN;
  const boundary = boundaryPoints(d.boundary);
  // the takeoff follows Civil 3D: the TIN over the shots, clipped to the plot
  // boundary, against the design plane. The cell grid stays as the drawing and
  // as the approximate cross-check.
  const faces = Array.isArray(d.surfaceFaces) ? (d.surfaceFaces as number[][]) : [];
  // a second survey file with the finished levels: the design is a surface, not
  // a number, so a street with a fall is measured point by point. It sits on the
  // section and covers every region that has no design surface of its own.
  const sectionSurface = designSurfaceOf(d.designSurface);

  // A site can be several regions, each with its own design level: the plot at
  // -3.00 and the mine at -4.80, measured apart and added up. A single old-style
  // boundary is read as one region, so saved projects keep their numbers.
  const rawRegions = Array.isArray(d.regions) ? d.regions : [];
  const regionDefs = rawRegions
    .map((region, index) => ({
      id: String(region && region.id != null ? region.id : `r${index + 1}`),
      name: String((region && region.name) || `منطقة ${index + 1}`),
      points: boundaryPoints(region && region.points),
      design: parseNum(region && region.design),
      refArea: region && region.refArea != null ? String(region.refArea) : "",
      refCut: region && region.refCut != null ? String(region.refCut) : "",
      refFill: region && region.refFill != null ? String(region.refFill) : "",
      // the region's own design surface wins; without one the section's surface
      // (the imported finished-level file) is what the region is measured against
      designSurface: designSurfaceOf(region && region.designSurface) || sectionSurface,
    }))
    .filter((region) => region.points.length >= 3 || Boolean(region.designSurface));
  if (!regionDefs.length && (boundary.length >= 3 || sectionSurface)) {
    regionDefs.push({
      id: "site",
      name: "\u0627\u0644\u0645\u0648\u0642\u0639",
      points: boundary,
      design,
      refArea: d.refArea != null ? String(d.refArea) : "",
      refCut: d.refCut != null ? String(d.refCut) : "",
      refFill: d.refFill != null ? String(d.refFill) : "",
      designSurface: sectionSurface,
    });
  }
  const regionResults = regionDefs.length
    ? regionVolumes(
        survey,
        faces.length ? faces : null,
        regionDefs.map((region) => ({ id: region.id, name: region.name, points: region.points, design: region.design, designSurface: region.designSurface })),
      )
    : [];
  const regionTotals = regionResults.length
    ? regionResults.reduce(
        (sum, region) => ({
          area: sum.area + region.area,
          cut: sum.cut + region.cut,
          fill: sum.fill + region.fill,
          net: sum.net + region.net,
        }),
        { area: 0, cut: 0, fill: 0, net: 0 },
      )
    : null;
  const clipPolys = regionDefs.map((region) => region.points).filter((poly) => poly.length >= 3);
  const tin = regionTotals
    ? {
        area: regionTotals.area,
        cut: regionTotals.cut,
        fill: regionTotals.fill,
        net: regionTotals.net,
        triangles: faces.length,
        bounded: regionResults.every((region) => region.bounded),
        boundaryArea: 0,
        minGround: 0,
        maxGround: 0,
      }
    : survey.length >= 3 && Number.isFinite(design)
      ? faces.length
        ? tinVolumeFromFaces(survey, faces, design, boundary)
        : tinVolume(survey, design, boundary)
      : null;
  // the grid estimate must be measured at the same design level as the region,
  // or the two lines on screen disagree about what the site is compared to
  const gridDesign = regionDefs.length === 1 && Number.isFinite(regionDefs[0].design) ? regionDefs[0].design : design;
  // one grid over the whole site means one design surface: the section's file,
  // or the single region's own surface. Several regions with a surface each stay
  // on the TIN, which measures them one by one.
  const gridSurface = sectionSurface || (regionDefs.length === 1 ? regionDefs[0].designSurface : null);
  const computed =
    survey.length >= 3 && (Number.isFinite(gridDesign) || Boolean(gridSurface))
      ? computeGrid(survey, size, gridDesign, clipPolys.length ? clipPolys : boundary, gridSurface)
      : null;

  // nothing anywhere to measure against: no region level and no section level
  const designMissing = survey.length >= 3 && !computed && !(tin && (tin.cut > 0 || tin.fill > 0))
    && !regionDefs.some((region) => Number.isFinite(region.design) || Boolean(region.designSurface));

  if (computed) {
    const cut = tin ? tin.cut : computed ? computed.cutTotal : 0;
    const fill = tin ? tin.fill : computed ? computed.fillTotal : 0;
    const buy = cut * (1 + factor / 100);
    return {
      count: survey.length,
      sum: survey.reduce((total, point) => total + point.z, 0),
      avg: bounds ? bounds.avgZ : 0,
      level: regionDefs.length === 1 ? regionDefs[0].design : design,
      area: tin ? tin.area : computed.area,
      depth: bounds ? bounds.avgZ - design : 0,
      cut,
      fill,
      net: tin ? tin.net : computed.netTotal,
      factor,
      buy,
      price,
      labor,
      cost: buy * price,
      laborCost: buy * labor,
      total: buy * price + buy * labor,
      survey: true,
      points: survey,
      bounds,
      size: computed ? computed.size : size,
      design: regionDefs.length === 1 ? regionDefs[0].design : design,
      designMissing,
      // the design surface the grid was measured against, and how much of the
      // site it does not reach
      designSurface: gridSurface,
      designSurfaceName: gridSurface ? gridSurface.name : "",
      designSurfacePoints: gridSurface ? gridSurface.points.length : 0,
      designSurfaceFaces: gridSurface ? gridSurface.faces.length : 0,
      designUncovered: computed ? computed.designUncovered : 0,
      designMin: computed ? computed.designMin : 0,
      designMax: computed ? computed.designMax : 0,
      regionDesigns: regionDefs.map((region) => ({ name: region.name, design: region.design, surface: Boolean(region.designSurface) })),
      cells: computed ? computed.cellsInside : 0,
      cellsOutside: computed ? computed.cellsOutside : 0,
      grid: computed ? (computed as GridResult) : null,
      minGround: tin ? tin.minGround : computed ? computed.minGround : 0,
      maxGround: tin ? tin.maxGround : computed ? computed.maxGround : 0,
      tin: tin as TinResult | null,
      regions: regionResults.map((region, index) => ({
        ...region,
        refArea: regionDefs[index].refArea,
        refCut: regionDefs[index].refCut,
        refFill: regionDefs[index].refFill,
      })),
      bounded: Boolean(tin && tin.bounded),
      boundary,
      boundaryArea: boundaryArea(boundary),
      // the grid is the drawing; the TIN is the number. Kept apart so the panel
      // can say which one it is showing.
      gridCut: computed ? computed.cutTotal : 0,
      gridFill: computed ? computed.fillTotal : 0,
      gridArea: computed ? computed.area : 0
    };
  }

  if (designMissing) {
    // a survey with no design level anywhere: the survey itself stays live (its
    // points, its regions, its plan) but nothing is measured, and the screen and
    // the report say so instead of printing a volume against nothing
    return {
      count: survey.length,
      sum: survey.reduce((total, point) => total + point.z, 0),
      avg: bounds ? bounds.avgZ : 0,
      level: NaN,
      area: 0,
      depth: 0,
      cut: 0,
      fill: 0,
      net: 0,
      factor,
      buy: 0,
      price,
      labor,
      cost: 0,
      laborCost: 0,
      total: 0,
      survey: true,
      points: survey,
      bounds,
      size,
      design: NaN,
      designMissing: true,
      designSurface: gridSurface,
      designSurfaceName: gridSurface ? gridSurface.name : "",
      designSurfacePoints: gridSurface ? gridSurface.points.length : 0,
      designSurfaceFaces: gridSurface ? gridSurface.faces.length : 0,
      designUncovered: 0,
      designMin: 0,
      designMax: 0,
      regionDesigns: regionDefs.map((region) => ({ name: region.name, design: region.design, surface: Boolean(region.designSurface) })),
      cells: 0,
      cellsOutside: 0,
      // an empty grid: the plan and the cell table draw nothing, and no code has
      // to cope with a missing grid object
      grid: {
        size,
        boundary: clipPolys.length ? clipPolys : boundary,
        design: NaN,
        designMin: 0,
        designMax: 0,
        designUncovered: 0,
        cellsUncovered: 0,
        cols: 0,
        rows: 0,
        originE: 0,
        originN: 0,
        cells: [],
        cutTotal: 0,
        fillTotal: 0,
        netTotal: 0,
        area: 0,
        cellsInside: 0,
        cellsOutside: 0,
        minGround: bounds ? bounds.minZ : 0,
        maxGround: bounds ? bounds.maxZ : 0
      } as GridResult,
      minGround: bounds ? bounds.minZ : 0,
      maxGround: bounds ? bounds.maxZ : 0,
      tin: null,
      regions: [],
      bounded: false,
      boundary,
      boundaryArea: 0,
      gridCut: 0,
      gridFill: 0,
      gridArea: 0
    };
  }

  const count = readings.length;
  const sum = readings.reduce((total, value) => total + value, 0);
  const avg = count ? sum / count : 0;
  const level = parseNum(d.level);
  const area = parseNum(d.area) || 0;
  const depth = Number.isFinite(level) && count ? avg - level : 0;
  const cut = depth > 0 ? depth * area : 0;
  const buy = cut * (1 + factor / 100);
  const cost = buy * price;
  const laborCost = buy * labor;
  return {
    count,
    sum,
    avg,
    level: Number.isFinite(level) ? level : null,
    area,
    depth,
    cut,
    fill: 0,
    net: cut,
    factor,
    buy,
    price,
    labor,
    cost,
    laborCost,
    total: cost + laborCost,
    survey: false,
    points: [] as SurveyPoint[],
    bounds,
    size,
    design: Number.isFinite(design) ? design : null,
    cells: 0,
    cellsOutside: 0,
    grid: null as GridResult | null,
    minGround: 0,
    maxGround: 0,
    tin: null as TinResult | null,
    bounded: false,
    boundary,
    boundaryArea: boundaryArea(boundary),
    gridCut: 0,
    gridFill: 0,
    gridArea: 0
  };
}

// the saved survey: a list of {id, e, n, z}; anything else in the list is ignored
export function surveyPoints(raw): SurveyPoint[] {
  if (!Array.isArray(raw)) return [];
  const out: SurveyPoint[] = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const e = Number(item.e);
    const n = Number(item.n);
    const z = Number(item.z);
    if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(z)) return;
    out.push({ id: String(item.id == null ? index + 1 : item.id), e, n, z });
  });
  return out;
}

export function gridSummary(data) {
  const g = gridCalc(data);
  const s = settingsOf("grid", data);
  return {
    settings: s,
    grid: g,
    lines: g.buy > 0 ? 1 : 0,
    cost: g.total,
    priced: g.buy > 0 && (g.price > 0 || g.labor > 0) ? 1 : 0,
    usedBrackets: 0,
    kg: 0,
    tons: 0,
    bars: 0,
    metres: 0,
    cut: g.cut,
    buy: g.buy,
    pieces: 0,
    areaCut: 0,
    areaBuy: 0,
    count: g.count,
    metresCut: 0,
    metresBuy: 0,
    totalQty: g.buy,
    typedQty: false,
    ownQty: 0,
    ownCost: 0,
    ownLaborQty: 0,
    ownLaborCost: 0,
    unitPrice: g.buy > 0 ? g.total / g.buy : 0,
    labor: g.labor,
    laborCount: 0,
    laborQty: g.buy,
    laborCost: g.laborCost
  };
}
export function sectionSummary(section, data) {
  if (section === "grid") return gridSummary(data);
  const s = settingsOf(section, data);
  const brackets = data && data.brackets || [];
  const sum = {
    settings: s,
    lines: 0,
    cost: 0,
    priced: 0,
    usedBrackets: 0,
    kg: 0,
    tons: 0,
    bars: 0,
    metres: 0,
    cut: 0,
    buy: 0,
    pieces: 0,
    areaCut: 0,
    areaBuy: 0,
    count: 0,
    metresCut: 0,
    metresBuy: 0,
    totalQty: 0,
    typedQty: false,
    ownQty: 0,
    ownCost: 0,
    ownLaborQty: 0,
    ownLaborCost: 0,
    labor: 0,
    laborCount: 0,
    laborQty: 0,
    laborCost: 0,
    unitPrice: 0
  };
  brackets.forEach((bracket) => {
    const lines = bracket && bracket.lines || [];
    if (lines.length) sum.usedBrackets += 1;
    lines.forEach((line) => {
      sum.lines += 1;
      const value = lineCost(section, line, s);
      if (value !== null) {
        sum.cost += value;
        sum.priced += 1;
      }
      if (section === "rebar") {
        sum.kg += rebarBuyKg(line, s);
        sum.bars += Number(line.count) || 0;
        sum.metres += rebarMetres(line);
      } else if (section === "concrete") {
        sum.cut += concreteVol(line);
        sum.buy += concreteBuy(line, s);
        sum.pieces += Number(line.count) || 0;
      } else if (section === "dig" || section === "fill") {
        sum.cut += digVol(line);
        sum.buy += digVol(line) * (1 + pct(s.factor) / 100);
        sum.pieces += Number(line.count) || 0;
      } else if (section === "finishing") {
        if (isInterlock(line)) {
          sum.areaCut += interlockArea(line);
          sum.areaBuy += interlockQty(line);
        } else if (finishBand(line.band).unit === "m2") {
          sum.areaCut += finishQty(line);
          sum.areaBuy += finishBuy(line, s);
        } else {
          sum.count += finishQty(line);
        }
      } else if (section === "carp") {
        const unit = carpBand(line.band).unit;
        if (unit === "m2") {
          sum.areaCut += carpQty(line);
          sum.areaBuy += carpBuy(line, s);
        } else if (unit === "m") {
          sum.metresCut += carpQty(line);
          sum.metresBuy += carpBuy(line, s);
        } else {
          sum.count += carpQty(line);
        }
      } else if (elecBand(line.band).unit === "m") {
        sum.metresCut += elecQty(line);
        sum.metresBuy += elecBuy(line, s);
      } else {
        sum.count += elecQty(line);
      }
    });
  });
  sum.tons = sum.kg / 1e3;
  if (section === "concrete") {
    const unit = s.price;
    let ownQty = 0;
    let ownCost = 0;
    let ownLaborQty = 0;
    let ownLaborCost = 0;
    let pricedLines = 0;
    brackets.forEach((bracket) => {
      (bracket && bracket.lines || []).forEach((line) => {
        const own = isPile(line) ? pileUnitPrice(line) : priceNum(line.price);
        const rate = lineLaborRate("concrete", line);
        if (!own && !rate) return;
        pricedLines += 1;
        const volume = concreteBuy(line, s);
        if (own) {
          ownQty += volume;
          ownCost += isPile(line) ? (Number(line.count) || 0) * own : volume * own;
        }
        if (rate) {
          const cut = concreteVol(line);
          ownLaborQty += cut;
          ownLaborCost += lineLaborCost("concrete", line, s);
        }
      });
    });
    const typed = parseNum(data && data.totalQty || 0) || 0;
    const qty = typed > 0 ? typed : sum.buy;
    const rest = Math.max(qty - ownQty, 0);
    sum.totalQty = qty;
    sum.typedQty = typed > 0;
    sum.ownQty = ownQty;
    sum.ownCost = ownCost;
    const labor2 = s.labor || 0;
    // the section rate covers the poured volume that has no rate of its own
    const laborQty = Math.max((typed > 0 ? qty : sum.cut) - ownLaborQty, 0);
    sum.labor = labor2;
    sum.laborQty = laborQty;
    sum.ownLaborQty = ownLaborQty;
    sum.ownLaborCost = ownLaborCost;
    sum.laborCost = labor2 * laborQty + ownLaborCost;
    sum.cost = ownCost + (unit ? rest * unit : 0) + sum.laborCost;
    sum.unitPrice = qty > 0 ? sum.cost / qty : unit + labor2;
    sum.priced = unit || labor2 ? sum.lines : pricedLines;
  }
  if (section !== "concrete") {
    const laborN = s.labor || 0;
    const laborCnt = s.laborCount || 0;
    let laborQtyN = 0;
    if (section === "rebar") laborQtyN = sum.tons;
    else if (section === "finishing") laborQtyN = sum.areaCut;
    else if (section === "carp") laborQtyN = sum.areaCut + sum.metresCut;
    else if (section === "dig" || section === "fill") laborQtyN = sum.buy;
    else laborQtyN = sum.metresCut;
    sum.labor = laborN;
    sum.laborCount = laborCnt;
    sum.laborQty = laborQtyN;
    sum.laborCost = laborN * laborQtyN + laborCnt * sum.count;
    sum.cost += sum.laborCost;
    if ((laborN > 0 || laborCnt > 0) && sum.priced === 0) sum.priced = sum.lines;
  }
  return sum;
}
export function sectionHeadline(section, sum) {
  if (section === "rebar") {
    return [
      { t: fmt(sum.kg), ltr: true },
      { t: "\u0643\u062C\u0645" },
      { t: "\xB7" },
      { t: fmt(sum.tons, 3), ltr: true },
      { t: "\u0637\u0646" }
    ];
  }
  if (section === "concrete") {
    return [{ t: fmt(sum.totalQty || sum.buy), ltr: true }, { t: "\u0645\xB3" }];
  }
  if (section === "dig" || section === "fill" || section === "grid") {
    return [{ t: fmt(sum.buy), ltr: true }, { t: "\u0645\xB3" }];
  }
  if (section === "finishing") {
    const parts2 = [{ t: fmt(sum.areaBuy), ltr: true }, { t: "\u0645\xB2" }];
    if (sum.count > 0) parts2.push({ t: "\xB7" }, { t: fmt(sum.count, 0), ltr: true }, { t: "\u0639\u062F\u062F" });
    return parts2;
  }
  if (section === "carp") {
    const head = [];
    if (sum.areaBuy > 0) head.push({ t: fmt(sum.areaBuy), ltr: true }, { t: "\u0645\xB2" });
    if (sum.metresBuy > 0) {
      if (head.length) head.push({ t: "\xB7" });
      head.push({ t: fmt(sum.metresBuy), ltr: true }, { t: "\u0645.\u0637" });
    }
    if (sum.count > 0) {
      if (head.length) head.push({ t: "\xB7" });
      head.push({ t: fmt(sum.count, 0), ltr: true }, { t: "\u0639\u062F\u062F" });
    }
    return head.length ? head : [{ t: fmt(0), ltr: true }, { t: "\u0639\u062F\u062F" }];
  }
  const parts = [{ t: fmt(sum.metresBuy), ltr: true }, { t: "\u0645.\u0637" }];
  if (sum.count > 0) parts.push({ t: "\xB7" }, { t: fmt(sum.count, 0), ltr: true }, { t: "\u0639\u062F\u062F" });
  return parts;
}
export function partsText(parts) {
  return parts.map((part) => part.t).join(" ");
}
export function groupKey(section, line) {
  if (section === "rebar") return String(Number(line.dia) || 0);
  if (section === "concrete") return isPile(line) ? `khawaziq-${pileTypeId(line.pile)}` : concreteElement(line.type).id;
  if (section === "dig") return "dig";
  if (section === "fill") return fillType(line.type).id;
  if (section === "finishing") return finishBand(line.band).id;
  if (section === "carp") return carpBand(line.band).id;
  return elecBand(line.band).id;
}
export function groupLabel(section, line) {
  if (section === "rebar") return `\u0642\u0637\u0631 ${fmt(line.dia, 0)} \u0645\u0645`;
  if (section === "concrete") return isPile(line) ? pileType(line.pile).label : concreteElement(line.type).label;
  if (section === "dig") return "\u062D\u0641\u0631";
  if (section === "fill") return fillType(line.type).label;
  if (section === "finishing") return finishBand(line.band).label;
  if (section === "carp") return carpBand(line.band).label;
  return elecBand(line.band).label;
}
export function groupOrder(section, key) {
  if (section === "rebar") return Number(key) || 0;
  if (section === "concrete") {
    if (String(key).indexOf("khawaziq") === 0) {
      const at = CONCRETE_ELEMENTS.findIndex((item) => item.id === "khawaziq");
      return at + PILE_TYPES.findIndex((item) => `khawaziq-${item.id}` === key) / 10;
    }
    return CONCRETE_ELEMENTS.findIndex((item) => item.id === key);
  }
  if (section === "dig") return 0;
  if (section === "fill") return FILL_TYPES.findIndex((item) => item.id === key);
  if (section === "finishing") return FINISH_BANDS.findIndex((item) => item.id === key);
  if (section === "carp") return CARP_BANDS.findIndex((item) => item.id === key);
  return ELEC_BANDS.findIndex((item) => item.id === key);
}
export function groupLine(section, line, s, cost) {
  const parts = [];
  if (section === "rebar") {
    parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
    parts.push({ t: "=" });
    parts.push({ t: fmt(rebarCutKg(line)), ltr: true });
    parts.push({ t: "\u0643\u062C\u0645" });
  } else if (section === "concrete" && isPile(line)) {
    parts.push({
      t: `${Number(line.count) || 0} \xD7 \u2300 ${fmt(pileDiaCm(line), 0)} \u0633\u0645 \xD7 ${fmt(pileDepth(line))} \u0645`,
      ltr: true
    });
    parts.push({ t: "=" });
    parts.push({ t: fmt(concreteBuy(line, s)), ltr: true });
    parts.push({ t: "\u0645\xB3" });
  } else if (section === "concrete" || section === "dig" || section === "fill") {
    parts.push({
      t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \xD7 ${fmt(line.hgt)} \u0645`,
      ltr: true
    });
    parts.push({ t: "=" });
    parts.push({ t: fmt(concreteBuy(line, s)), ltr: true });
    parts.push({ t: "\u0645\xB3" });
  } else if (section === "finishing") {
    if (isInterlock(line)) {
      parts.push({ t: `\u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(interlockArea(line))} \u0645\xB2`, ltr: false });
      parts.push({ t: "\xB7" });
      parts.push({ t: fmt(interlockQty(line)), ltr: true });
      parts.push({ t: "\u0645\xB2 \u0628\u0627\u0644\u0647\u0627\u0644\u0643" });
    } else if (finishBand(line.band).unit === "m2") {
      parts.push({
        t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \u0645`,
        ltr: true
      });
      parts.push({ t: "=" });
      parts.push({ t: fmt(finishBuy(line, s)), ltr: true });
      parts.push({ t: "\u0645\xB2" });
    } else {
      parts.push({ t: `${Number(line.count) || 0} \u0639\u062F\u062F`, ltr: true });
      const size = finishSize(line);
      if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
    }
  } else if (section === "carp") {
    const unit = carpBand(line.band).unit;
    if (unit === "m2") {
      parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \u0645`, ltr: true });
      parts.push({ t: "=" });
      parts.push({ t: fmt(carpBuy(line, s)), ltr: true });
      parts.push({ t: "\u0645\xB2" });
    } else if (unit === "m") {
      parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
      parts.push({ t: "=" });
      parts.push({ t: fmt(carpBuy(line, s)), ltr: true });
      parts.push({ t: "\u0645.\u0637" });
    } else {
      parts.push({ t: `${Number(line.count) || 0} \u0639\u062F\u062F`, ltr: true });
      const size = carpSize(line);
      if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
    }
  } else if (elecBand(line.band).unit === "m") {
    parts.push({ t: `${elecRuns(line)} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
    parts.push({ t: "=" });
    parts.push({ t: fmt(elecBuy(line, s)), ltr: true });
    parts.push({ t: "\u0645.\u0637" });
    const size = sizeLabel(line);
    if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
  } else {
    parts.push({ t: `${Number(line.count) || 0} \u0639\u062F\u062F`, ltr: true });
  }
  if (cost !== null && cost !== void 0) {
    parts.push({ t: "\xB7" });
    parts.push({ t: money(cost), ltr: true });
    parts.push({ t: "\u062C.\u0645" });
  }
  return { parts };
}
export function sectionGroups(section, data) {
  const s = settingsOf(section, data);
  const groups = /* @__PURE__ */ new Map();
  (data && data.brackets || []).forEach((bracket) => {
    (bracket && bracket.lines || []).forEach((line) => {
      const key = groupKey(section, line);
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          label: groupLabel(section, line),
          unit: lineUnit(section, line),
          digits: lineDigits(section, line),
          qty: 0,
          cost: 0,
          priced: 0,
          lines: []
        });
      }
      const group = groups.get(key);
      const cost = lineCost(section, line, s);
      group.qty += lineQty(section, line, s);
      if (cost !== null) {
        group.cost += cost;
        group.priced += 1;
      }
      group.lines.push(groupLine(section, line, s, cost));
    });
  });
  return Array.from(groups.values()).sort((a, b3) => groupOrder(section, a.key) - groupOrder(section, b3.key));
}
export function sectionNotes(section, sum) {
  const notes = [];
  const waste = sum.settings.wastage;
  if (section === "grid") {
    const g = sum.grid || gridCalc({});
    if (g.survey) {
      // a surveyed grid is described by its points and its cells, not by an
      // average depth times an area
      notes.push(`\u0631\u0641\u0639 \u0645\u0633\u0627\u062D\u064A: ${fmt(g.points.length, 0)} \u0646\u0642\u0637\u0629\u060C \u0648\u0645\u0646\u0627\u0633\u064A\u0628 \u0627\u0644\u0646\u0642\u0627\u0637 \u0645\u0646 ${fmt(g.bounds ? g.bounds.minZ : g.minGround, 3)} \u0625\u0644\u0649 ${fmt(g.bounds ? g.bounds.maxZ : g.maxGround, 3)} \u0645.`);
      // the design is a surface when a finished-level file was imported: named
      // with its own range, never printed as a level of zero
      notes.push(
        g.designSurfaceName
          ? `شبكة ${fmt(g.size, 0)} \xD7 ${fmt(g.size, 0)} \u0645: ${fmt(g.cells, 0)} \u062E\u0627\u0646\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0631\u0641\u0639 (${fmt(g.area, 0)} \u0645\xB2)\u060C \u0648\u0627\u0644\u062D\u0633\u0627\u0628 \u0628\u064A\u0646 \u0633\u0637\u062D \u0627\u0644\u0623\u0631\u0636 \u0648\u0633\u0637\u062D \u0627\u0644\u062A\u0634\u0637\u064A\u0628 \xAB${g.designSurfaceName}\xBB (${fmt(g.designSurfacePoints, 0)} \u0646\u0642\u0637\u0629\u060C \u0645\u0646 ${fmt(g.designMin, 3)} \u0644\u0640 ${fmt(g.designMax, 3)} \u0645).`
          : `\u0634\u0628\u0643\u0629 ${fmt(g.size, 0)} \xD7 ${fmt(g.size, 0)} \u0645: ${fmt(g.cells, 0)} \u062E\u0627\u0646\u0629 \u062F\u0627\u062E\u0644 \u0627\u0644\u0631\u0641\u0639 (${fmt(g.area, 0)} \u0645\xB2)\u060C \u0648\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 ${fmt(g.design, 3)} \u0645.`,
      );
      if (g.designSurfaceName && g.designUncovered > 0) {
        notes.push(`${fmt(g.designUncovered, 0)} \u0645\xB2 \u062C\u0648\u0651\u0647 \u0627\u0644\u0645\u0648\u0642\u0639 \u0628\u0631\u0651\u0647 \u0633\u0637\u062D \u0627\u0644\u062A\u0634\u0637\u064A\u0628 \u0648\u0645\u0634 \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062D\u0641\u0631 \u0648\u0644\u0627 \u0627\u0644\u0631\u062F\u0645.`);
      }
      notes.push(`\u0627\u0644\u062D\u0641\u0631 ${fmt(g.cut, 2)} \u0645\xB3 \u0648\u0627\u0644\u0631\u062F\u0645 ${fmt(g.fill, 2)} \u0645\xB3\u060C \u0648\u0627\u0644\u0635\u0627\u0641\u064A ${fmt(Math.abs(g.net), 2)} \u0645\xB3 ${g.net >= 0 ? "\u062D\u0641\u0631" : "\u0631\u062F\u0645"}.`);
      if (g.cellsOutside > 0) {
        notes.push(`${fmt(g.cellsOutside, 0)} \u062E\u0627\u0646\u0629 \u0628\u0631\u0651\u0647 \u062D\u062F\u0648\u062F \u0627\u0644\u0631\u0641\u0639 \u0648\u0645\u0634 \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062D\u0633\u0628\u0629.`);
      }
      if (g.factor > 0) notes.push(`\u0632\u064A\u0627\u062F\u0629 \u0627\u0646\u062A\u0641\u0627\u0634 ${fmt(g.factor, 0)}% \u0645\u062D\u0633\u0648\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u062D\u0641\u0631.`);
      return notes;
    }
    notes.push(`\u0639\u062F\u062F \u0627\u0644\u0642\u0631\u0627\u0621\u0627\u062A: ${fmt(g.count, 0)} \u0642\u0631\u0627\u0621\u0629\u060C \u0648\u0645\u062C\u0645\u0648\u0639\u0647\u0627 ${fmt(g.sum, 3)} \u0645.`);
    notes.push(`\u0627\u0644\u0645\u062A\u0648\u0633\u0637 ${fmt(g.avg, 3)} \u0645\u060C \u0648\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062D\u0641\u0631 ${g.level === null ? "\u0645\u0634 \u0645\u062D\u062F\u062F" : fmt(g.level, 3) + " \u0645"}.`);
    notes.push(`\u0639\u0645\u0642 \u0627\u0644\u062D\u0641\u0631 ${fmt(Math.max(g.depth, 0), 3)} \u0645 \xD7 \u0645\u0633\u0627\u062D\u0629 ${fmt(g.area, 2)} \u0645\xB2 = ${fmt(g.cut)} \u0645\xB3\u060C \u0648\u0628\u0639\u062F \u0627\u0644\u0627\u0646\u062A\u0641\u0627\u0634 ${fmt(g.factor, 0)}% \u0628\u0642\u0649 ${fmt(g.buy)} \u0645\xB3.`);
    if (g.depth < 0) notes.push("\u0627\u0644\u0645\u0646\u0633\u0648\u0628 \u0623\u0639\u0644\u0649 \u0645\u0646 \u0627\u0644\u0645\u062A\u0648\u0633\u0637\u060C \u0641\u0645\u0641\u064A\u0634 \u062D\u0641\u0631 \u0628\u0627\u0644\u062D\u0633\u0628\u0629 \u062F\u064A.");
    return notes;
  }
  if (section === "rebar") {
    if (sum.settings.lap > 0) notes.push(`\u0632\u064A\u0627\u062F\u0629 \u0648\u0635\u0644\u0629 ${fmt(sum.settings.lap, 0)}% \u0645\u062D\u0633\u0648\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u0648\u0632\u0646.`);
    if (waste > 0) notes.push(`\u0632\u064A\u0627\u062F\u0629 \u0647\u0627\u0644\u0643 ${fmt(waste, 0)}% \u0645\u062D\u0633\u0648\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u0648\u0632\u0646.`);
    notes.push(`\u0648\u0632\u0646 \u0627\u0644\u0642\u0637\u0639 \u0645\u0646 \u063A\u064A\u0631 \u0627\u0644\u0632\u064A\u0627\u062F\u0627\u062A: ${fmt(sum.kg / ((1 + sum.settings.lap / 100) * (1 + waste / 100)))} \u0643\u062C\u0645.`);
    notes.push(`\u0639\u062F\u062F \u0627\u0644\u0623\u0633\u064A\u0627\u062E: ${fmt(sum.bars, 0)} \u0633\u064A\u062E\u060C \u0648\u0623\u0637\u0648\u0627\u0644\u0647\u0627 ${fmt(sum.metres)} \u0645.`);
    if (sum.labor > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \u0644\u0644\u0637\u0646 \xD7 ${fmt(sum.laborQty, 3)} \u0637\u0646 = ${fmt(sum.laborCost)} \u062C.\u0645\u060C \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0643\u0644\u0641\u0629.`);
    }
  } else if (section === "concrete") {
    if (sum.settings.mix && sum.settings.mix.filled) {
      notes.push(
        `\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0645\u062A\u0631 \u0645\u0646 \u0627\u0644\u062E\u0644\u0637\u0629: ${fmt(sum.settings.mix.total)} \u062C.\u0645 (` + sum.settings.mix.lines.map((line) => `${line.label} ${fmt(line.qty, 2)} ${line.unit}`).join(" + ") + ")."
      );
    }
    if (sum.labor > 0) {
      notes.push(
        `\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \xD7 ${fmt(sum.laborQty)} \u0645\xB3 \u0645\u0635\u0628\u0648\u0628\u0629 (\u0645\u0646 \u063A\u064A\u0631 \u0647\u0627\u0644\u0643) = ${fmt(sum.laborCost)} \u062C.\u0645\u060C \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0643\u0644\u064A\u0629.`
      );
    }
    if (sum.ownLaborCost > 0) {
      notes.push(
        `\u0645\u0635\u0646\u0639\u064A\u0629 \u0633\u0637\u0631 \u0639\u0644\u0649 ${fmt(sum.ownLaborQty)} \u0645\xB3 = ${fmt(sum.ownLaborCost)} \u062C.\u0645\u060C \u0648\u0627\u0644\u0628\u0627\u0642\u064A \u0628\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0642\u0633\u0645.`
      );
    }
    if (sum.typedQty && sum.totalQty > 0) {
      notes.push(
        sum.lines > 0
          ? `\u0627\u0644\u0643\u0645\u064A\u0629 \u0627\u0644\u0643\u0644\u064A\u0629 \u0627\u0644\u0644\u064A \u0643\u062A\u0628\u062A\u0647\u0627 (${fmt(sum.totalQty)} \u0645\xB3) \u0647\u064A \u0627\u0644\u0644\u064A \u0627\u062A\u0633\u0639\u0631\u062A\u060C \u0648\u0628\u0646\u0648\u062F \u0627\u0644\u0639\u0646\u0627\u0635\u0631 \u0644\u0644\u062A\u0641\u0635\u064A\u0644 \u0628\u0633.`
          : `\u0627\u0644\u0643\u0645\u064A\u0629 \u0627\u0644\u0643\u0644\u064A\u0629 \u0627\u0644\u0644\u064A \u0643\u062A\u0628\u062A\u0647\u0627: ${fmt(sum.totalQty)} \u0645\xB3.`
      );
    }
    if (sum.lines > 0 && waste > 0) {
      notes.push(`\u0647\u0627\u0644\u0643 ${fmt(waste, 0)}%: ${fmt(sum.buy - sum.cut)} \u0645\xB3.`);
      notes.push(`\u062D\u062C\u0645 \u0627\u0644\u0642\u0637\u0639: ${fmt(sum.cut)} \u0645\xB3\u060C \u0648\u062D\u062C\u0645 \u0627\u0644\u0634\u0631\u0627\u0621: ${fmt(sum.buy)} \u0645\xB3.`);
    } else if (sum.lines > 0) {
      notes.push(`\u062D\u062C\u0645 \u0627\u0644\u0642\u0637\u0639: ${fmt(sum.cut)} \u0645\xB3.`);
    }
    if (sum.lines > 0) notes.push(`\u0639\u062F\u062F \u0627\u0644\u0642\u0637\u0639: ${fmt(sum.pieces, 0)}.`);
  } else if (section === "dig" || section === "fill") {
    if (sum.settings.factor > 0) {
      notes.push(
        `\u0627\u0644\u062D\u062C\u0645 \u0627\u0644\u0635\u0627\u0641\u064A: ${fmt(sum.cut)} \u0645\xB3\u060C \u0648\u0628\u0639\u062F \u0645\u0639\u0627\u0645\u0644 ${section === "dig" ? "\u0627\u0644\u0627\u0646\u062A\u0641\u0627\u0634" : "\u0627\u0644\u062F\u0645\u0643"} ${fmt(sum.settings.factor, 0)}%: ${fmt(sum.buy)} \u0645\xB3\u060C \u0648\u0639\u0644\u064A\u0647\u0627 \u0627\u0644\u0633\u0639\u0631 \u0648\u0627\u0644\u0645\u0635\u0646\u0639\u064A\u0629.`
      );
    } else {
      notes.push(`\u0627\u0644\u062D\u062C\u0645: ${fmt(sum.cut)} \u0645\xB3 \u0645\u0646 ${fmt(sum.pieces, 0)} \u0642\u0637\u0639\u0629.`);
    }
    if (section === "fill" && sum.settings.fillMix && sum.settings.fillMix.filled) {
      const fm = sum.settings.fillMix;
      notes.push(`\u062A\u0643\u0644\u0641\u0629 \u0627\u0644\u0645\u062A\u0631 \u0645\u0646 \u0627\u0644\u062E\u0644\u0637\u0629: ${fmt(fm.total)} \u062C.\u0645 (\u0631\u0645\u0644 ${fmt(fm.sandPct, 0)}% \xD7 ${fmt(fm.sandPrice)} + \u0631\u0643\u0627\u0645 ${fmt(fm.aggPct, 0)}% \xD7 ${fmt(fm.aggPrice)}).`);
    }
    if (sum.labor > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \xD7 ${fmt(sum.laborQty)} \u0645\xB3 = ${fmt(sum.laborCost)} \u062C.\u0645.`);
    }
  } else if (section === "finishing") {
    if (waste > 0) notes.push(`\u0647\u0627\u0644\u0643 ${fmt(waste, 0)}% \u0639\u0644\u0649 \u0628\u0646\u0648\u062F \u0627\u0644\u0645\u0633\u0627\u062D\u0627\u062A \u0628\u0633: ${fmt(sum.areaCut)} \u0645\xB2 \u0635\u0627\u0641\u064A\u060C ${fmt(sum.areaBuy)} \u0645\xB2 \u0628\u0627\u0644\u0647\u0627\u0644\u0643.`);
    else notes.push(`\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0645\u0633\u0627\u062D\u0627\u062A: ${fmt(sum.areaCut)} \u0645\xB2.`);
    if (sum.count > 0) notes.push(`\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u062F\u062F: ${fmt(sum.count, 0)} \u0639\u062F\u062F.`);
    if (sum.labor > 0) {
      const lu = section === "finishing" ? "\u0645\xB2" : "\u0645.\u0637";
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \u0644\u0644\u0648\u062D\u062F\u0629 \xD7 ${fmt(sum.laborQty)} ${lu} = ${fmt(sum.labor * sum.laborQty)} \u062C.\u0645.`);
    }
    if (sum.laborCount > 0 && sum.count > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.laborCount, 2)} \u062C.\u0645 \u0644\u0644\u0639\u062F\u062F \xD7 ${fmt(sum.count, 0)} = ${fmt(sum.laborCount * sum.count)} \u062C.\u0645.`);
    }
  } else if (section === "carp") {
    if (waste > 0) {
      notes.push(`\u0647\u0627\u0644\u0643 ${fmt(waste, 0)}% \u0639\u0644\u0649 \u0627\u0644\u0634\u0628\u0627\u0628\u064A\u0643 \u0648\u0627\u0644\u062F\u0648\u0627\u0644\u064A\u0628 \u0648\u0627\u0644\u0645\u0637\u0627\u0628\u062E \u0628\u0633\u060C \u0645\u0634 \u0639\u0644\u0649 \u0627\u0644\u0623\u0628\u0648\u0627\u0628.`);
    }
    if (sum.areaBuy > 0) notes.push(`\u0627\u0644\u0634\u0628\u0627\u0628\u064A\u0643: ${fmt(sum.areaBuy)} \u0645\xB2.`);
    if (sum.metresBuy > 0) notes.push(`\u0627\u0644\u0645\u0637\u0627\u0628\u062E \u0648\u0627\u0644\u062F\u0648\u0627\u0644\u064A\u0628: ${fmt(sum.metresBuy)} \u0645.\u0637.`);
    if (sum.count > 0) notes.push(`\u0627\u0644\u0623\u0628\u0648\u0627\u0628 \u0648\u0627\u0644\u0642\u0637\u0639: ${fmt(sum.count, 0)} \u0639\u062F\u062F.`);
    if (sum.labor > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \u0644\u0644\u0648\u062D\u062F\u0629 \xD7 ${fmt(sum.laborQty)} = ${fmt(sum.labor * sum.laborQty)} \u062C.\u0645\u060C \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062A\u0643\u0644\u0641\u0629.`);
    }
    if (sum.laborCount > 0 && sum.count > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.laborCount, 2)} \u062C.\u0645 \u0644\u0644\u0639\u062F\u062F \xD7 ${fmt(sum.count, 0)} = ${fmt(sum.laborCount * sum.count)} \u062C.\u0645.`);
    }
  } else {
    if (waste > 0) notes.push(`\u0647\u0627\u0644\u0643 ${fmt(waste, 0)}% \u0639\u0644\u0649 \u0627\u0644\u0645\u0648\u0627\u0633\u064A\u0631 \u0648\u0627\u0644\u0623\u0633\u0644\u0627\u0643 \u0628\u0633: ${fmt(sum.metresCut)} \u0645.\u0637 \u0635\u0627\u0641\u064A\u060C ${fmt(sum.metresBuy)} \u0645.\u0637 \u0628\u0627\u0644\u0647\u0627\u0644\u0643.`);
    else notes.push(`\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0623\u0637\u0648\u0627\u0644: ${fmt(sum.metresCut)} \u0645.\u0637.`);
    if (sum.count > 0) notes.push(`\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u062F\u062F: ${fmt(sum.count, 0)} \u0639\u062F\u062F.`);
    if (sum.labor > 0) {
      const lu = section === "finishing" ? "\u0645\xB2" : "\u0645.\u0637";
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.labor, 2)} \u062C.\u0645 \u0644\u0644\u0648\u062D\u062F\u0629 \xD7 ${fmt(sum.laborQty)} ${lu} = ${fmt(sum.labor * sum.laborQty)} \u062C.\u0645.`);
    }
    if (sum.laborCount > 0 && sum.count > 0) {
      notes.push(`\u0645\u0635\u0646\u0639\u064A\u0629 ${fmt(sum.laborCount, 2)} \u062C.\u0645 \u0644\u0644\u0639\u062F\u062F \xD7 ${fmt(sum.count, 0)} = ${fmt(sum.laborCount * sum.count)} \u062C.\u0645.`);
    }
  }
  return notes;
}
export function grandTotal(state) {
  let cost = 0;
  let priced = 0;
  let lines = 0;
  let sections = 0;
  SECTIONS.forEach((section) => {
    const sum = sectionSummary(section.id, state && state[section.id]);
    cost += sum.cost;
    priced += sum.priced;
    lines += sum.lines;
    if (sum.lines || sum.totalQty > 0) sections += 1;
  });
  return { cost, priced, lines, sections, unpriced: lines - priced };
}
export function reportText(state, dateLabel, owner) {
  const out = owner ? [owner, "\u062D\u0635\u0631 \u0634\u0627\u0645\u0644 \xB7 " + dateLabel, ""] : ["\u062D\u0635\u0631 \u0634\u0627\u0645\u0644 \xB7 " + dateLabel, ""];
  const grand = grandTotal(state);
  let any = false;
  SECTIONS.forEach((section) => {
    const data = state && state[section.id] || {};
    const sum = sectionSummary(section.id, data);
    if (!sum.lines && !(sum.totalQty > 0)) return;
    any = true;
    out.push("\u25A0 " + section.title + " \xB7 " + partsText(sectionHeadline(section.id, sum)));
    if (sum.cost > 0) out.push(`\u0627\u0644\u062A\u0643\u0644\u0641\u0629: ${money(sum.cost)} \u062C.\u0645` + (sum.priced < sum.lines ? " (\u0641\u064A \u0628\u0646\u0648\u062F \u0645\u0646 \u063A\u064A\u0631 \u0633\u0639\u0631)" : ""));
    (data.brackets || []).forEach((bracket, index) => {
      const lines = bracket && bracket.lines || [];
      if (!lines.length) return;
      const bt = bracketTotals(section.id, bracket, sum.settings);
      const head = section.id === "rebar" ? `${fmt(bt.qty)} \u0643\u062C\u0645` : section.id === "concrete" ? `${fmt(bt.qty)} \u0645\xB3` : itemsPhrase(bt.lines);
      const showCost = bt.cost > 0 && !(section.id === "concrete" && sum.typedQty);
      out.push(`\u0642\u0648\u0633 ${index + 1}: ${head}` + (showCost ? ` \xB7 ${money(bt.cost)} \u062C.\u0645` : ""));
    });
    sectionGroups(section.id, data).forEach((group) => {
      out.push(
        `${group.label}: ${fmt(group.qty, group.digits)} ${group.unit}` + (group.priced ? ` \xB7 ${money(group.cost)} \u062C.\u0645` : "")
      );
      group.lines.forEach((item) => out.push("   " + partsText(item.parts)));
    });
    sectionNotes(section.id, sum).forEach((note) => out.push(note));
    out.push("");
  });
  if (!any) {
    out.push("\u0645\u0641\u064A\u0634 \u0628\u0646\u0648\u062F \u0645\u0633\u062C\u0644\u0629.");
    return out.join("\n");
  }
  out.push(`\u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A \u0627\u0644\u0639\u0627\u0645: ${money(grand.cost)} \u062C.\u0645`);
  if (grand.unpriced > 0) {
    out.push(
      `\u0641\u064A ${countPhrase(grand.unpriced, { one: "\u0628\u0646\u062F \u0648\u0627\u062D\u062F", two: "\u0628\u0646\u062F\u064A\u0646", few: "\u0628\u0646\u0648\u062F", many: "\u0628\u0646\u062F" })} \u0645\u0646 \u063A\u064A\u0631 \u0633\u0639\u0631\u060C \u0645\u0634 \u062F\u0627\u062E\u0644\u064A\u0646 \u0641\u064A \u0627\u0644\u0625\u062C\u0645\u0627\u0644\u064A.`
    );
  }
  out.push("\u0627\u0644\u0623\u0633\u0639\u0627\u0631 \u0627\u0646\u062A \u0627\u0644\u0644\u064A \u0643\u062A\u0628\u062A\u0647\u0627\u060C \u0648\u0627\u0644\u0628\u0631\u0646\u0627\u0645\u062C \u0645\u0634 \u0639\u0627\u0631\u0641 \u0623\u0633\u0639\u0627\u0631 \u0627\u0644\u0633\u0648\u0642.");
  return out.join("\n");
}
