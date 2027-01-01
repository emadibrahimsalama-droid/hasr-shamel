// The arithmetic of a مستخلص, in one place.
//
// The database computes the same figures when the certificate is saved
// (project_certificate_add, migration 0033) and the row keeps them. This module
// is what the screen shows while he types, so the preview he reads before saving
// is the number he will get: the same operations, in the same order, rounded to
// the piastre the same way.

export interface CertificateInput {
  contract: number;
  progress: number;
  previous: number;
  retentionPct: number;
  advance: number;
  penalty: number;
  other: number;
}

export interface CertificateFigures {
  contract: number;
  progress: number;
  executed: number;
  previous: number;
  current: number;
  retentionPct: number;
  retention: number;
  advance: number;
  penalty: number;
  other: number;
  deductions: number;
  net: number;
}

/** piastres, half away from zero — the same rounding the database does */
export function round2(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return (Math.sign(n) * Math.round(Math.abs(n) * 100)) / 100;
}

function amount(value: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? round2(n) : 0;
}

export function certificateFigures(input: CertificateInput): CertificateFigures {
  const contract = amount(input.contract);
  const progress = Math.min(100, Math.max(0, Number(input.progress) || 0));
  const executed = round2((contract * progress) / 100);
  const previous = amount(input.previous);
  const current = round2(executed - previous);
  const retentionPct = Math.min(100, Math.max(0, Number(input.retentionPct) || 0));
  const retention = round2((Math.max(0, current) * retentionPct) / 100);
  const advance = amount(input.advance);
  const penalty = amount(input.penalty);
  const other = amount(input.other);
  const deductions = round2(retention + advance + penalty + other);
  return {
    contract,
    progress,
    executed,
    previous,
    current,
    retentionPct,
    retention,
    advance,
    penalty,
    other,
    deductions,
    net: round2(current - deductions),
  };
}

/** the first thing that would stop this certificate from being saved, in Arabic */
export function certificateProblem(figures: CertificateFigures): string {
  if (!(figures.contract > 0)) return 'قيمة الأعمال صفر: اكتب المقايسة على المشروع الأول، أو اكتب قيمة العقد هنا.';
  if (!(figures.progress > 0)) return 'اكتب نسبة الإنجاز.';
  if (figures.current < 0) {
    return `نسبة الإنجاز دي أقل من اللي اعتمدته قبل كده: المنفذ ${figures.executed.toFixed(2)} واللي سبق ${figures.previous.toFixed(2)}.`;
  }
  if (figures.deductions > figures.current) {
    return `الخصومات (${figures.deductions.toFixed(2)}) أكبر من قيمة الأعمال الجارية (${figures.current.toFixed(2)}).`;
  }
  return '';
}

/** the percentage the certificates add up to, for the "المتبقي غير المنفذ" line */
export function certifiedPercent(executedTotal: number, contract: number): number | null {
  const c = Number(contract) || 0;
  if (!(c > 0)) return null;
  return ((Number(executedTotal) || 0) / c) * 100;
}
