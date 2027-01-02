// The surveyed grid as a drawing, for the report.
//
// Same rules as the screen: orange is cut, blue is fill, grey is a cell outside
// the surveyed surface, and the number in the cell is that cell's volume in cubic
// metres. The report shows it as a picture, so it is built as plain SVG that the
// page renderer can draw.

import type { GridResult } from './survey';

export function fmtPlan(value: number, digits = 1): string {
  const text = Math.abs(value).toFixed(digits);
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface PlanOptions {
  cellPx?: number;
  showNumbers?: boolean;
  background?: string;
  ink?: string;
  muted?: string;
  maxWidth?: number;
}

export function gridPlanSvg(grid: GridResult, options: PlanOptions = {}): string {
  const maxWidth = options.maxWidth || 660;
  const cellPx = options.cellPx || Math.max(16, Math.min(34, Math.floor(maxWidth / Math.max(grid.cols, grid.rows))));
  const width = grid.cols * cellPx;
  const height = grid.rows * cellPx;
  // per-cell figures belong on the page, not only in the Excel: numbers are
  // drawn down to a small cell, and only a very large grid is left as colours
  const showNumbers = options.showNumbers !== false && cellPx >= 12;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  parts.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="${options.background || '#fffdf9'}"/>`);
  grid.cells.forEach((cell) => {
    const x = cell.i * cellPx;
    const y = (grid.rows - 1 - cell.j) * cellPx;
    let fill = '#f7f2ea';
    if (!cell.inside) fill = '#efe9e1';
    // inside the site but outside the finished-level surface: hatched grey, not
    // a zero, because a cell nobody measured is not a cell with no work in it
    else if (cell.covered === false) fill = '#e3d8c9';
    else if (cell.cut > 0) fill = `rgba(196, 90, 44, ${0.12 + 0.5 * (grid.maxCut ? cell.cut / grid.maxCut : 0)})`;
    else if (cell.fill > 0) fill = `rgba(52, 96, 150, ${0.12 + 0.5 * (grid.maxFill ? cell.fill / grid.maxFill : 0)})`;
    parts.push(`<rect x="${x}" y="${y}" width="${cellPx}" height="${cellPx}" fill="${fill}" stroke="#d9cfc2" stroke-width="0.6"/>`);
    if (showNumbers) {
      const label = !cell.inside || cell.covered === false
        ? '—'
        : Math.abs(cell.cut) < 0.05 && Math.abs(cell.fill) < 0.05
          ? '0'
          : `${cell.cut > 0 ? '+' : ''}${fmtPlan(cell.cut > 0 ? cell.cut : cell.fill, 1)}`;
      parts.push(
        `<text x="${x + cellPx / 2}" y="${y + cellPx / 2 + cellPx * 0.11}" text-anchor="middle" direction="ltr" unicode-bidi="bidi-override" font-family="Arial, sans-serif" font-size="${(cellPx * 0.32).toFixed(1)}" fill="${cell.inside ? options.ink || '#4a3a2c' : options.muted || '#b9a89a'}">${label}</text>`,
      );
    }
  });
  if (grid.boundary && grid.boundary.length >= 3) {
    const points = grid.boundary
      .map((point) => {
        const x = ((point.e - grid.originE) / grid.size) * cellPx;
        const y = height - ((point.n - grid.originN) / grid.size) * cellPx;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
    parts.push(`<polygon points="${points}" fill="none" stroke="#7a2f2f" stroke-width="${Math.max(1.4, cellPx * 0.09).toFixed(1)}" stroke-linejoin="round"/>`);
  }
  parts.push('</svg>');
  return parts.join('');
}
