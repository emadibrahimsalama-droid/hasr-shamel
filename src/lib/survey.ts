import cdt2d from 'cdt2d';
// SDR survey import and the grid budget it feeds.
//
// A survey file from a total station (SDR33) lists the measured points: an id,
// an easting, a northing and a level. The app turns those points into the grid
// budget (ميزانية شبكية): a square grid over the surveyed area, a ground level
// for each cell interpolated from the points, and the cut or fill of that cell
// against the design level.
//
// Two rules keep the numbers honest:
//   - a cell counts only when its centre falls inside the surveyed boundary, so
//     the area outside the survey is never quietly billed as cut or fill;
//   - cells outside are kept in the result and marked, so the app can say how
//     much of the grid it could not cover.

export interface SurveyPoint {
  id: string;
  e: number;
  n: number;
  z: number;
}

export interface SdrParse {
  points: SurveyPoint[];
  // points recorded at exactly 0.000 while the rest of the site sits metres
  // above it: control points with no level taken, kept out of the surface
  control: SurveyPoint[];
  skipped: number;
  format: string;
  job: string;
}

// SDR33 fixed-width records. 08TP carries the points:
//   08TP + id(16) + easting(16) + northing(16) + level(16) + code
// Other record types (00NM header, 10NM job, 06NM scale, 01NM instrument,
// 03NM heights) are read for the header only and otherwise ignored.
export function parseSdr(text: string): SdrParse {
  // survey files arrive from a phone, a card or a mail attachment: CRLF, a BOM,
  // a stray blank line or a file saved with a different record layout. Read what
  // looks like a point and say how many lines were left alone.
  const clean = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = clean.split("\n");
  const points: SurveyPoint[] = [];
  let skipped = 0;
  let format = "";
  let job = "";
  const seen = new Set<string>();
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    const code = line.slice(0, 2);
    if (code === "00") {
      const match = /SDR\s*\d+[^\n]*/i.exec(line);
      if (match) format = match[0].trim();
      continue;
    }
    if (code === "10") {
      job = line.slice(4, 20).trim();
      continue;
    }
    if (code !== "08") continue;

    // the documented layout first: fixed width after the record code
    const rest = line.slice(4);
    let id = rest.slice(0, 16).trim();
    let e = Number(rest.slice(16, 32).trim());
    let n = Number(rest.slice(32, 48).trim());
    let z = Number(rest.slice(48, 64).trim());

    // if that does not read as numbers, take the numbers on the line in order:
    // a comma-separated export and a spaced one both land here, and the record
    // type letters (TP) are not part of the point id
    if (!Number.isFinite(e) || !Number.isFinite(n) || !Number.isFinite(z)) {
      const fields = rest.replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
      if (fields.length && /^[A-Za-z]{1,3}$/.test(fields[0])) fields.shift();
      const numbers = fields.map((field) => Number(field)).filter((value) => Number.isFinite(value));
      if (numbers.length >= 3) {
        const tail = numbers.slice(-3);
        e = tail[0];
        n = tail[1];
        z = tail[2];
        // the id is whatever comes before the numbers on that line
        id = fields.length >= 4 ? fields[0] : String(points.length + 1);
      } else {
        skipped += 1;
        continue;
      }
    }

    const key = `${e.toFixed(3)}|${n.toFixed(3)}`;
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    points.push({ id: id || String(points.length + 1), e, n, z });
  }
  // A reading of exactly 0.000 on a site whose other shots are metres above it
  // is a control point with no level taken, not ground at the datum. Averaged in,
  // it drags the surface down to zero across the site and turns cut into fill, so
  // those points are held out of the surface and reported instead of being
  // silently mixed in. A site genuinely flat at zero keeps them: the rule only
  // applies when there are real levels to compare with and the zeros are a
  // minority.
  const zeros = points.filter((point) => point.z === 0);
  const levelled = points.filter((point) => point.z !== 0);
  const control = zeros.length > 0 && levelled.length >= 3 && zeros.length < points.length / 2 ? zeros : [];
  const surface = control.length ? levelled : points;
  return { points: surface, control, skipped, format: format || "SDR33", job };
}

export interface SurveyBounds {
  count: number;
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  minZ: number;
  maxZ: number;
  avgZ: number;
}

export function surveyBounds(points: SurveyPoint[]): SurveyBounds | null {
  if (!points || points.length === 0) return null;
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity, minZ = Infinity, maxZ = -Infinity, sum = 0;
  for (const p of points) {
    if (p.e < minE) minE = p.e;
    if (p.e > maxE) maxE = p.e;
    if (p.n < minN) minN = p.n;
    if (p.n > maxN) maxN = p.n;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    sum += p.z;
  }
  return { count: points.length, minE, maxE, minN, maxN, minZ, maxZ, avgZ: sum / points.length };
}

// Convex hull (monotone chain) of the surveyed points, used as the boundary.
export function convexHull(points: SurveyPoint[]): Array<{ e: number; n: number }> {
  const sorted = points
    .map((p) => ({ e: p.e, n: p.n }))
    .sort((a, b) => (a.e === b.e ? a.n - b.n : a.e - b.e));
  if (sorted.length < 3) return sorted;
  const cross = (o: any, a: any, b: any) => (a.e - o.e) * (b.n - o.n) - (a.n - o.n) * (b.e - o.e);
  const lower: Array<{ e: number; n: number }> = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Array<{ e: number; n: number }> = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function insideHull(hull: Array<{ e: number; n: number }>, e: number, n: number): boolean {
  if (hull.length < 3) return false;
  let sign = 0;
  for (let i = 0; i < hull.length; i += 1) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const value = (b.e - a.e) * (n - a.n) - (b.n - a.n) * (e - a.e);
    if (Math.abs(value) < 1e-9) continue; // on the edge: still inside
    const next = value > 0 ? 1 : -1;
    if (sign === 0) sign = next;
    else if (sign !== next) return false;
  }
  return true;
}

// Ground level at a point: a plane fitted to the nearest shots (least squares),
// which is exact on a flat or evenly sloping site and follows the ground
// between shots instead of flattening towards the nearest reading. When the
// neighbours are a straight line the fit has no unique plane, so the weighted
// average of the nearest shots is used instead.
function interpolate(points: SurveyPoint[], e: number, n: number, nearest = 8): number {
  const near = points
    .map((p) => ({ p, d2: (p.e - e) * (p.e - e) + (p.n - n) * (p.n - n) }))
    .sort((a, b) => a.d2 - b.d2)
    .slice(0, Math.min(nearest, points.length));
  if (near.length === 0) return 0;
  if (near[0].d2 < 1e-12) return near[0].p.z;
  if (near.length < 3) return near[0].p.z;

  // normal equations for z = a + b*de + c*dn, centred on the cell
  let s1 = 0, se = 0, sn = 0, see = 0, snn = 0, sen = 0, sz = 0, sez = 0, snz = 0;
  for (const item of near) {
    const de = item.p.e - e;
    const dn = item.p.n - n;
    const z = item.p.z;
    s1 += 1;
    se += de;
    sn += dn;
    see += de * de;
    snn += dn * dn;
    sen += de * dn;
    sz += z;
    sez += de * z;
    snz += dn * z;
  }
  const m = [
    [s1, se, sn],
    [se, see, sen],
    [sn, sen, snn],
  ];
  const rhs = [sz, sez, snz];
  const solved = solve3(m, rhs);
  if (solved) {
    const [a, b, c] = solved;
    const value = a + b * 0 + c * 0; // the plane at the cell centre
    if (Number.isFinite(value)) return value;
  }
  let weightSum = 0;
  let valueSum = 0;
  for (const item of near) {
    const w = 1 / (item.d2 * item.d2);
    weightSum += w;
    valueSum += w * item.p.z;
  }
  return weightSum > 0 ? valueSum / weightSum : near[0].p.z;
}

// Gaussian elimination with partial pivoting for a 3x3 system.
function solve3(m: number[][], rhs: number[]): [number, number, number] | null {
  const a = [
    [m[0][0], m[0][1], m[0][2], rhs[0]],
    [m[1][0], m[1][1], m[1][2], rhs[1]],
    [m[2][0], m[2][1], m[2][2], rhs[2]],
  ];
  for (let col = 0; col < 3; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < 3; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = a[pivot];
      a[pivot] = a[col];
      a[col] = tmp;
    }
    for (let row = col + 1; row < 3; row += 1) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < 4; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  const x = [0, 0, 0];
  for (let row = 2; row >= 0; row -= 1) {
    let sum = a[row][3];
    for (let k = row + 1; k < 3; k += 1) sum -= a[row][k] * x[k];
    x[row] = sum / a[row][row];
  }
  if (x.some((value) => !Number.isFinite(value))) return null;
  return [x[0], x[1], x[2]];
}

// Delaunay triangulation (Bowyer-Watson). The triangles are the surveyed
// surface: a cell counts only when its centre falls inside one of them, which is
// what keeps an L-shaped or notched site honest, and the level inside a triangle
// is the plane through its three shots.
export interface Tri {
  a: number;
  b: number;
  c: number;
}

function circumcircle(a: SurveyPoint, b: SurveyPoint, c: SurveyPoint) {
  const d = 2 * (a.e * (b.n - c.n) + b.e * (c.n - a.n) + c.e * (a.n - b.n));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = a.e * a.e + a.n * a.n;
  const b2 = b.e * b.e + b.n * b.n;
  const c2 = c.e * c.e + c.n * c.n;
  const ux = (a2 * (b.n - c.n) + b2 * (c.n - a.n) + c2 * (a.n - b.n)) / d;
  const uy = (a2 * (c.e - b.e) + b2 * (a.e - c.e) + c2 * (b.e - a.e)) / d;
  const r2 = (a.e - ux) * (a.e - ux) + (a.n - uy) * (a.n - uy);
  return { x: ux, y: uy, r2 };
}

export function delaunay(points: SurveyPoint[]): Tri[] {
  const n = points.length;
  if (n < 3) return [];
  // super triangle well outside every shot
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const p of points) {
    minE = Math.min(minE, p.e);
    maxE = Math.max(maxE, p.e);
    minN = Math.min(minN, p.n);
    maxN = Math.max(maxN, p.n);
  }
  const span = Math.max(maxE - minE, maxN - minN, 1) * 20;
  const midE = (minE + maxE) / 2;
  const midN = (minN + maxN) / 2;
  const all: SurveyPoint[] = points.concat([
    { id: '__s1', e: midE - span, n: midN - span, z: 0 },
    { id: '__s2', e: midE + span, n: midN - span, z: 0 },
    { id: '__s3', e: midE, n: midN + span, z: 0 },
  ]);
  let triangles: Tri[] = [{ a: n, b: n + 1, c: n + 2 }];
  for (let i = 0; i < n; i += 1) {
    const p = all[i];
    const edges: Array<[number, number]> = [];
    const keep: Tri[] = [];
    for (const tri of triangles) {
      const cc = circumcircle(all[tri.a], all[tri.b], all[tri.c]);
      const inside = cc ? (p.e - cc.x) * (p.e - cc.x) + (p.n - cc.y) * (p.n - cc.y) <= cc.r2 + 1e-9 : false;
      if (inside) {
        edges.push([tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]);
      } else {
        keep.push(tri);
      }
    }
    // drop shared edges (they appear twice)
    const boundary: Array<[number, number]> = [];
    for (let k = 0; k < edges.length; k += 1) {
      const [u, v] = edges[k];
      let shared = false;
      for (let m = 0; m < edges.length; m += 1) {
        if (m === k) continue;
        const [x, y] = edges[m];
        if ((x === u && y === v) || (x === v && y === u)) {
          shared = true;
          break;
        }
      }
      if (!shared) boundary.push([u, v]);
    }
    const fresh: Tri[] = boundary.map(([u, v]) => ({ a: u, b: v, c: i }));
    triangles = keep.concat(fresh);
  }
  return triangles.filter((tri) => tri.a < n && tri.b < n && tri.c < n);
}

// the triangle containing a point, and the weight of each of its corners
function locate(points: SurveyPoint[], triangles: Tri[], e: number, n: number) {
  for (const tri of triangles) {
    const a = points[tri.a];
    const b = points[tri.b];
    const c = points[tri.c];
    const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
    if (Math.abs(det) < 1e-12) continue;
    const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
    const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
    const l3 = 1 - l1 - l2;
    if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) {
      return { z: l1 * a.z + l2 * b.z + l3 * c.z, tri };
    }
  }
  return null;
}

export interface GridCell {
  i: number; // column index (easting)
  j: number; // row index (northing)
  e: number; // centre easting
  n: number; // centre northing
  ground: number | null;
  // the finished level the cell is measured against: the typed level, or the
  // design surface's own level at this cell's centre
  design: number | null;
  cut: number;
  fill: number;
  inside: boolean;
  // false when the cell sits inside the site but no design surface covers it:
  // the cell is then left out of the totals instead of being given a made-up
  // level from the nearest triangle
  covered: boolean;
}

export interface GridResult {
  size: number;
  boundary?: BoundaryPoint[] | BoundaryPoint[][] | null;
  design: number;
  // the design surface this grid was measured against, when it was one
  designSurface?: string;
  designMin: number;
  designMax: number;
  // square metres inside the site that no design surface covers
  designUncovered: number;
  cellsUncovered: number;
  cols: number;
  rows: number;
  originE: number;
  originN: number;
  cells: GridCell[];
  cutTotal: number;
  fillTotal: number;
  netTotal: number;
  area: number;
  cellsInside: number;
  cellsOutside: number;
  minGround: number;
  maxGround: number;
  maxCut: number;
  maxFill: number;
}

export function computeGrid(
  points: SurveyPoint[],
  size: number,
  design: number,
  boundary?: BoundaryPoint[] | BoundaryPoint[][] | null,
  designSurface?: DesignSurfaceInput | null,
): GridResult | null {
  const bounds = surveyBounds(points);
  if (!bounds) return null;
  const step = Number(size) > 0 ? Number(size) : 5;
  // the grid starts on a round coordinate below the survey, so the cells line up
  // with the site and stay put when the survey is re-imported
  const originE = Math.floor(bounds.minE / step) * step;
  const originN = Math.floor(bounds.minN / step) * step;
  const cols = Math.ceil((bounds.maxE - originE) / step);
  const rows = Math.ceil((bounds.maxN - originN) / step);
  const triangles = delaunay(points);
  // a second survey as the finished surface: every cell reads its own design
  // level off that surface, so a street with a fall is measured point by point
  // instead of against one number
  const designPoints = designSurface && Array.isArray(designSurface.points) ? designSurface.points : null;
  const designTris: Tri[] = designSurface && Array.isArray(designSurface.faces)
    ? designSurface.faces
        .filter((face) => Array.isArray(face) && face.length === 3 && face.every((id) => Number.isInteger(id) && id >= 0 && id < designSurface.points.length))
        .map((face) => ({ a: face[0], b: face[1], c: face[2] }))
    : [];
  const surface = designPoints && designTris.length ? { points: designPoints, tris: designTris } : null;
  const flat = Number.isFinite(design) ? design : null;
  // the range printed for the finished levels is the file's own range, not the
  // range the cell centres happened to sample: a reader compares it with the
  // file he imported
  let surfaceMin = flat !== null ? flat : 0;
  let surfaceMax = flat !== null ? flat : 0;
  if (surface) {
    surfaceMin = Infinity;
    surfaceMax = -Infinity;
    for (const point of surface.points) {
      if (point.z < surfaceMin) surfaceMin = point.z;
      if (point.z > surfaceMax) surfaceMax = point.z;
    }
  }
  const polygons: BoundaryPoint[][] = !boundary
    ? []
    : Array.isArray((boundary as any)[0])
      ? (boundary as BoundaryPoint[][]).filter((poly) => poly && poly.length >= 3)
      : [(boundary as BoundaryPoint[])].filter((poly) => poly && poly.length >= 3);
  const cells: GridCell[] = [];
  let cutTotal = 0;
  let fillTotal = 0;
  let cellsInside = 0;
  let cellsOutside = 0;
  let cellsUncovered = 0;
  let designUncovered = 0;
  let minGround = Infinity;
  let maxGround = -Infinity;
  let minDesign = Infinity;
  let maxDesign = -Infinity;
  let maxCut = 0;
  let maxFill = 0;
  const area = step * step;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const e = originE + (i + 0.5) * step;
      const n = originN + (j + 0.5) * step;
      const hit = triangles.length ? locate(points, triangles, e, n) : null;
      // a cell counts only when it is inside the surveyed surface and, when a
      // plot boundary is set, inside the plot as well
      const inSurface = hit !== null || (triangles.length === 0 && insideHull(convexHull(points), e, n));
      const inside = inSurface && (polygons.length ? polygons.some((poly) => pointInPolygon(poly, e, n)) : true);
      const ground = hit ? hit.z : inside ? interpolate(points, e, n) : null;
      const designHere = surface ? surfaceAt(surface.points, surface.tris, e, n) : flat;
      const covered = designHere !== null && Number.isFinite(designHere as number);
      let cut = 0;
      let fill = 0;
      if (inside && ground !== null && covered) {
        const depth = ground - (designHere as number);
        if (depth > 0) cut = depth * area;
        else fill = -depth * area;
        cutTotal += cut;
        fillTotal += fill;
        cellsInside += 1;
        if (ground < minGround) minGround = ground;
        if (ground > maxGround) maxGround = ground;
        if ((designHere as number) < minDesign) minDesign = designHere as number;
        if ((designHere as number) > maxDesign) maxDesign = designHere as number;
        if (cut > maxCut) maxCut = cut;
        if (fill > maxFill) maxFill = fill;
      } else if (inside && ground !== null && !covered) {
        // inside the site but outside the design surface: said out loud and left
        // out of the volume, never filled in from the nearest triangle
        cellsUncovered += 1;
        designUncovered += area;
      } else {
        cellsOutside += 1;
      }
      cells.push({ i, j, e, n, ground, design: covered ? (designHere as number) : null, cut, fill, inside, covered });
    }
  }
  return {
    size: step,
    boundary: polygons.length ? polygons : null,
    design,
    designSurface: surface ? (designSurface!.name || 'سطح التشطيب') : undefined,
    designMin: Number.isFinite(surfaceMin) ? surfaceMin : 0,
    designMax: Number.isFinite(surfaceMax) ? surfaceMax : 0,
    designUncovered,
    cellsUncovered,
    cols,
    rows,
    originE,
    originN,
    cells,
    cutTotal,
    fillTotal,
    netTotal: cutTotal - fillTotal,
    area: cellsInside * area,
    cellsInside,
    cellsOutside,
    minGround: Number.isFinite(minGround) ? minGround : 0,
    maxGround: Number.isFinite(maxGround) ? maxGround : 0,
    maxCut,
    maxFill,
  };
}

// The level of a surface at a point, strictly: null outside the surface's own
// triangles. `surfaceLevel` falls back to the nearest shot, which is right for
// drawing a ground surface and wrong for a design: a cell the finished surface
// does not reach must stay unmeasured instead of borrowing a neighbour's level.
export function surfaceAt(points: SurveyPoint[], triangles: Tri[], e: number, n: number): number | null {
  for (const tri of triangles) {
    const a = points[tri.a];
    const b = points[tri.b];
    const c = points[tri.c];
    if (!a || !b || !c) continue;
    const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
    if (Math.abs(det) < 1e-12) continue;
    const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
    const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
    const l3 = 1 - l1 - l2;
    if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return l1 * a.z + l2 * b.z + l3 * c.z;
  }
  return null;
}

// A design surface as it is stored on the record: a name, its points and its
// triangles. Anything that does not hold together is refused as a whole rather
// than half-read, so a stored surface always measures the same thing.
export function designSurfaceOf(raw: any): DesignSurfaceInput | null {
  if (!raw || !Array.isArray(raw.points) || !Array.isArray(raw.faces)) return null;
  const points: SurveyPoint[] = [];
  for (const point of raw.points) {
    if (!point || !Number.isFinite(Number(point.e)) || !Number.isFinite(Number(point.n)) || !Number.isFinite(Number(point.z))) return null;
    points.push({ id: String(point.id ?? points.length + 1), e: Number(point.e), n: Number(point.n), z: Number(point.z) });
  }
  if (points.length < 3) return null;
  const faces: number[][] = [];
  for (const face of raw.faces) {
    if (!Array.isArray(face) || face.length !== 3) continue;
    const ids = face.map((id) => Number(id));
    if (!ids.every((id) => Number.isInteger(id) && id >= 0 && id < points.length)) continue;
    faces.push(ids);
  }
  if (!faces.length) return null;
  return { name: String(raw.name || 'سطح التشطيب'), points, faces };
}

export interface DesignSurfaceBuild {
  surface: DesignSurfaceInput | null;
  points: number;
  triangles: number;
  duplicates: number;
  minE: number;
  maxE: number;
  minN: number;
  maxN: number;
  minZ: number;
  maxZ: number;
  error: string;
}

// A second survey file as the finished surface: the points are the design
// levels, the triangles come from the same Delaunay the ground surface uses.
// A point measured twice at the same coordinates is kept once (the later shot
// wins), because two levels at one place make a degenerate triangle.
export function designSurfaceFromPoints(name: string, raw: SurveyPoint[]): DesignSurfaceBuild {
  const points: SurveyPoint[] = [];
  const seen = new Map<string, number>();
  let duplicates = 0;
  for (const point of raw || []) {
    if (!point || !Number.isFinite(point.e) || !Number.isFinite(point.n) || !Number.isFinite(point.z)) continue;
    const key = `${Math.round(point.e * 1000)}:${Math.round(point.n * 1000)}`;
    const at = seen.get(key);
    if (at !== undefined) {
      points[at] = { id: String(point.id ?? points.length + 1), e: point.e, n: point.n, z: point.z };
      duplicates += 1;
      continue;
    }
    seen.set(key, points.length);
    points.push({ id: String(point.id ?? points.length + 1), e: point.e, n: point.n, z: point.z });
  }
  const build: DesignSurfaceBuild = {
    surface: null,
    points: points.length,
    triangles: 0,
    duplicates,
    minE: 0,
    maxE: 0,
    minN: 0,
    maxN: 0,
    minZ: 0,
    maxZ: 0,
    error: '',
  };
  if (!points.length) {
    build.error = 'الملف مافيهوش نقاط صالحة.';
    return build;
  }
  build.minE = build.maxE = points[0].e;
  build.minN = build.maxN = points[0].n;
  build.minZ = build.maxZ = points[0].z;
  for (const point of points) {
    if (point.e < build.minE) build.minE = point.e;
    if (point.e > build.maxE) build.maxE = point.e;
    if (point.n < build.minN) build.minN = point.n;
    if (point.n > build.maxN) build.maxN = point.n;
    if (point.z < build.minZ) build.minZ = point.z;
    if (point.z > build.maxZ) build.maxZ = point.z;
  }
  if (points.length < 3) {
    build.error = `الملف فيه ${points.length} نقطة بس بعد إزالة التكرار، والسطح محتاج ٣ نقاط على الأقل.`;
    return build;
  }
  const triangles = delaunay(points);
  if (!triangles.length) {
    build.error = 'النقاط كلها على خط واحد، فمفيش سطح يتكوّن منها. اتأكد إن الملف فيه نقاط في العرض والطول.';
    return build;
  }
  build.triangles = triangles.length;
  build.surface = { name: name || 'سطح التشطيب', points, faces: triangles.map((tri) => [tri.a, tri.b, tri.c]) };
  return build;
}

// ---------------------------------------------------------------------------
// The site boundary and the TIN volume.
//
// Civil 3D prices a site by building a TIN from the shots (a Delaunay
// triangulation), clipping it to the plot boundary, and taking the volume
// between that surface and the design plane. A cell-centre grid answers the
// same question in a different way and lands on a different number, so the
// takeoff follows Civil 3D's method: triangles, clipped, integrated exactly.

export interface BoundaryPoint {
  e: number;
  n: number;
}

// Sutherland-Hodgman: clip a polygon (it may be concave) against a triangle.
// Cutting the boundary by each triangle leaves the exact overlap of the two,
// and the shoelace moments below stay correct even when the overlap falls into
// several pieces, because the bridges between pieces are walked both ways.
function clipToTriangle(poly: BoundaryPoint[], a: SurveyPoint, b: SurveyPoint, c: SurveyPoint): BoundaryPoint[] {
  const ccw = (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e) > 0;
  const clip = ccw ? [a, b, c] : [a, c, b];
  let out = poly;
  for (let i = 0; i < 3 && out.length > 0; i += 1) {
    const p = clip[i];
    const q = clip[(i + 1) % 3];
    const side = (point: BoundaryPoint) => (q.e - p.e) * (point.n - p.n) - (q.n - p.n) * (point.e - p.e);
    const next: BoundaryPoint[] = [];
    for (let k = 0; k < out.length; k += 1) {
      const cur = out[k];
      const nxt = out[(k + 1) % out.length];
      const sc = side(cur);
      const sn = side(nxt);
      if (sc >= -1e-12) next.push(cur);
      if ((sc > 1e-12 && sn < -1e-12) || (sc < -1e-12 && sn > 1e-12)) {
        const t = sc / (sc - sn);
        next.push({ e: cur.e + (nxt.e - cur.e) * t, n: cur.n + (nxt.n - cur.n) * t });
      }
    }
    out = next;
  }
  return out;
}

// area and centroid of a polygon by the shoelace rule
export function polygonMoments(poly: BoundaryPoint[]): { area: number; e: number; n: number } {
  // Measured from the polygon's own first corner, not from the coordinate
  // origin. Site coordinates run to 683000 and a cell piece covers a square
  // metre, so the shoelace terms are ~1e16 while their sum is ~1: at that ratio
  // the centroid lost metres to rounding and every volume taken at it was off.
  if (!poly || poly.length < 3) return { area: 0, e: 0, n: 0 };
  const originE = poly[0].e;
  const originN = poly[0].n;
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const px = p.e - originE;
    const py = p.n - originN;
    const qx = q.e - originE;
    const qy = q.n - originN;
    const cross = px * qy - qx * py;
    a2 += cross;
    cx += (px + qx) * cross;
    cy += (py + qy) * cross;
  }
  const area = Math.abs(a2) / 2;
  if (area < 1e-12) return { area: 0, e: 0, n: 0 };
  return { area, e: originE + cx / (3 * a2), n: originN + cy / (3 * a2) };
}

// ray casting: is a point inside the plot boundary
export function pointInPolygon(poly: BoundaryPoint[], e: number, n: number): boolean {
  if (!poly || poly.length < 3) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (a.n > n !== b.n > n && e < ((b.e - a.e) * (n - a.n)) / (b.n - a.n) + a.e) inside = !inside;
  }
  return inside;
}

export function boundaryArea(boundary: BoundaryPoint[] | null | undefined): number {
  if (!boundary || boundary.length < 3) return 0;
  return polygonMoments(boundary).area;
}

export interface TinResult {
  area: number;
  cut: number;
  fill: number;
  net: number;
  triangles: number;
  bounded: boolean;
  boundaryArea: number;
  minGround: number;
  maxGround: number;
}

// Volume between the TIN and the design plane, exactly, over the triangles
// clipped to the boundary. The surface is flat inside one triangle, so the
// volume over any piece of it is the piece's area times the depth at the
// piece's centroid: no sampling, no cell rounding.
export function tinVolume(
  points: SurveyPoint[],
  design: number,
  boundary?: BoundaryPoint[] | null,
): TinResult | null {
  if (!points || points.length < 3 || !Number.isFinite(design)) return null;
  const triangles = delaunay(points);
  if (!triangles.length) return null;
  return volumeOver(points, triangles, design, boundary);
}

// The same volume, over triangles that came from somewhere else: a LandXML
// surface exported from Civil 3D carries its own triangulation, and using it
// instead of building one means both programs measure the same surface.
export function tinVolumeFromFaces(
  points: SurveyPoint[],
  faces: number[][],
  design: number,
  boundary?: BoundaryPoint[] | null,
): TinResult | null {
  if (!points || points.length < 3 || !faces || !faces.length || !Number.isFinite(design)) return null;
  const triangles: Tri[] = faces
    .filter((face) => face && face.length === 3)
    .map((face) => ({ a: face[0], b: face[1], c: face[2] }))
    .filter((tri) => tri.a >= 0 && tri.b >= 0 && tri.c >= 0 && tri.a < points.length && tri.b < points.length && tri.c < points.length);
  if (!triangles.length) return null;
  return volumeOver(points, triangles, design, boundary);
}

// Cut a polygon that carries a level at each corner along the design plane:
// keep the part at or above the design (keepAbove) or at or below it. The level
// is linear along every edge, so the crossing point is interpolated exactly.
function clipByDepth(poly: Array<{ e: number; n: number; z: number }>, design: number, keepAbove: boolean) {
  const out: Array<{ e: number; n: number; z: number }> = [];
  if (!poly.length) return out;
  const inside = (p: { z: number }) => (keepAbove ? p.z - design >= -1e-12 : p.z - design <= 1e-12);
  for (let i = 0; i < poly.length; i += 1) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % poly.length];
    const sc = cur.z - design;
    const sn = nxt.z - design;
    if (inside(cur)) out.push(cur);
    const crosses = keepAbove
      ? (sc > 1e-12 && sn < -1e-12) || (sc < -1e-12 && sn > 1e-12)
      : (sc > 1e-12 && sn < -1e-12) || (sc < -1e-12 && sn > 1e-12);
    if (crosses) {
      const t = sc / (sc - sn);
      out.push({ e: cur.e + (nxt.e - cur.e) * t, n: cur.n + (nxt.n - cur.n) * t, z: design });
    }
  }
  return out;
}

function volumeOver(
  points: SurveyPoint[],
  triangles: Tri[],
  design: number,
  boundary?: BoundaryPoint[] | null,
): TinResult | null {
  const bound = boundary && boundary.length >= 3 ? boundary : null;
  let area = 0;
  let cut = 0;
  let fill = 0;
  let minGround = Infinity;
  let maxGround = -Infinity;
  for (const tri of triangles) {
    const a = points[tri.a];
    const b = points[tri.b];
    const c = points[tri.c];
    const piece = bound ? clipToTriangle(bound, a, b, c) : [a, b, c].map((p) => ({ e: p.e, n: p.n }));
    if (!piece || piece.length < 3) continue;
    const m = polygonMoments(piece);
    if (!(m.area > 1e-9)) continue;
    const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
    if (Math.abs(det) < 1e-12) continue;
    // a sliver (three nearly collinear shots) has an ill-conditioned plane: its
    // extrapolated level can fall outside the levels of its own corners, which
    // is how a site entirely above the design level produced fill. The level is
    // kept inside the triangle's own range, and a triangle whose height is
    // negligible against its length is skipped altogether.
    const longest = Math.max(
      Math.hypot(b.e - a.e, b.n - a.n),
      Math.hypot(c.e - b.e, c.n - b.n),
      Math.hypot(a.e - c.e, a.n - c.n),
    );
    const height = longest > 0 ? (Math.abs(det) / longest) : 0;
    if (height < 0.001) continue;
    const lowest = Math.min(a.z, b.z, c.z);
    const highest = Math.max(a.z, b.z, c.z);
    // the level of the triangle's plane at any point, kept inside the levels of
    // its own corners (a sliver's extrapolated plane can fall outside them)
    const zAt = (e: number, n: number) => {
      const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
      const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
      const l3 = 1 - l1 - l2;
      let z = l1 * a.z + l2 * b.z + l3 * c.z;
      if (z < lowest) z = lowest;
      if (z > highest) z = highest;
      return z;
    };
    area += m.area;
    // A triangle that the design plane cuts through is part cut and part fill:
    // the depth is linear over the triangle, so each side is split off along
    // the zero line and integrated on its own (area times depth at its centroid).
    // Taking the sign at the centroid would put the whole triangle on one side.
    const verts = piece.map((p) => ({ e: p.e, n: p.n, z: zAt(p.e, p.n) }));
    const cutPiece = clipByDepth(verts, design, true);
    if (cutPiece.length >= 3) {
      const cm = polygonMoments(cutPiece);
      if (cm.area > 1e-12) cut += Math.max(0, zAt(cm.e, cm.n) - design) * cm.area;
    }
    const fillPiece = clipByDepth(verts, design, false);
    if (fillPiece.length >= 3) {
      const fm = polygonMoments(fillPiece);
      if (fm.area > 1e-12) fill += Math.max(0, design - zAt(fm.e, fm.n)) * fm.area;
    }
    for (const v of verts) {
      if (v.z < minGround) minGround = v.z;
      if (v.z > maxGround) maxGround = v.z;
    }
  }
  if (!(area > 0)) return null;
  return {
    area,
    cut,
    fill,
    net: cut - fill,
    triangles: triangles.length,
    bounded: bound !== null,
    boundaryArea: bound ? boundaryArea(bound) : 0,
    minGround: Number.isFinite(minGround) ? minGround : 0,
    maxGround: Number.isFinite(maxGround) ? maxGround : 0,
  };
}

// A boundary pasted as text: one point per line, easting then northing, with a
// space, a tab or a comma between them. Anything that is not a pair is ignored
// so a pasted table with a header still reads.
export function parseBoundaryText(text: string): BoundaryPoint[] {
  const points: BoundaryPoint[] = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const fields = raw.trim().split(/[\s,;]+/).filter(Boolean);
    if (fields.length < 2) continue;
    const e = Number(fields[0]);
    const n = Number(fields[1]);
    if (Number.isFinite(e) && Number.isFinite(n)) points.push({ e, n });
  }
  return points;
}

// The boundary polyline out of a DXF. A drawing usually carries several
// polylines (grid lines, text boxes, the plot itself), so the largest closed
// one is taken: that is the plot. Both LWPOLYLINE and the older POLYLINE/VERTEX
// form are read, and a polyline that was not flagged closed is closed anyway.
export function parseDxfBoundary(text: string): BoundaryPoint[] {
  const raw = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const candidates: BoundaryPoint[][] = [];
  let current: BoundaryPoint[] | null = null;
  let mode: "none" | "lw" | "poly" = "none";
  let pendingX: number | null = null;
  const flush = () => {
    if (current && current.length >= 3) candidates.push(current);
    current = null;
    pendingX = null;
    mode = "none";
  };
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const code = Number(raw[i].trim());
    if (!Number.isFinite(code)) continue;
    const value = raw[i + 1];
    if (code === 0) {
      const name = value.trim().toUpperCase();
      if (name === "LWPOLYLINE") {
        flush();
        mode = "lw";
        current = [];
        continue;
      }
      if (name === "POLYLINE") {
        flush();
        mode = "poly";
        current = [];
        continue;
      }
      if (mode === "poly" && (name === "VERTEX" || name === "SEQEND")) {
        if (name === "SEQEND") flush();
        else pendingX = null;
        continue;
      }
      if (mode !== "none") flush();
      continue;
    }
    if (!current) continue;
    if (code === 10) pendingX = Number(value);
    else if (code === 20 && pendingX !== null) {
      const n = Number(value);
      if (Number.isFinite(pendingX) && Number.isFinite(n)) current.push({ e: pendingX, n });
      pendingX = null;
    }
  }
  flush();
  if (!candidates.length) return [];
  let best = candidates[0];
  let bestArea = boundaryArea(best);
  for (const candidate of candidates.slice(1)) {
    const candidateArea = boundaryArea(candidate);
    if (candidateArea > bestArea) {
      best = candidate;
      bestArea = candidateArea;
    }
  }
  return bestArea > 0 ? best : [];
}

// ---------------------------------------------------------------------------
// LandXML: the surface Civil 3D itself exports.
//
// Export → LandXML writes the surface's own points, its own triangles and its
// own boundary. Reading those instead of rebuilding a surface from shots means
// the takeoff is a readout of his surface, not a second opinion on it: the only
// thing left to agree on is the design plane.

export interface LandXmlSurface {
  name: string;
  points: SurveyPoint[];
  faces: number[][];
  boundary: BoundaryPoint[];
  order: 'NEZ' | 'ENZ';
}

// LandXML lists a point as northing, easting, elevation. Some exports hand over
// easting first, so when a survey is already loaded the order that lands the
// surface on top of the survey is the one taken, and the app says which it used.
export function parseLandXml(text: string, reference?: SurveyPoint[]): LandXmlSurface | null {
  const xml = String(text || '');
  if (!/<LandXML/i.test(xml)) return null;
  if (typeof DOMParser === 'undefined') return null;
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xml, 'application/xml');
  } catch {
    return null;
  }
  if (doc.getElementsByTagName('parsererror').length > 0) return null;
  const surfaces = Array.from(doc.getElementsByTagName('Surface'));
  if (!surfaces.length) return null;
  const usable = surfaces.find((surface) => surface.getElementsByTagName('F').length > 0) || surfaces[0];

  const readPoints = (order: 'NEZ' | 'ENZ'): { points: SurveyPoint[]; index: Map<string, number> } => {
    const points: SurveyPoint[] = [];
    const index = new Map<string, number>();
    const holders = usable.getElementsByTagName('Pnts');
    const holder = holders.length ? holders[0] : usable;
    Array.from(holder.getElementsByTagName('P')).forEach((element, position) => {
      const numbers = String(element.textContent || '').trim().split(/[\s,]+/).map(Number);
      if (numbers.length < 3 || numbers.slice(0, 3).some((value) => !Number.isFinite(value))) return;
      const id = element.getAttribute('id') || String(position + 1);
      const first = numbers[0];
      const second = numbers[1];
      index.set(id, points.length);
      points.push(
        order === 'NEZ'
          ? { id, n: first, e: second, z: numbers[2] }
          : { id, e: first, n: second, z: numbers[2] },
      );
    });
    return { points, index };
  };

  const middle = (list: SurveyPoint[]) => {
    if (!list.length) return { e: 0, n: 0 };
    let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
    for (const point of list) {
      minE = Math.min(minE, point.e);
      maxE = Math.max(maxE, point.e);
      minN = Math.min(minN, point.n);
      maxN = Math.max(maxN, point.n);
    }
    return { e: (minE + maxE) / 2, n: (minN + maxN) / 2 };
  };

  const nez = readPoints('NEZ');
  const enz = readPoints('ENZ');
  let order: 'NEZ' | 'ENZ' = 'NEZ';
  if (reference && reference.length >= 3) {
    const target = middle(reference);
    const dNez = (middle(nez.points).e - target.e) ** 2 + (middle(nez.points).n - target.n) ** 2;
    const dEnz = (middle(enz.points).e - target.e) ** 2 + (middle(enz.points).n - target.n) ** 2;
    order = dEnz < dNez ? 'ENZ' : 'NEZ';
  }
  const chosen = order === 'NEZ' ? nez : enz;
  if (chosen.points.length < 3) return null;

  const faces: number[][] = [];
  Array.from(usable.getElementsByTagName('F')).forEach((element) => {
    const ids = String(element.textContent || '').trim().split(/[\s,]+/).filter(Boolean);
    if (ids.length < 3) return;
    const triangle = ids.slice(0, 3).map((id) => chosen.index.get(id));
    if (triangle.every((value) => typeof value === 'number')) faces.push(triangle as number[]);
  });

  // the outer boundary of the surface, when the export carries one
  let boundary: BoundaryPoint[] = [];
  const boundaryHolders = Array.from(usable.getElementsByTagName('Boundary'));
  const outer = boundaryHolders.find((element) => /outer/i.test(element.getAttribute('bdyType') || '')) || boundaryHolders[0];
  if (outer) {
    Array.from(outer.getElementsByTagName('P')).forEach((element) => {
      const id = element.getAttribute('id');
      if (id && chosen.index.has(id)) {
        const point = chosen.points[chosen.index.get(id) as number];
        boundary.push({ e: point.e, n: point.n });
        return;
      }
      const numbers = String(element.textContent || '').trim().split(/[\s,]+/).map(Number);
      if (numbers.length < 2 || !Number.isFinite(numbers[0]) || !Number.isFinite(numbers[1])) return;
      boundary.push(order === 'NEZ' ? { e: numbers[1], n: numbers[0] } : { e: numbers[0], n: numbers[1] });
    });
  }
  return {
    name: usable.getAttribute('name') || usable.getAttribute('desc') || 'LandXML',
    points: chosen.points,
    faces,
    boundary: boundary.length >= 3 ? boundary : [],
    order,
  };
}

// A site split into regions, each with its own design level: the plot at -3.00
// and the mine at -4.80, measured separately and added up, the way Civil 3D
// reports two volume surfaces.
export interface DesignSurfaceInput {
  name: string;
  points: SurveyPoint[];
  faces: number[][];
}

export interface DesignRegion {
  id: string;
  name: string;
  points: BoundaryPoint[];
  design: number;
  designSurface?: DesignSurfaceInput | null;
}

export interface RegionResult {
  id: string;
  name: string;
  design: number;
  area: number;
  cut: number;
  fill: number;
  net: number;
  bounded: boolean;
  // which comparison the figure came from: a design level or a design surface
  method: 'level' | 'surface';
  surfaceName: string;
  uncovered: number;
  // the same volume measured a second way, and the gap between them
  checkCut: number;
  checkFill: number;
  checkDiff: number;
}

export function regionVolumes(
  points: SurveyPoint[],
  faces: number[][] | null,
  regions: DesignRegion[],
): RegionResult[] {
  if (!points || points.length < 3 || !regions || !regions.length) return [];
  const plain: Tri[] = faces && faces.length
    ? faces
        .filter((face) => face && face.length === 3)
        .map((face) => ({ a: face[0], b: face[1], c: face[2] }))
        .filter((tri) => tri.a >= 0 && tri.b >= 0 && tri.c >= 0 && tri.a < points.length && tri.b < points.length && tri.c < points.length)
    : delaunay(points);
  if (!plain.length) return [];
  return regions.map((region) => {
    // the region's outline is a breakline: it is forced into the triangulation,
    // so the surface does not ramp across the plot line
    const bounded = region.points && region.points.length >= 3;
    const surface = bounded ? constrainedSurface(points, region.points, faces && faces.length ? faces : null) : null;
    const surfacePoints = surface ? surface.points : points;
    const surfaceTris = surface && surface.triangles.length ? surface.triangles : plain;
    // the region outline must not stretch the surface past the shots, so the
    // area counted is the region cut down to the surveyed hull: a corner typed
    // out in the open is not given a made-up level
    const hull = convexHull(points);
    const counted = bounded ? clipPolygonByConvex(region.points, hull) : null;
    const clip = counted && counted.length >= 3 ? counted : bounded ? region.points : null;
    const design = region.designSurface && region.designSurface.faces && region.designSurface.faces.length
      ? region.designSurface
      : null;
    if (design) {
      // the comparison is another surface: overlay the two triangulations
      const designTris: Tri[] = design.faces
        .filter((face) => face && face.length === 3 && face.every((id) => id >= 0 && id < design.points.length))
        .map((face) => ({ a: face[0], b: face[1], c: face[2] }));
      const between = volumeBetweenSurfaces(surfacePoints, surfaceTris, design.points, designTris, null, clip);
      // the same figure again on a 1 m grid of samples: on a sloped surface the
      // two methods must land together, and a gap is the reason to look
      const check = between && clip && clip.length >= 3 ? sampleBetween(surfacePoints, surfaceTris, design.points, designTris, clip, 0.5) : null;
      const surfaceDiff = check && between && between.cut > 0 ? (Math.abs(check.cut - between.cut) / between.cut) * 100 : 0;
      return {
        checkCut: check ? check.cut : 0,
        checkFill: check ? check.fill : 0,
        checkDiff: surfaceDiff,
        id: region.id,
        name: region.name,
        design: NaN,
        area: between ? between.area : 0,
        cut: between ? between.cut : 0,
        fill: between ? between.fill : 0,
        net: between ? between.net : 0,
        bounded: Boolean(clip && clip.length >= 3),
        method: 'surface' as const,
        surfaceName: design.name || 'سطح التصميم',
        uncovered: between ? between.uncovered : 0,
      };
    }
    const volume = Number.isFinite(region.design)
      ? volumeOver(surfacePoints, surfaceTris, region.design, clip)
      : null;
    // the same figure measured again on a 1 m grid of samples: two methods
    // agreeing is the reason to trust the number, and disagreeing is the reason
    // to stop and look
    const check = volume && clip && clip.length >= 3 && Number.isFinite(region.design)
      ? sampleVolume(surfacePoints, surfaceTris, region.design, clip, 1)
      : null;
    const checkDiff = check && volume && volume.cut > 0 ? Math.abs(check.cut - volume.cut) / volume.cut * 100 : 0;
    return {
      checkCut: check ? check.cut : 0,
      checkFill: check ? check.fill : 0,
      checkDiff,
      id: region.id,
      name: region.name,
      design: region.design,
      area: volume ? volume.area : 0,
      cut: volume ? volume.cut : 0,
      fill: volume ? volume.fill : 0,
      net: volume ? volume.net : 0,
      bounded: Boolean(volume && volume.bounded),
      method: 'level' as const,
      surfaceName: '',
      uncovered: 0,
    };
  });
}

// ---------------------------------------------------------------------------
// Constrained triangulation (breaklines).
//
// Plain Delaunay joins the nearest points whatever lies between them, so it
// happily spans an embankment edge or the plot line with a long triangle and
// ramps the surface across a fold that is really a step. A breakline is an edge
// the surface must follow: its corners go in as points, and the edge is forced
// into the triangulation by flipping the edges that cross it. When a crossing
// edge cannot be flipped, the crossing is split and the new point inserted, so
// the edge always gets recovered.

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function hasEdge(triangles: Tri[], a: number, b: number): boolean {
  const key = edgeKey(a, b);
  for (const tri of triangles) {
    const ids = [tri.a, tri.b, tri.c];
    for (let i = 0; i < 3; i += 1) {
      if (edgeKey(ids[i], ids[(i + 1) % 3]) === key) return true;
    }
  }
  return false;
}

// insert a point into a triangulation by removing the triangles whose
// circumcircle holds it and re-filling the hole
function insertPoint(points: SurveyPoint[], triangles: Tri[], point: SurveyPoint): Tri[] {
  const index = points.length;
  points.push(point);
  const inside: Tri[] = [];
  const keep: Tri[] = [];
  for (const tri of triangles) {
    const circle = circumcircle(points[tri.a], points[tri.b], points[tri.c]);
    const hit = circle ? (point.e - circle.x) ** 2 + (point.n - circle.y) ** 2 <= circle.r2 + 1e-9 : false;
    (hit ? inside : keep).push(tri);
  }
  if (!inside.length) {
    // the point sits exactly on an existing edge or vertex, where no circumcircle
    // test fires: split the triangle that holds it instead of dropping it
    for (const tri of triangles) {
      const a = points[tri.a];
      const b = points[tri.b];
      const c = points[tri.c];
      const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
      if (Math.abs(det) < 1e-12) continue;
      const l1 = ((b.n - c.n) * (point.e - c.e) + (c.e - b.e) * (point.n - c.n)) / det;
      const l2 = ((c.n - a.n) * (point.e - c.e) + (a.e - c.e) * (point.n - c.n)) / det;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      const rest = triangles.filter((candidate) => candidate !== tri);
      return rest.concat([
        { a: tri.a, b: tri.b, c: index },
        { a: tri.b, b: tri.c, c: index },
        { a: tri.c, b: tri.a, c: index },
      ]);
    }
    return triangles;
  }
  const edges: Array<[number, number]> = [];
  for (const tri of inside) edges.push([tri.a, tri.b], [tri.b, tri.c], [tri.c, tri.a]);
  const boundary: Array<[number, number]> = [];
  for (let i = 0; i < edges.length; i += 1) {
    const [u, v] = edges[i];
    let shared = false;
    for (let j = 0; j < edges.length; j += 1) {
      if (j === i) continue;
      const [x, y] = edges[j];
      if ((x === u && y === v) || (x === v && y === u)) {
        shared = true;
        break;
      }
    }
    if (!shared) boundary.push([u, v]);
  }
  return keep.concat(boundary.map(([u, v]) => ({ a: u, b: v, c: index })));
}

function segmentsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const d1 = side(ax, ay, bx, by, cx, cy);
  const d2 = side(ax, ay, bx, by, dx, dy);
  const d3 = side(cx, cy, dx, dy, ax, ay);
  const d4 = side(cx, cy, dx, dy, bx, by);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

// force one edge into the triangulation
function recoverEdge(points: SurveyPoint[], triangles: Tri[], a: number, b: number, locked: Set<string>): { triangles: Tri[]; ok: boolean } {
  let current = triangles;
  for (let attempt = 0; attempt < 400; attempt += 1) {
    if (hasEdge(current, a, b)) return { triangles: current, ok: true };
    // the first edge that crosses the segment and may be flipped
    let flipped = false;
    for (const tri of current) {
      const ids = [tri.a, tri.b, tri.c];
      for (let i = 0; i < 3; i += 1) {
        const u = ids[i];
        const v = ids[(i + 1) % 3];
        if (u === a || u === b || v === a || v === b) continue;
        if (locked.has(edgeKey(u, v))) continue;
        if (!segmentsCross(points[a].e, points[a].n, points[b].e, points[b].n, points[u].e, points[u].n, points[v].e, points[v].n)) continue;
        // the other triangle on this edge
        const other = current.find(
          (candidate) =>
            candidate !== tri &&
            [candidate.a, candidate.b, candidate.c].includes(u) &&
            [candidate.a, candidate.b, candidate.c].includes(v),
        );
        if (!other) continue;
        const opposite = [other.a, other.b, other.c].find((id) => id !== u && id !== v);
        if (opposite === undefined) continue;
        const p = points[u];
        const q = points[v];
        const sIndex = ids[(i + 2) % 3];
        const r = points[opposite];
        const s = points[sIndex];
        // only a convex quad may be flipped, or the new triangles fold over
        const sideOf = (p1: SurveyPoint, p2: SurveyPoint, p3: SurveyPoint) => (p2.e - p1.e) * (p3.n - p1.n) - (p2.n - p1.n) * (p3.e - p1.e);
        if (sideOf(p, q, r) * sideOf(p, q, s) >= 0) continue;
        const next: Tri[] = current.filter((candidate) => candidate !== tri && candidate !== other);
        next.push({ a: opposite, b: sIndex, c: u }, { a: sIndex, b: opposite, c: v });
        current = next;
        flipped = true;
        break;
      }
      if (flipped) break;
    }
    if (flipped) continue;
    // nothing flippable: split the crossing edge and try again
    let split = false;
    for (const tri of current) {
      const ids = [tri.a, tri.b, tri.c];
      for (let i = 0; i < 3; i += 1) {
        const u = ids[i];
        const v = ids[(i + 1) % 3];
        if (locked.has(edgeKey(u, v))) continue;
        if (!segmentsCross(points[a].e, points[a].n, points[b].e, points[b].n, points[u].e, points[u].n, points[v].e, points[v].n)) continue;
        const mid: SurveyPoint = {
          id: `__c${points.length}`,
          e: (points[u].e + points[v].e) / 2,
          n: (points[u].n + points[v].n) / 2,
          z: (points[u].z + points[v].z) / 2,
        };
        current = insertPoint(points, current, mid);
        split = true;
        break;
      }
      if (split) break;
    }
    if (!split) return { triangles: current, ok: false };
  }
  return { triangles: current, ok: hasEdge(current, a, b) };
}

export interface ConstrainedSurface {
  points: SurveyPoint[];
  triangles: Tri[];
  failed: number;
}

// The surface with a region's outline forced into it.
//
// A plain Delaunay joins the nearest points whatever lies between them, so it
// spans the plot line with long triangles and ramps the ground across a fold
// that is really a step. cdt2d builds a constrained Delaunay triangulation: the
// outline goes in as its edge list, the survey points as the point list, and the
// triangles it returns cannot cross those edges. Its corners are added as points
// first, with their level read off the surface underneath, so the surface passes
// through them.
export function constrainedSurface(
  points: SurveyPoint[],
  outline: BoundaryPoint[],
  faces?: number[][] | null,
): ConstrainedSurface {
  const work: SurveyPoint[] = points.map((point) => ({ ...point }));
  const corners: number[] = [];
  const base = faces && faces.length
    ? faces
        .filter((face) => face && face.length === 3)
        .map((face) => ({ a: face[0], b: face[1], c: face[2] }))
    : delaunay(work);

  for (const corner of outline || []) {
    const existing = work.findIndex((point) => Math.abs(point.e - corner.e) < 1e-6 && Math.abs(point.n - corner.n) < 1e-6);
    if (existing >= 0) {
      corners.push(existing);
      continue;
    }
    const level = surfaceLevel(work, base, corner.e, corner.n);
    corners.push(work.length);
    work.push({ id: `__b${work.length}`, e: corner.e, n: corner.n, z: level });
  }
  if (corners.length < 3) return { points: work, triangles: base, failed: 0 };

  const coords = work.map((point) => [point.e, point.n]);
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < corners.length; i += 1) edges.push([corners[i], corners[(i + 1) % corners.length]]);
  let triangles: Tri[] = [];
  try {
    const result = cdt2d(coords, edges, { exterior: true }) as number[][];
    triangles = result.map((face) => ({ a: face[0], b: face[1], c: face[2] }));
  } catch (error) {
    // a self-crossing outline cannot be constrained: fall back to the plain
    // surface and say so rather than returning a mesh that cannot be trusted
    return { points: work, triangles: base, failed: edges.length };
  }
  if (!triangles.length) return { points: work, triangles: base, failed: edges.length };
  return { points: work, triangles, failed: 0 };
}

// the level of the triangulated surface at a point, by the triangle that holds it
function surfaceLevel(points: SurveyPoint[], triangles: Tri[], e: number, n: number): number {
  for (const tri of triangles) {
    const a = points[tri.a];
    const b = points[tri.b];
    const c = points[tri.c];
    const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
    if (Math.abs(det) < 1e-12) continue;
    const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
    const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
    const l3 = 1 - l1 - l2;
    if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) return l1 * a.z + l2 * b.z + l3 * c.z;
  }
  let best = points[0];
  let bestDistance = Infinity;
  for (const point of points) {
    const distance = (point.e - e) ** 2 + (point.n - n) ** 2;
    if (distance < bestDistance) {
      best = point;
      bestDistance = distance;
    }
  }
  return best ? best.z : 0;
}

// ---------------------------------------------------------------------------
// Volume between two surfaces.
//
// A flat design plane is one surface of a pair, and treating it as a special
// case hides the general problem. Here both sides are surfaces: the base TIN and
// a design TIN. Over one triangle of the base the base is a plane; inside one
// triangle of the design the design is a plane too. So each base triangle is cut
// by the boundary and then by the design triangles that overlap it, and every
// piece left has two planes over it: its volume is the piece's area times the
// difference of the two planes at the piece's centroid. Nothing is sampled.

function triangleBox(points: SurveyPoint[], tri: Tri) {
  const a = points[tri.a];
  const b = points[tri.b];
  const c = points[tri.c];
  return {
    minE: Math.min(a.e, b.e, c.e),
    maxE: Math.max(a.e, b.e, c.e),
    minN: Math.min(a.n, b.n, c.n),
    maxN: Math.max(a.n, b.n, c.n),
  };
}

function planeAt(points: SurveyPoint[], tri: Tri, e: number, n: number): number | null {
  const a = points[tri.a];
  const b = points[tri.b];
  const c = points[tri.c];
  const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
  if (Math.abs(det) < 1e-12) return null;
  const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
  const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
  return l1 * a.z + l2 * b.z + (1 - l1 - l2) * c.z;
}

function clipToPolygon(poly: BoundaryPoint[], a: SurveyPoint, b: SurveyPoint, c: SurveyPoint): BoundaryPoint[] {
  const ccw = (b.e - a.e) * (c.n - a.n) - (b.n - a.n) * (c.e - a.e) > 0;
  const clip = ccw ? [a, b, c] : [a, c, b];
  let out = poly;
  for (let i = 0; i < 3 && out.length > 0; i += 1) {
    const p = clip[i];
    const q = clip[(i + 1) % 3];
    const side = (point: BoundaryPoint) => (q.e - p.e) * (point.n - p.n) - (q.n - p.n) * (point.e - p.e);
    const next: BoundaryPoint[] = [];
    for (let k = 0; k < out.length; k += 1) {
      const cur = out[k];
      const nxt = out[(k + 1) % out.length];
      const sc = side(cur);
      const sn = side(nxt);
      if (sc >= -1e-12) next.push(cur);
      if ((sc > 1e-12 && sn < -1e-12) || (sc < -1e-12 && sn > 1e-12)) {
        const t = sc / (sc - sn);
        next.push({ e: cur.e + (nxt.e - cur.e) * t, n: cur.n + (nxt.n - cur.n) * t });
      }
    }
    out = next;
  }
  return out;
}

// clip a polygon at the line where the two surfaces meet: keep the part at or
// above the design (keepAbove) or at or below it. The difference is linear over
// the polygon, so the split is exact.
function clipByDepthOf(poly: BoundaryPoint[], depthAt: (point: BoundaryPoint) => number | null, keepAbove: boolean): BoundaryPoint[] {
  if (poly.length < 3) return [];
  const values: number[] = [];
  for (const point of poly) {
    const value = depthAt(point);
    if (value === null || !Number.isFinite(value)) return poly;
    values.push(value);
  }
  // a piece that only touches the crossing line belongs to one side, not to
  // both: counting it twice is how a split quietly inflates a volume
  const positive = values.some((value) => value > 0);
  const negative = values.some((value) => value < 0);
  if (keepAbove) {
    if (!positive) return [];
    if (!negative) return poly;
  } else {
    if (!negative) return [];
    if (!positive) return poly;
  }
  const inside = (value: number) => (keepAbove ? value >= 0 : value <= 0);
  const out: BoundaryPoint[] = [];
  for (let i = 0; i < poly.length; i += 1) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % poly.length];
    const dc = values[i];
    const dn = values[(i + 1) % values.length];
    if (inside(dc)) out.push({ e: cur.e, n: cur.n });
    if ((dc > 0 && dn < 0) || (dc < 0 && dn > 0)) {
      const t = dc / (dc - dn);
      out.push({ e: cur.e + (nxt.e - cur.e) * t, n: cur.n + (nxt.n - cur.n) * t });
    }
  }
  return out;
}

export interface BetweenResult {
  area: number;
  cut: number;
  fill: number;
  net: number;
  uncovered: number;
}

export function volumeBetweenSurfaces(
  basePoints: SurveyPoint[],
  baseTris: Tri[],
  designPoints: SurveyPoint[] | null,
  designTris: Tri[] | null,
  designLevel: number | null,
  boundary?: BoundaryPoint[] | null,
): BetweenResult | null {
  if (!basePoints || !baseTris.length) return null;
  const design = designPoints && designTris && designTris.length ? designTris.map((tri) => ({ tri, box: triangleBox(designPoints, tri) })) : null;
  const bound = boundary && boundary.length >= 3 ? boundary : null;
  let area = 0;
  let cut = 0;
  let fill = 0;
  let uncovered = 0;
  for (const tri of baseTris) {
    const a = basePoints[tri.a];
    const b = basePoints[tri.b];
    const c = basePoints[tri.c];
    const start: BoundaryPoint[] = bound ? bound.map((p) => ({ e: p.e, n: p.n })) : [a, b, c].map((p) => ({ e: p.e, n: p.n }));
    const pieces: BoundaryPoint[][] = [];
    if (!design) {
      pieces.push(bound ? clipToTriangle(start, a, b, c) : start);
    } else {
      const box = triangleBox(basePoints, tri);
      for (const item of design) {
        const d = item.box;
        if (d.maxE < box.minE - 1e-9 || d.minE > box.maxE + 1e-9 || d.maxN < box.minN - 1e-9 || d.minN > box.maxN + 1e-9) continue;
        const clipped = clipToTriangle(start, a, b, c);
        if (clipped.length < 3) continue;
        const piece = clipToPolygon(clipped, designPoints![item.tri.a], designPoints![item.tri.b], designPoints![item.tri.c]);
        if (piece.length >= 3) pieces.push(piece);
      }
    }
    for (const piece of pieces) {
      const m = polygonMoments(piece);
      if (!(m.area > 1e-9)) continue;
      // the design triangle this piece sits in, found once at its centroid: a
      // piece lies inside one base triangle and one design triangle, so both
      // levels are planes over it and their difference is linear
      let designTri: Tri | null = null;
      if (design) {
        for (const item of design) {
          const d = item.box;
          if (m.e < d.minE - 1e-9 || m.e > d.maxE + 1e-9 || m.n < d.minN - 1e-9 || m.n > d.maxN + 1e-9) continue;
          // containment, not just the box: planeAt answers for any point, and a
          // neighbouring triangle's plane would be the wrong level here
          if (surfaceAt(designPoints!, [item.tri], m.e, m.n) !== null) {
            designTri = item.tri;
            break;
          }
        }
        if (!designTri) {
          uncovered += m.area;
          continue;
        }
      } else if (!Number.isFinite(designLevel as number)) {
        uncovered += m.area;
        continue;
      }
      const depthAt = (point: BoundaryPoint): number | null => {
        const baseLevel = planeAt(basePoints, tri, point.e, point.n);
        if (baseLevel === null) return null;
        const here = designTri ? planeAt(designPoints!, designTri, point.e, point.n) : (designLevel as number);
        if (here === null || !Number.isFinite(here)) return null;
        return baseLevel - here;
      };
      // A piece the two surfaces cross is cut at the crossing. Giving the whole
      // piece the sign of its centroid bills the strip between the crossing and
      // the centroid as pure cut or pure fill, and on a sloped street every
      // piece along the crossing line carries that error.
      for (const keepAbove of [true, false]) {
        const part = clipByDepthOf(piece, depthAt, keepAbove);
        if (part.length < 3) continue;
        const pm = polygonMoments(part);
        if (!(pm.area > 1e-9)) continue;
        const depth = depthAt({ e: pm.e, n: pm.n });
        if (depth === null) continue;
        area += pm.area;
        if (keepAbove) cut += Math.abs(depth) * pm.area;
        else fill += Math.abs(depth) * pm.area;
      }
    }
  }
  if (!(area > 0) && !(uncovered > 0)) return null;
  return { area, cut, fill, net: cut - fill, uncovered };
}

// clip a polygon by a convex polygon (the surveyed hull), keeping the part inside
export function clipPolygonByConvex(subject: BoundaryPoint[], convex: BoundaryPoint[]): BoundaryPoint[] {
  if (!convex || convex.length < 3) return subject;
  // work in a consistent winding so "inside" is the same side every time
  let area2 = 0;
  for (let i = 0; i < convex.length; i += 1) {
    const p = convex[i];
    const q = convex[(i + 1) % convex.length];
    area2 += p.e * q.n - q.e * p.n;
  }
  const ring = area2 >= 0 ? convex : convex.slice().reverse();
  let out = subject.map((point) => ({ e: point.e, n: point.n }));
  for (let i = 0; i < ring.length && out.length; i += 1) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const side = (point: BoundaryPoint) => (q.e - p.e) * (point.n - p.n) - (q.n - p.n) * (point.e - p.e);
    const next: BoundaryPoint[] = [];
    for (let k = 0; k < out.length; k += 1) {
      const cur = out[k];
      const nxt = out[(k + 1) % out.length];
      const sc = side(cur);
      const sn = side(nxt);
      if (sc >= -1e-12) next.push(cur);
      if ((sc > 1e-12 && sn < -1e-12) || (sc < -1e-12 && sn > 1e-12)) {
        const t = sc / (sc - sn);
        next.push({ e: cur.e + (nxt.e - cur.e) * t, n: cur.n + (nxt.n - cur.n) * t });
      }
    }
    out = next;
  }
  return out;
}

// The same volume measured a second way, on a fine grid of samples rather than
// by integrating triangles. It is slower and less exact, which is the point: two
// different methods agreeing is a reason to trust the figure, and disagreeing is
// a reason to stop and look.
// The same volume again on a square grid of samples, for two surfaces: two
// methods landing on the same figure is the reason to trust it, and disagreeing
// is the reason to stop and look.
export function sampleBetween(
  basePoints: SurveyPoint[],
  baseTris: Tri[],
  designPoints: SurveyPoint[],
  designTris: Tri[],
  boundary: BoundaryPoint[] | null,
  step = 1,
): { area: number; cut: number; fill: number } {
  if (!basePoints.length || !baseTris.length || !designPoints.length || !designTris.length) return { area: 0, cut: 0, fill: 0 };
  if (!boundary || boundary.length < 3) return { area: 0, cut: 0, fill: 0 };
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const point of boundary) {
    minE = Math.min(minE, point.e);
    maxE = Math.max(maxE, point.e);
    minN = Math.min(minN, point.n);
    maxN = Math.max(maxN, point.n);
  }
  const boxes = (points: SurveyPoint[], triangles: Tri[]) =>
    triangles.map((tri) => {
      const a = points[tri.a];
      const b = points[tri.b];
      const c = points[tri.c];
      return { tri, minE: Math.min(a.e, b.e, c.e), maxE: Math.max(a.e, b.e, c.e), minN: Math.min(a.n, b.n, c.n), maxN: Math.max(a.n, b.n, c.n) };
    });
  const base = boxes(basePoints, baseTris);
  const design = boxes(designPoints, designTris);
  const levelOf = (points: SurveyPoint[], list: ReturnType<typeof boxes>, e: number, n: number): number | null => {
    for (const box of list) {
      if (e < box.minE || e > box.maxE || n < box.minN || n > box.maxN) continue;
      const value = planeAt(points, box.tri, e, n);
      if (value === null) continue;
      const a = points[box.tri.a];
      const b = points[box.tri.b];
      const c = points[box.tri.c];
      const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
      const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
      const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
      const l3 = 1 - l1 - l2;
      if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
      return value;
    }
    return null;
  };
  const size = step > 0 ? step : 1;
  const cell = size * size;
  let area = 0;
  let cut = 0;
  let fill = 0;
  for (let e = minE + size / 2; e < maxE; e += size) {
    for (let n = minN + size / 2; n < maxN; n += size) {
      if (!pointInPolygon(boundary, e, n)) continue;
      const ground = levelOf(basePoints, base, e, n);
      if (ground === null) continue;
      const designHere = levelOf(designPoints, design, e, n);
      if (designHere === null) continue;
      area += cell;
      const depth = ground - designHere;
      if (depth > 0) cut += depth * cell;
      else fill += -depth * cell;
    }
  }
  return { area, cut, fill };
}

export function sampleVolume(
  points: SurveyPoint[],
  triangles: Tri[],
  design: number,
  boundary: BoundaryPoint[] | null,
  step = 1,
): { area: number; cut: number; fill: number } {
  if (!points.length || !triangles.length || !boundary || boundary.length < 3) return { area: 0, cut: 0, fill: 0 };
  let minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
  for (const point of boundary) {
    minE = Math.min(minE, point.e);
    maxE = Math.max(maxE, point.e);
    minN = Math.min(minN, point.n);
    maxN = Math.max(maxN, point.n);
  }
  const boxes = triangles.map((tri) => {
    const a = points[tri.a];
    const b = points[tri.b];
    const c = points[tri.c];
    return {
      tri,
      minE: Math.min(a.e, b.e, c.e),
      maxE: Math.max(a.e, b.e, c.e),
      minN: Math.min(a.n, b.n, c.n),
      maxN: Math.max(a.n, b.n, c.n),
    };
  });
  const size = step > 0 ? step : 1;
  const cell = size * size;
  let area = 0;
  let cut = 0;
  let fill = 0;
  for (let e = minE + size / 2; e < maxE; e += size) {
    for (let n = minN + size / 2; n < maxN; n += size) {
      if (!pointInPolygon(boundary, e, n)) continue;
      let level: number | null = null;
      for (const box of boxes) {
        if (e < box.minE || e > box.maxE || n < box.minN || n > box.maxN) continue;
        const value = planeAt(points, box.tri, e, n);
        if (value === null) continue;
        const a = points[box.tri.a];
        const b = points[box.tri.b];
        const c = points[box.tri.c];
        const det = (b.n - c.n) * (a.e - c.e) + (c.e - b.e) * (a.n - c.n);
        const l1 = ((b.n - c.n) * (e - c.e) + (c.e - b.e) * (n - c.n)) / det;
        const l2 = ((c.n - a.n) * (e - c.e) + (a.e - c.e) * (n - c.n)) / det;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        level = value;
        break;
      }
      if (level === null) continue;
      area += cell;
      const depth = level - design;
      if (depth > 0) cut += depth * cell;
      else fill += -depth * cell;
    }
  }
  return { area, cut, fill };
}
