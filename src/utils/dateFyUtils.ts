export type DashboardPeriodId =
  | 'today'
  | 'yesterday'
  | '7d'
  | 'this-month'
  | 'last-month'
  | '3m'
  | '6m'
  | 'current-fy'
  | 'last-fy'
  | 'custom';

export interface DashboardPeriodOption {
  id: DashboardPeriodId;
  label: string;
  shortLabel: string;
}

export const DASHBOARD_PERIOD_OPTIONS: DashboardPeriodOption[] = [
  { id: 'today', label: 'Today', shortLabel: 'Today' },
  { id: 'yesterday', label: 'Yesterday', shortLabel: 'Yesterday' },
  { id: '7d', label: 'Last 7 Days (1 Week)', shortLabel: 'Last 7 Days' },
  { id: 'this-month', label: 'This Month', shortLabel: 'This Month' },
  { id: 'last-month', label: 'Last Month', shortLabel: 'Last Month' },
  { id: '3m', label: 'Last 3 Months', shortLabel: 'Last 3 Months' },
  { id: '6m', label: 'Last 6 Months', shortLabel: 'Last 6 Months' },
  { id: 'current-fy', label: 'Current Financial Year', shortLabel: 'Current FY' },
  { id: 'last-fy', label: 'Last Financial Year', shortLabel: 'Last FY' },
  { id: 'custom', label: 'Custom Date Range', shortLabel: 'Custom Range' },
];

export const DEFAULT_FINANCIAL_YEARS = [
  'FY 2024-25',
  'FY 2025-26',
  'FY 2026-27',
  'FY 2027-28',
];

// Reference date matching the app's operational business clock (05 Dec 2026)
export function getReferenceBusinessDate(): Date {
  return new Date(2026, 11, 5);
}

export function formatDateDDMMYYYY(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatDateISO(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

export function parseFlexibleDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();

  // YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10);
    const d = parseInt(isoMatch[3], 10);
    return new Date(y, m - 1, d);
  }

  // DD/MM/YYYY or DD/MM/YY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    let y = parseInt(dmyMatch[3], 10);
    if (y < 100) y += 2000;
    return new Date(y, m - 1, d);
  }

  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function normalizeFyLabel(raw?: string): string {
  if (!raw) return 'FY 2026-27';
  const trimmed = raw.trim().replace(/[–—]/g, '-');
  if (trimmed.toUpperCase() === 'ALL') return 'ALL';
  const match = trimmed.match(/(\d{4})\s*-\s*(\d{2,4})/);
  if (match) {
    const startYear = parseInt(match[1], 10);
    const endPart = match[2].length === 4 ? match[2].slice(-2) : match[2];
    return `FY ${startYear}-${endPart}`;
  }
  return trimmed.startsWith('FY ') ? trimmed : `FY ${trimmed}`;
}

export function getFinancialYearFromDate(dateStr?: string): string {
  const dt = parseFlexibleDate(dateStr) || getReferenceBusinessDate();
  const year = dt.getFullYear();
  const month = dt.getMonth(); // 0 = Jan, 3 = Apr
  const fyStart = month >= 3 ? year : year - 1;
  const fyEndShort = String((fyStart + 1) % 100).padStart(2, '0');
  return `FY ${fyStart}-${fyEndShort}`;
}

export function getPreviousFinancialYear(fyLabel: string): string {
  const norm = normalizeFyLabel(fyLabel);
  const match = norm.match(/FY\s+(\d{4})-(\d{2})/);
  if (!match) return 'FY 2025-26';
  const start = parseInt(match[1], 10) - 1;
  const endShort = String((start + 1) % 100).padStart(2, '0');
  return `FY ${start}-${endShort}`;
}

export function getNextFinancialYear(fyLabel: string): string {
  const norm = normalizeFyLabel(fyLabel);
  const match = norm.match(/FY\s+(\d{4})-(\d{2})/);
  if (!match) return 'FY 2027-28';
  const start = parseInt(match[1], 10) + 1;
  const endShort = String((start + 1) % 100).padStart(2, '0');
  return `FY ${start}-${endShort}`;
}

export function getFyDateRange(fyLabel: string): { start: Date; end: Date } {
  const norm = normalizeFyLabel(fyLabel);
  const match = norm.match(/FY\s+(\d{4})-(\d{2})/);
  const startYear = match ? parseInt(match[1], 10) : 2026;
  return {
    start: new Date(startYear, 3, 1, 0, 0, 0, 0), // 1 April
    end: new Date(startYear + 1, 2, 31, 23, 59, 59, 999), // 31 March
  };
}

export function matchesFyFilter(
  recordFy: string | undefined,
  recordDate: string | undefined,
  selectedFy: string
): boolean {
  if (!selectedFy || selectedFy === 'ALL') return true;
  const target = normalizeFyLabel(selectedFy);
  const resolved = recordFy
    ? normalizeFyLabel(recordFy)
    : getFinancialYearFromDate(recordDate);
  return resolved === target;
}

export function getDashboardPeriodRange(
  period: DashboardPeriodId,
  activeFy: string,
  customStartIso?: string,
  customEndIso?: string
): { start: Date; end: Date; displayLabel: string } {
  const ref = getReferenceBusinessDate();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  switch (period) {
    case 'today': {
      return {
        start: startOfDay(ref),
        end: endOfDay(ref),
        displayLabel: `Today · ${formatDateDDMMYYYY(ref)}`,
      };
    }
    case 'yesterday': {
      const y = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 1);
      return {
        start: startOfDay(y),
        end: endOfDay(y),
        displayLabel: `Yesterday · ${formatDateDDMMYYYY(y)}`,
      };
    }
    case '7d': {
      const s = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 6);
      return {
        start: startOfDay(s),
        end: endOfDay(ref),
        displayLabel: 'Last 7 Days (1 Week)',
      };
    }
    case 'this-month': {
      const s = new Date(ref.getFullYear(), ref.getMonth(), 1);
      const e = new Date(ref.getFullYear(), ref.getMonth() + 1, 0);
      return {
        start: startOfDay(s),
        end: endOfDay(e),
        displayLabel: `This Month · ${ref.toLocaleString('en-IN', { month: 'short', year: 'numeric' })}`,
      };
    }
    case 'last-month': {
      const s = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
      const e = new Date(ref.getFullYear(), ref.getMonth(), 0);
      return {
        start: startOfDay(s),
        end: endOfDay(e),
        displayLabel: `Last Month · ${s.toLocaleString('en-IN', { month: 'short', year: 'numeric' })}`,
      };
    }
    case '3m': {
      const s = new Date(ref.getFullYear(), ref.getMonth() - 2, 1);
      return {
        start: startOfDay(s),
        end: endOfDay(ref),
        displayLabel: 'Last 3 Months',
      };
    }
    case '6m': {
      const s = new Date(ref.getFullYear(), ref.getMonth() - 5, 1);
      return {
        start: startOfDay(s),
        end: endOfDay(ref),
        displayLabel: 'Last 6 Months',
      };
    }
    case 'current-fy': {
      const fy = activeFy === 'ALL' ? 'FY 2026-27' : normalizeFyLabel(activeFy);
      const range = getFyDateRange(fy);
      return {
        start: range.start,
        end: range.end,
        displayLabel: `Current FY (${fy})`,
      };
    }
    case 'last-fy': {
      const baseFy = activeFy === 'ALL' ? 'FY 2026-27' : normalizeFyLabel(activeFy);
      const prevFy = getPreviousFinancialYear(baseFy);
      const range = getFyDateRange(prevFy);
      return {
        start: range.start,
        end: range.end,
        displayLabel: `Last FY (${prevFy})`,
      };
    }
    case 'custom': {
      const s = parseFlexibleDate(customStartIso) || new Date(ref.getFullYear(), ref.getMonth(), 1);
      const e = parseFlexibleDate(customEndIso) || ref;
      return {
        start: startOfDay(s),
        end: endOfDay(e),
        displayLabel: `${formatDateDDMMYYYY(s)} – ${formatDateDDMMYYYY(e)}`,
      };
    }
  }
}

export function isDateInRange(dateStr: string | undefined, start: Date, end: Date): boolean {
  const dt = parseFlexibleDate(dateStr);
  if (!dt) return false;
  const ts = dt.getTime();
  return ts >= start.getTime() && ts <= end.getTime();
}
