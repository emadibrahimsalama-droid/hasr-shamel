// The document model: normalisation of a stored takeoff, the human labels for
// a line, and the report model that the screen, the PDF and the spreadsheet all
// share. One implementation, so a reviewed project exports exactly like the
// owner's own screen.

import { BRAND } from '../brand';
import {
  SECTIONS,
  SECTION_IDS,
  bracketTotals,
  carpBand,
  carpSize,
  concreteElement,
  elecBand,
  fillType,
  finishBand,
  finishSize,
  fmt,
  grandTotal,
  isPile,
  pileType,
  pileParts,
  pilePartRate,
  pilePartQty,
  pilePartUnit,
  pilePartText,
  pileMixCost,
  pilePartsCost,
  pileUnitPrice,
  pileDiaCm,
  pileDepth,
  pileVol,
  lineLaborRate,
  lineCost,
  lineQty,
  lineUnit,
  parseNum,
  partsText,
  priceNum,
  sectionGroups,
  sectionHeadline,
  interlockArea,
  interlockKerb,
  interlockPavers,
  interlockPerM2,
  interlockQty,
  interlockSand,
  interlockSandCm,
  interlockTileLabel,
  interlockThickLabel,
  interlockWaste,
  isInterlock,
  lineLaborCost,
  lineMaterialCost,
  sectionNotes,
  sectionSummary,
  settingsOf,
  sizeLabel,
} from './calc';
import { designSurfaceOf } from './survey';

let seq = 0;
function newId(prefix: string) {
  seq += 1;
  return prefix + "-" + Date.now().toString(36) + "-" + seq;
}

export function normalize(raw: any): any {
  const source = raw && typeof raw === "object" ? raw : {};
  const out = { active: SECTION_IDS.indexOf(source.active) !== -1 ? source.active : "rebar" };
  SECTION_IDS.forEach((id) => {
    const saved = source[id] && typeof source[id] === "object" ? source[id] : {};
    let brackets = Array.isArray(saved.brackets) && saved.brackets.length ? saved.brackets : null;
    if (id === "grid") brackets = [];
    // a bracket keeps the id it was saved with. One that has no id yet (a fresh
    // section, or a bracket from an older save) takes an id built from its
    // section and its place, so it is the same id on every reload instead of a
    // new one each time the page opens.
    else if (!brackets) brackets = [{ id: "", lines: [] }];
    const taken = new Set<string>();
    brackets = brackets.map((bracket, index) => {
      const saved2 = bracket && bracket.id ? String(bracket.id) : "";
      let next = saved2 && !taken.has(saved2) ? saved2 : "";
      if (!next) {
        next = id + "-b" + (index + 1);
        let n = 1;
        while (taken.has(next)) {
          n += 1;
          next = id + "-b" + (index + 1) + "-" + n;
        }
      }
      taken.add(next);
      return {
        id: next,
        lines: bracket && Array.isArray(bracket.lines) ? bracket.lines : []
      };
    });
    const activeId = brackets.length
      ? (brackets.some((bracket) => bracket.id === saved.activeId) ? saved.activeId : brackets[brackets.length - 1].id)
      : null;
    out[id] = {
      brackets,
      activeId,
      lap: saved.lap === void 0 || saved.lap === null ? "" : String(saved.lap),
      wastage: saved.wastage === void 0 || saved.wastage === null ? "" : String(saved.wastage),
      price: saved.price === void 0 || saved.price === null ? "" : String(saved.price),
      totalQty: saved.totalQty === void 0 || saved.totalQty === null ? "" : String(saved.totalQty),
      labor: saved.labor === void 0 || saved.labor === null ? "" : String(saved.labor),
      laborCount: saved.laborCount === void 0 || saved.laborCount === null ? "" : String(saved.laborCount),
      factor: saved.factor === void 0 || saved.factor === null ? "" : String(saved.factor),
      mix: saved.mix && typeof saved.mix === "object" ? { ...saved.mix } : {},
      readings: saved.readings === void 0 || saved.readings === null ? "" : String(saved.readings),
      level: saved.level === void 0 || saved.level === null ? "" : String(saved.level),
      area: saved.area === void 0 || saved.area === null ? "" : String(saved.area),
      // the imported survey, its grid size and the design level it is measured
      // against; kept as plain numbers so a saved project reloads exactly
      survey: Array.isArray(saved.survey)
        ? saved.survey
            .filter((point) => point && Number.isFinite(Number(point.e)) && Number.isFinite(Number(point.n)) && Number.isFinite(Number(point.z)))
            .map((point, index) => ({ id: String(point.id == null ? index + 1 : point.id), e: Number(point.e), n: Number(point.n), z: Number(point.z) }))
        : [],
      surveyName: saved.surveyName === void 0 || saved.surveyName === null ? "" : String(saved.surveyName),
      gridSize: saved.gridSize === void 0 || saved.gridSize === null ? "5" : String(saved.gridSize),
      design: saved.design === void 0 || saved.design === null ? "" : String(saved.design),
      // the plot boundary the TIN is clipped to, and where it came from
      boundary: Array.isArray(saved.boundary)
        ? saved.boundary
            .filter((point) => point && Number.isFinite(Number(point.e)) && Number.isFinite(Number(point.n)))
            .map((point) => ({ e: Number(point.e), n: Number(point.n) }))
        : [],
      boundaryName: saved.boundaryName === void 0 || saved.boundaryName === null ? "" : String(saved.boundaryName),
      // ids of the points held out of the surface because they carried no level
      surveyControl: Array.isArray(saved.surveyControl) ? saved.surveyControl.map((id) => String(id)) : [],
      // a LandXML surface carries its own triangles; they are kept so the
      // takeoff measures the same surface Civil 3D measured
      surfaceFaces: Array.isArray(saved.surfaceFaces)
        ? saved.surfaceFaces
            .filter((face) => Array.isArray(face) && face.length === 3 && face.every((value) => Number.isFinite(Number(value))))
            .map((face) => face.map((value) => Number(value)))
        : [],
      surfaceName: saved.surfaceName === void 0 || saved.surfaceName === null ? "" : String(saved.surfaceName),
      // the finished-level survey imported beside the ground survey: a surface,
      // not a number, kept whole so a reloaded project measures the same thing
      designSurface: designSurfaceOf(saved.designSurface),
      // the figures from his own Civil 3D report, kept beside ours for comparison
      refArea: saved.refArea === void 0 || saved.refArea === null ? "" : String(saved.refArea),
      refCut: saved.refCut === void 0 || saved.refCut === null ? "" : String(saved.refCut),
      refFill: saved.refFill === void 0 || saved.refFill === null ? "" : String(saved.refFill),
      // the site split into regions, each with its own boundary and design level
      regions: Array.isArray(saved.regions)
        ? saved.regions.map((region, index) => ({
            id: String((region && region.id) || `r${index + 1}`),
            name: String((region && region.name) || `منطقة ${index + 1}`),
            points: Array.isArray(region && region.points)
              ? region.points
                  .filter((point) => point && Number.isFinite(Number(point.e)) && Number.isFinite(Number(point.n)))
                  .map((point) => ({ e: Number(point.e), n: Number(point.n) }))
              : [],
            design: region && region.design != null ? String(region.design) : "",
            refArea: region && region.refArea != null ? String(region.refArea) : "",
            refCut: region && region.refCut != null ? String(region.refCut) : "",
            refFill: region && region.refFill != null ? String(region.refFill) : "",
            designSurface:
              region && region.designSurface && Array.isArray(region.designSurface.points) && Array.isArray(region.designSurface.faces)
                ? {
                    name: String(region.designSurface.name || "سطح التصميم"),
                    points: region.designSurface.points
                      .filter((point) => point && Number.isFinite(Number(point.e)) && Number.isFinite(Number(point.n)) && Number.isFinite(Number(point.z)))
                      .map((point) => ({ id: String(point.id ?? ""), e: Number(point.e), n: Number(point.n), z: Number(point.z) })),
                    faces: region.designSurface.faces
                      .filter((face) => Array.isArray(face) && face.length === 3)
                      .map((face) => face.map((id) => Number(id))),
                  }
                : null,
          }))
        : [],
      activeRegion: Number.isFinite(Number(saved.activeRegion)) ? Number(saved.activeRegion) : 0
    };
  });
  return out;
}

export function lineTitle(section, line) {
  if (section === "rebar") return `\u0642\u0637\u0631 ${fmt(line.dia, 0)} \u0645\u0645`;
  if (section === "concrete") return isPile(line) ? pileType(line.pile).label : concreteElement(line.type).label;
  if (section === "dig") return "\u062D\u0641\u0631";
  if (section === "fill") return fillType(line.type).label;
  if (section === "finishing") return isInterlock(line) ? `إنترلوك ${interlockThickLabel(line)}` : finishBand(line.band).label;
  if (section === "carp") return carpBand(line.band).label;
  return elecBand(line.band).label;
}
export function lineDetail(section, line) {
  const parts = [];
  if (section === "rebar") {
    parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
  } else if (section === "concrete" && isPile(line)) {
    // the pile reads as itself: count, diameter, depth, and the cylinder volume
    // that comes out of them, so the reader can check the arithmetic
    parts.push({ t: `${Number(line.count) || 0} \xD7 \u2300 ${fmt(pileDiaCm(line), 0)} \u0633\u0645 \xD7 ${fmt(pileDepth(line))} \u0645 \u0639\u0645\u0642`, ltr: true });
    parts.push({ t: "\xB7" });
    parts.push({ t: `${fmt(pileVol(line))} \u0645\xB3 \u0623\u0633\u0637\u0648\u0627\u0646\u0629`, ltr: false });
    const partLines = pileParts(line.pile).filter((part) => pilePartRate(line, part) > 0);
    if (partLines.length) {
      parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u062E\u0627\u0632\u0648\u0642 " + fmt(pileUnitPrice(line)) + " \u062C.\u0645 \u0645\u0646 \u0645\u0643\u0648\u0646\u0627\u062A\u0647" });
    } else if (priceNum(line.price)) parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u062E\u0627\u0632\u0648\u0642 " + fmt(line.price) + " \u062C.\u0645" });
    if (lineLaborRate("concrete", line)) parts.push({ t: "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062E\u0627\u0632\u0648\u0642 " + fmt(line.labor) + " \u062C.\u0645" });
  } else if (section === "concrete" && concreteElement(line.type).id === "hawait_sand") {
    // the retaining wall is length, height and thickness, named in that order
    parts.push({
      t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.hgt)} \xD7 ${fmt(line.wid)} \u0645 (\u0637\u0648\u0644 \xD7 \u0627\u0631\u062A\u0641\u0627\u0639 \xD7 \u0633\u0645\u0643)`,
      ltr: true
    });
    if (priceNum(line.price)) parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u0628\u0646\u062F " + fmt(line.price) + " \u062C.\u0645/\u0645\xB3" });
    if (lineLaborRate("concrete", line)) parts.push({ t: "\u0645\u0635\u0646\u0639\u064A\u0629 " + fmt(line.labor) + " \u062C.\u0645/\u0645\xB3" });
  } else if (section === "concrete") {
    parts.push({
      t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \xD7 ${fmt(line.hgt)} \u0645`,
      ltr: true
    });
    if (priceNum(line.price)) parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u0628\u0646\u062F " + fmt(line.price) + " \u062C.\u0645/\u0645\xB3" });
    if (lineLaborRate("concrete", line)) parts.push({ t: "\u0645\u0635\u0646\u0639\u064A\u0629 " + fmt(line.labor) + " \u062C.\u0645/\u0645\xB3" });
  } else if (section === "dig" || section === "fill") {
    parts.push({
      t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \xD7 ${fmt(line.hgt)} \u0645`,
      ltr: true
    });
    if (priceNum(line.price)) parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u0628\u0646\u062F " + fmt(line.price) + " \u062C.\u0645/\u0645\xB3" });
  } else if (section === "finishing") {
    if (isInterlock(line)) {
      // interlock: the area he measured, the paver size, how many pavers that
      // makes, the kerbs by the metre and the bedding sand from its thickness
      parts.push({ t: `المساحة ${fmt(interlockArea(line))} م²`, ltr: false });
      const tile = interlockTileLabel(line);
      if (tile) parts.push({ t: `· مقاس ${tile}` });
      const per = interlockPerM2(line);
      if (per) parts.push({ t: `· ${fmt(per, 2)} بلاطة/م²` });
      const pavers = interlockPavers(line);
      if (pavers) parts.push({ t: `· ${fmt(pavers, 0)} بلاطة` });
      parts.push({ t: `· هالك ${fmt(interlockWaste(line), 0)}%` });
      parts.push({ t: `· سماكة ${interlockThickLabel(line)}` });
      const kerb = interlockKerb(line);
      if (kerb) parts.push({ t: `· بردورات ${fmt(kerb)} م.ط` });
      const sand = interlockSand(line);
      if (sand) parts.push({ t: `· رمل فرشة ${fmt(sand, 2)} م³ (${fmt(interlockSandCm(line), 0)} سم)` });
    } else if (finishBand(line.band).unit === "m2") {
      parts.push({
        t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \u0645`,
        ltr: true
      });
    } else {
      parts.push({ t: `${Number(line.count) || 0}`, ltr: true });
      parts.push({ t: "\u0639\u062F\u062F" });
      const size = finishSize(line);
      if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
    }
  } else if (section === "carp") {
    const unit = carpBand(line.band).unit;
    if (unit === "count") {
      parts.push({ t: `${Number(line.count) || 0}`, ltr: true });
      parts.push({ t: "\u0639\u062F\u062F" });
      const size = carpSize(line);
      if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
    } else if (unit === "m2") {
      parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \xD7 ${fmt(line.wid)} \u0645`, ltr: true });
    } else {
      parts.push({ t: `${Number(line.count) || 0} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
    }
    if (priceNum(line.price)) parts.push({ t: "\u0633\u0639\u0631 \u0627\u0644\u0648\u062D\u062F\u0629 " + fmt(line.price) + " \u062C.\u0645" });
    if (lineLaborRate("carp", line)) parts.push({ t: "\u0645\u0635\u0646\u0639\u064A\u0629 " + fmt(line.labor) + " \u062C.\u0645" });
  } else if (elecBand(line.band).unit === "m") {
    const runs = Number(line.count) > 0 ? Number(line.count) : 1;
    parts.push({ t: `${runs} \xD7 ${fmt(line.len)} \u0645`, ltr: true });
    const size = sizeLabel(line);
    if (size) parts.push({ t: `\u0645\u0642\u0627\u0633 ${size}` });
  } else {
    parts.push({ t: `${Number(line.count) || 0}`, ltr: true });
    parts.push({ t: "\u0639\u062F\u062F" });
  }
  return parts;
}

export function rowDims(sectionId: string, line: any) {
  if (sectionId === "rebar") {
    return {
      count: Number(line.count) || 0,
      len: Number(line.len) || 0,
      wid: null,
      hgt: null,
      size: Number(line.dia) || null
    };
  }
  if (sectionId === "concrete" && isPile(line)) {
    // a pile has no width or height: the depth sits in the length column and
    // the diameter in the size column, so the sheet still reads as one row
    return {
      count: Number(line.count) || 0,
      len: pileDepth(line) || null,
      wid: null,
      hgt: null,
      size: pileDiaCm(line) ? `\u2300 ${fmt(pileDiaCm(line), 0)} \u0633\u0645` : null
    };
  }
  if (sectionId === "concrete" || sectionId === "dig" || sectionId === "fill") {
    return {
      count: Number(line.count) || 0,
      len: Number(line.len) || 0,
      wid: Number(line.wid) || 0,
      hgt: Number(line.hgt) || 0,
      size: null
    };
  }
  if (sectionId === "finishing") {
    if (isInterlock(line)) {
      // the area is the measure of the item, so it sits in the length column
      // and the paver size in the size column: the sheet keeps its columns and
      // the interlock row still reads as itself
      return {
        count: null,
        len: interlockArea(line) || null,
        wid: null,
        hgt: null,
        size: interlockTileLabel(line) || null
      };
    }
    return {
      count: Number(line.count) || 0,
      len: Number(line.len) || null,
      wid: Number(line.wid) || null,
      hgt: null,
      size: null
    };
  }
  if (sectionId === "carp") {
    const unit = carpBand(line.band).unit;
    if (unit === "count") {
      return {
        count: Number(line.count) || 0,
        len: Number(line.len) || null,
        wid: Number(line.wid) || null,
        hgt: null,
        size: carpSize(line) || null
      };
    }
    if (unit === "m2") {
      return {
        count: Number(line.count) || 0,
        len: Number(line.len) || null,
        wid: Number(line.wid) || null,
        hgt: null,
        size: null
      };
    }
    return { count: Number(line.count) || 0, len: Number(line.len) || null, wid: null, hgt: null, size: null };
  }
  const metre = elecBand(line.band).unit === "m";
  return {
    count: Number(line.count) > 0 ? Number(line.count) : metre ? 1 : 0,
    len: metre ? Number(line.len) || null : null,
    wid: null,
    hgt: null,
    size: metre ? sizeLabel(line) || null : null
  };
}

// «الخازوق مش سعر واحد»: the components that make its price, printed under the
// section so the reader can check every operation on its own.
export function pileBreakdownNotes(section, data) {
  if (section !== "concrete") return [];
  const notes = [];
  (data && data.brackets || []).forEach((bracket) => {
    (bracket && bracket.lines || []).forEach((line) => {
      if (!isPile(line)) return;
      const parts = pileParts(line.pile).filter((part) => (part.mix ? pileMixCost(line) > 0 : pilePartRate(line, part) > 0));
      if (!parts.length) return;
      const label = `${pileType(line.pile).label} ${Number(line.count) || 0} \u00D7 \u2300 ${fmt(pileDiaCm(line), 0)} \u0633\u0645 \u00D7 ${fmt(pileDepth(line))} \u0645`;
      const body = parts.map((part) => pilePartText(line, part)).join(" \xB7 ");
      notes.push(`${label}: ${body} \xB7 \u0633\u0639\u0631 \u0627\u0644\u062E\u0627\u0632\u0648\u0642 ${fmt(pileUnitPrice(line))} \u062C.\u0645`);
    });
  });
  return notes;
}

export function reportModelFrom(norm, projectName, dateLabel, stamp?: { author?: string; signedIn?: string }) {
  const grand = grandTotal(norm);
  const concretePart = sectionSummary("concrete", norm.concrete);
  const concreteMix = concretePart.settings.mix;
  let plan: any = null;
  let planMeta: any = null;
  const sections = SECTIONS.map((item) => {
    const data2 = norm[item.id];
    const part = sectionSummary(item.id, data2);
    const rows = [];
    (data2.brackets || []).forEach((bracket, bracketIndex) => {
      (bracket.lines || []).forEach((line) => {
        const qty = lineQty(item.id, line, part.settings);
        const cost = lineCost(item.id, line, part.settings);
        const material = lineMaterialCost(item.id, line, part.settings);
        const labor = lineLaborCost(item.id, line, part.settings);
        rows.push({
          bracket: bracketIndex + 1,
          item: lineTitle(item.id, line),
          desc: lineDetail(item.id, line).map((entry) => entry.t).join(" "),
          qty,
          unit: lineUnit(item.id, line),
          price: material !== null && qty > 0 ? material / qty : null,
          material,
          labor,
          cost,
          // the sheet has no description column, so the interlock facts ride
          // along in the item label instead of being lost in the export
          note: isInterlock(line)
            ? [
                interlockKerb(line) ? `بردورات ${fmt(interlockKerb(line))} م.ط` : "",
                interlockSand(line) ? `رمل فرشة ${fmt(interlockSand(line), 2)} م³` : "",
                interlockPavers(line) ? `${fmt(interlockPavers(line), 0)} بلاطة` : ""
              ].filter(Boolean).join(" · ")
            : "",
          ...rowDims(item.id, line)
        });
      });
    });
    if (item.id === "grid") {
      const g: any = (part as any).grid || {};
      if (g.survey && g.grid) {
        plan = g.grid;
        const levels = (g.regionDesigns || [])
          .filter((region) => region && region.design !== "" && region.design !== null && region.design !== void 0 && Number.isFinite(Number(region.design)))
          .map((region) => Number(region.design));
        // the header carries the level the numbers were measured against, named
        // per region when the site has more than one, and says so plainly when
        // there is no level at all
        // a design surface is named, with its own level range and how much of
        // the site it reaches: a reader must never see a single level printed
        // for a site that was measured against a sloped surface
        const uncovered = Number(g.designUncovered) || 0;
        const designText = g.designSurfaceName
          ? `منسوب التشطيب: سطح «${g.designSurfaceName}» · ${fmt(g.designSurfacePoints, 0)} نقطة · من ${fmt(g.designMin, 3)} لـ ${fmt(g.designMax, 3)} م` +
            (uncovered > 0
              ? ` · ${fmt(uncovered, 0)} م² برّه سطح التشطيب ومش داخلة في الحساب`
              : ` · السطح بيغطي الموقع كله`)
          : g.designMissing || !Number.isFinite(Number(g.design))
            ? (levels.length > 1
                ? `\u0645\u0646\u0627\u0633\u064A\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 ${levels.map((value) => `${fmt(value, 3)} \u0645`).join(" \xB7 ")}`
                : `\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u063A\u064A\u0631 \u0645\u062D\u062F\u062F`)
            : `\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 ${fmt(Number(g.design), 3)} \u0645`;
        planMeta = { size: g.size, design: g.design, designText, designMissing: Boolean(g.designMissing), cells: g.cells, outside: g.cellsOutside, cut: g.cut, fill: g.fill, net: g.net, area: g.area, bounded: g.bounded, boundaryPoints: (g.boundary || []).length, boundaryArea: g.boundaryArea, gridCut: g.gridCut, gridFill: g.gridFill,
          designSurface: g.designSurfaceName || "", designSurfacePoints: g.designSurfacePoints || 0, designSurfaceFaces: g.designSurfaceFaces || 0,
          designMin: g.designMin, designMax: g.designMax, designUncovered: uncovered, cellsUncovered: g.grid ? g.grid.cellsUncovered : 0,
          check: (g.regions || []).filter((region) => region.checkDiff > 0)
            .map((region) => `${region.name}: ${fmt(region.cut, 2)} \u0628\u062F\u0644 ${fmt(region.checkCut, 2)} (${region.checkDiff.toFixed(2)}%)`)
            .join(" \xB7 ") };
      }
      if (g.survey) {
        // one pair of rows per region, each at its own design level, so the
        // report adds up the way his Civil 3D report does
        const percentOf = (ours, theirs) => {
          const a = Number(ours);
          const b = Number(theirs);
          if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
          const percent = ((a - b) / b) * 100;
          return `${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%`;
        };
        if (g.regions && g.regions.length) {
          g.regions.forEach((region) => {
            const parts = [
              percentOf(region.area, region.refArea) ? `\u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(region.area, 0)} \u0628\u062F\u0644 ${fmt(Number(region.refArea), 2)} (${percentOf(region.area, region.refArea)})` : "",
              percentOf(region.cut, region.refCut) ? `\u0627\u0644\u062D\u0641\u0631 ${fmt(region.cut, 2)} \u0628\u062F\u0644 ${fmt(Number(region.refCut), 2)} (${percentOf(region.cut, region.refCut)})` : "",
              percentOf(region.fill, region.refFill) ? `\u0627\u0644\u0631\u062F\u0645 ${fmt(region.fill, 2)} \u0628\u062F\u0644 ${fmt(Number(region.refFill), 2)} (${percentOf(region.fill, region.refFill)})` : "",
            ].filter(Boolean);
            const method = region.method === "surface"
              ? `\u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0633\u0637\u062D \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \xAB${region.surfaceName}\xBB`
              : `\u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0645\u0646\u0633\u0648\u0628 \u0627\u0644\u062A\u0635\u0645\u064A\u0645 ${fmt(region.design, 3)} \u0645`;
            const check = region.checkDiff > 0
              ? ` \xB7 \u0645\u0631\u0627\u062C\u0639\u0629 \u0627\u0644\u0631\u0642\u0645: \u0627\u0644\u062D\u0633\u0627\u0628 \u0627\u0644\u062F\u0642\u064A\u0642 ${fmt(region.cut, 2)} \u0645\xB3 \xB7 \u0627\u0644\u0639\u064A\u0646\u0629 \u0639\u0644\u0649 \u0634\u0628\u0643\u0629 \u0661 \u0645 ${fmt(region.checkCut, 2)} \u0645\xB3 \xB7 \u0627\u0644\u0641\u0631\u0642 ${region.checkDiff.toFixed(2)}%${region.checkDiff > 0.5 ? " \u2014 \u0627\u0644\u0631\u0642\u0645 \u0645\u062D\u062A\u0627\u062C \u0645\u0631\u0627\u062C\u0639\u0629" : ""}`
              : "";
            const covered = region.method === "surface" && region.uncovered > 0
              ? ` \xB7 ${fmt(region.uncovered, 0)} \u0645\xB2 \u0645\u0646 \u0627\u0644\u0645\u0646\u0637\u0642\u0629 \u0628\u0631\u0651\u0647 \u0633\u0637\u062D \u0627\u0644\u062A\u0635\u0645\u064A\u0645 \u0648\u0645\u0634 \u062F\u0627\u062E\u0644\u0629 \u0641\u064A \u0627\u0644\u062D\u0633\u0627\u0628`
              : "";
            const base = `${region.name} \xB7 TIN \xB7 ${method} \xB7 \u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(region.area, 0)} \u0645\xB2${covered}${check}${parts.length ? ` \xB7 \u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0627\u0644\u0645\u0631\u062C\u0639: ${parts.join(" \xB7 ")}` : ""}`;
            if (region.cut > 0) {
              rows.push({
                bracket: 1,
                item: `\u062D\u0641\u0631 \u2014 ${region.name}`,
                desc: base,
                qty: region.cut * (1 + (g.factor || 0) / 100),
                unit: "\u0645\xB3",
                price: g.price || null,
                cost: g.price ? region.cut * (1 + (g.factor || 0) / 100) * g.price : null,
                count: g.points.length,
                len: null,
                wid: null,
                hgt: null,
                size: null
              });
            }
            if (region.fill > 0) {
              rows.push({
                bracket: 1,
                item: `\u0631\u062F\u0645 \u2014 ${region.name}`,
                desc: base,
                qty: region.fill,
                unit: "\u0645\xB3",
                price: null,
                cost: null,
                count: null,
                len: null,
                wid: null,
                hgt: null,
                size: null
              });
            }
          });
        } else {
        // the header names the design the numbers were measured against: a
        // finished-level surface, or the one level that was typed
        const designClause = g.designSurfaceName
          ? `منسوب التشطيب: سطح «${g.designSurfaceName}» (${fmt(g.designSurfacePoints, 0)} نقطة)`
          : `منسوب التصميم ${fmt(g.design, 3)} م`;
        const where = g.bounded
          ? `TIN \u0645\u0646 ${fmt(g.points.length, 0)} \u0646\u0642\u0637\u0629 \xB7 \u0645\u0642\u0635\u0648\u0635 \u0639\u0644\u0649 \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0648\u0642\u0639 (${fmt((g.boundary || []).length, 0)} \u0646\u0642\u0637\u0629\u060C ${fmt(g.boundaryArea, 0)} \u0645\xB2) \xB7 ${designClause} \xB7 \u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(g.area, 0)} \u0645\xB2`
          : `TIN \u0645\u0646 ${fmt(g.points.length, 0)} \u0646\u0642\u0637\u0629 \u0639\u0644\u0649 \u0627\u0645\u062A\u062F\u0627\u062F \u0627\u0644\u0631\u0641\u0639 \u0648\u0645\u0634 \u0639\u0644\u0649 \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0648\u0642\u0639 \xB7 ${designClause} \xB7 \u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(g.area, 0)} \u0645\xB2`;
        // the reference figures he types from Civil 3D, beside ours
        const diff = (ours, theirs) => {
          const a = Number(ours);
          const b = Number(theirs);
          if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
          const percent = ((a - b) / b) * 100;
          return `${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%`;
        };
        const compare = [
          diff(g.area, g.refArea) ? `\u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(g.area, 0)} \u0628\u062F\u0644 ${fmt(Number(g.refArea), 2)} (${diff(g.area, g.refArea)})` : "",
          diff(g.cut, g.refCut) ? `\u0627\u0644\u062D\u0641\u0631 ${fmt(g.cut, 2)} \u0628\u062F\u0644 ${fmt(Number(g.refCut), 2)} (${diff(g.cut, g.refCut)})` : "",
          diff(g.fill, g.refFill) ? `\u0627\u0644\u0631\u062F\u0645 ${fmt(g.fill, 2)} \u0628\u062F\u0644 ${fmt(Number(g.refFill), 2)} (${diff(g.fill, g.refFill)})` : "",
        ].filter(Boolean);
        const compared = compare.length ? ` \xB7 \u0645\u0642\u0627\u0631\u0646\u0629 \u0628\u0627\u0644\u0645\u0631\u062C\u0639: ${compare.join(" \xB7 ")}` : "";
        if (g.cut > 0) {
          rows.push({
            bracket: 1,
            item: g.bounded
              ? "\u062D\u0641\u0631 \u0628\u0637\u0631\u064A\u0642\u0629 TIN \u0645\u0642\u0635\u0648\u0635 \u0639\u0644\u0649 \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0648\u0642\u0639"
              : "\u062D\u0641\u0631 \u0628\u0637\u0631\u064A\u0642\u0629 TIN \u0639\u0644\u0649 \u0627\u0645\u062A\u062F\u0627\u062F \u0646\u0642\u0627\u0637 \u0627\u0644\u0631\u0641\u0639",
            desc: `${where}${compared}`,
            qty: g.buy,
            unit: "\u0645\xB3",
            price: g.price || null,
            cost: g.price ? g.buy * g.price : null,
            count: g.points.length,
            len: null,
            wid: null,
            hgt: null,
            size: null
          });
        }
        if (g.fill > 0) {
          rows.push({
            bracket: 1,
            item: g.bounded
              ? "\u0631\u062F\u0645 \u0628\u0637\u0631\u064A\u0642\u0629 TIN \u0645\u0642\u0635\u0648\u0635 \u0639\u0644\u0649 \u062D\u062F\u0648\u062F \u0627\u0644\u0645\u0648\u0642\u0639"
              : "\u0631\u062F\u0645 \u0628\u0637\u0631\u064A\u0642\u0629 TIN \u0639\u0644\u0649 \u0627\u0645\u062A\u062F\u0627\u062F \u0646\u0642\u0627\u0637 \u0627\u0644\u0631\u0641\u0639",
            desc: `${where}${compared} \xB7 \u0635\u0627\u0641\u064A ${fmt(g.net, 2)} \u0645\xB3`,
            qty: g.fill,
            unit: "\u0645\xB3",
            price: null,
            cost: null,
            count: null,
            len: null,
            wid: null,
            hgt: null,
            size: null
          });
        }
        }
      } else if (g.count) {
        rows.push({
          bracket: 1,
          item: "\u062D\u0641\u0631 \u0628\u0627\u0644\u0645\u064A\u0632\u0627\u0646\u064A\u0629 \u0627\u0644\u0634\u0628\u0643\u064A\u0629",
          desc: `${fmt(g.count, 0)} \u0642\u0631\u0627\u0621\u0629 \xB7 \u0627\u0644\u0645\u062A\u0648\u0633\u0637 ${fmt(g.avg, 3)} \u0645 \xB7 \u0627\u0644\u0645\u0646\u0633\u0648\u0628 ${g.level === null ? "-" : fmt(g.level, 3)} \u0645 \xB7 \u0627\u0644\u0639\u0645\u0642 ${fmt(Math.max(g.depth, 0), 3)} \u0645 \xB7 \u0627\u0644\u0645\u0633\u0627\u062D\u0629 ${fmt(g.area, 2)} \u0645\xB2`,
          qty: g.buy,
          unit: "\u0645\xB3",
          price: g.price || null,
          cost: g.price ? g.buy * g.price : null,
          count: g.count,
          len: null,
          wid: null,
          hgt: null,
          size: null
        });
        if (g.labor > 0) {
          rows.push({
            bracket: 1,
            item: "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062D\u0641\u0631",
            desc: "",
            qty: g.buy,
            unit: "\u0645\xB3",
            price: g.labor,
            cost: g.laborCost,
            count: null,
            len: null,
            wid: null,
            hgt: null,
            size: null
          });
        }
      }
    }
    if (item.id === "concrete") {
      const typedQty = parseNum(data2 && data2.totalQty || 0) || 0;
      if (typedQty > 0) {
        rows.forEach((row) => {
          row.price = null;
          row.cost = null;
        });
      }
      if (typedQty > 0) {
        rows.push({
          item: "\u0643\u0645\u064A\u0629 \u0643\u0644\u064A\u0629 \u0644\u0644\u062E\u0631\u0633\u0627\u0646\u0629",
          desc: "",
          qty: typedQty,
          unit: "\u0645\xB3",
          price: part.settings.price || null,
          cost: part.settings.price ? typedQty * part.settings.price : null,
          count: null,
          len: null,
          wid: null,
          hgt: null,
          size: null
        });
      }
      if (part.labor > 0) {
        rows.push({
          item: "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062E\u0631\u0633\u0627\u0646\u0629",
          desc: "",
          qty: part.laborQty || part.totalQty,
          unit: "\u0645\xB3",
          price: part.labor,
          cost: part.laborCost,
          count: null,
          len: null,
          wid: null,
          hgt: null,
          size: null
        });
      }
    } else if (part.labor > 0 || part.laborCount > 0) {
      const labName = item.id === "rebar" ? "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062D\u062F\u064A\u062F" : item.id === "finishing" ? "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062A\u0634\u0637\u064A\u0628\u0627\u062A" : item.id === "dig" ? "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u062D\u0641\u0631" : item.id === "fill" ? "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0625\u062D\u0644\u0627\u0644" : "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0643\u0647\u0631\u0628\u0627\u0621 \u0648\u0627\u0644\u0633\u0628\u0627\u0643\u0629";
      const labUnit = item.id === "rebar" ? "\u0637\u0646" : item.id === "finishing" ? "\u0645\xB2" : item.id === "dig" || item.id === "fill" ? "\u0645\xB3" : "\u0645.\u0637";
      if (part.labor > 0) {
        rows.push({
          item: labName,
          desc: "",
          qty: part.laborQty,
          unit: labUnit,
          price: part.labor,
          cost: part.labor * part.laborQty,
          count: null,
          len: null,
          wid: null,
          hgt: null,
          size: null
        });
      }
      if (part.laborCount > 0 && part.count > 0) {
        rows.push({
          item: item.id === "finishing" ? "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0639\u062F\u062F" : "\u0645\u0635\u0646\u0639\u064A\u0629 \u0627\u0644\u0646\u0642\u0627\u0637",
          desc: "",
          qty: part.count,
          unit: "\u0639\u062F\u062F",
          price: part.laborCount,
          cost: part.laborCount * part.count,
          count: null,
          len: null,
          wid: null,
          hgt: null,
          size: null
        });
      }
    }
    const groups = sectionGroups(item.id, data2).map((group) => ({
      label: group.label,
      qty: group.qty,
      unit: group.unit,
      digits: group.digits,
      cost: group.cost + (item.id === "concrete" ? (part.labor || 0) * group.qty : 0)
    }));
    return {
      id: item.id,
      title: item.title,
      summary: partsText(sectionHeadline(item.id, part)),
      subtotal: part.cost > 0 ? part.cost : null,
      notes: sectionNotes(item.id, part).concat(pileBreakdownNotes(item.id, data2)),
      rows,
      groups
    };
  });
  return {
    owner: BRAND.owner,
    phone: BRAND.ownerPhone,
    company: BRAND.company,
    project: projectName || "",
    title: "\u062D\u0635\u0631 \u0634\u0627\u0645\u0644",
    caption: BRAND.caption || "",
    date: dateLabel,
    // who made the report and when the session that made it signed in, both
    // recorded by the database when the report is saved
    author: String(stamp && stamp.author || ""),
    signedIn: String(stamp && stamp.signedIn || ""),
    logo: BRAND.logo,
    mix: {
      filled: concreteMix.filled,
      total: concreteMix.total,
      manual: concretePart.settings.manualPrice,
      qty: concretePart.totalQty || concretePart.buy,
      cost: concretePart.cost,
      lines: concreteMix.lines.map((line) => ({
        label: line.label,
        qty: line.qty,
        unit: line.unit,
        price: line.price,
        priceUnit: line.priceUnit,
        cost: line.cost
      }))
    },
    sections,
    plan,
    planMeta,
    grand: grand.cost,
    unpriced: grand.unpriced
  };
}
