import React, { useMemo, useState } from 'react';
import { PurchaseEntryRecord, SalesInvoiceRecord } from '../types';
import { formatINR } from '../utils/formatters';
import { getDashboardPeriodRange, isDateInRange, parseFlexibleDate } from '../utils/dateFyUtils';
import { triggerHaptic } from '../utils/haptics';

type ChartType = 'bar' | 'donut' | 'area';
type ChartMetric = 'sales-vs-purchase' | 'only-sales' | 'only-purchase' | 'profit-margin' | 'top-items' | 'gst-summary';
type ChartPeriod = 'today' | 'week' | 'month' | 'fy';

interface ChartPrefs {
  chartType: ChartType;
  salesColor: string;
  purchaseColor: string;
}

const CHART_PREFS_KEY = 'my_invoice_chart_prefs_v1';

const COLOR_SWATCHES = [
  { id: 'green', label: 'Green', hex: '#16A34A' },
  { id: 'red', label: 'Red', hex: '#DC2626' },
  { id: 'blue', label: 'Blue', hex: '#2563EB' },
  { id: 'amber', label: 'Amber', hex: '#D97706' },
  { id: 'purple', label: 'Purple', hex: '#7C3AED' },
  { id: 'teal', label: 'Teal', hex: '#0D9488' },
  { id: 'orange', label: 'Orange', hex: '#EA580C' },
];

const METRIC_OPTIONS: Array<{ id: ChartMetric; label: string }> = [
  { id: 'sales-vs-purchase', label: 'Sales vs Purchase' },
  { id: 'only-sales', label: 'Only Sales' },
  { id: 'only-purchase', label: 'Only Purchase' },
  { id: 'profit-margin', label: 'Profit / Margin' },
  { id: 'top-items', label: 'Top Items' },
  { id: 'gst-summary', label: 'GST Summary' },
];

const PERIOD_OPTIONS: Array<{ id: ChartPeriod; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'fy', label: 'Financial Year' },
];

function loadChartPrefs(): ChartPrefs {
  const defaults: ChartPrefs = {
    chartType: 'bar',
    salesColor: '#16A34A', // Green default
    purchaseColor: '#DC2626', // Red default
  };
  try {
    const raw = localStorage.getItem(CHART_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      chartType: parsed.chartType === 'donut' || parsed.chartType === 'area' ? parsed.chartType : 'bar',
      salesColor: typeof parsed.salesColor === 'string' ? parsed.salesColor : defaults.salesColor,
      purchaseColor: typeof parsed.purchaseColor === 'string' ? parsed.purchaseColor : defaults.purchaseColor,
    };
  } catch {
    return defaults;
  }
}

interface MonthlyChartPoint {
  month: string;
  salesLakhs: number;
  purchaseLakhs: number;
}

interface DashboardAnalyticsChartProps {
  salesInvoices: SalesInvoiceRecord[];
  purchaseEntries: PurchaseEntryRecord[];
  monthlyChart: MonthlyChartPoint[];
  activeFy: string;
}

interface SeriesPoint {
  label: string;
  primary: number; // in INR
  secondary: number; // in INR
}

export const DashboardAnalyticsChart: React.FC<DashboardAnalyticsChartProps> = ({
  salesInvoices,
  purchaseEntries,
  monthlyChart,
  activeFy,
}) => {
  const [prefs, setPrefs] = useState<ChartPrefs>(loadChartPrefs);
  const [metric, setMetric] = useState<ChartMetric>('sales-vs-purchase');
  const [period, setPeriod] = useState<ChartPeriod>('fy');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const updatePrefs = (patch: Partial<ChartPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(CHART_PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Filter invoices & purchases by selected chart period
  const { periodSales, periodPurchases } = useMemo(() => {
    const mappedPeriod =
      period === 'today'
        ? 'today'
        : period === 'week'
          ? '7d'
          : period === 'month'
            ? 'this-month'
            : 'current-fy';
    const range = getDashboardPeriodRange(mappedPeriod, activeFy);
    return {
      periodSales: salesInvoices.filter((s) => isDateInRange(s.date, range.start, range.end)),
      periodPurchases: purchaseEntries.filter((p) => isDateInRange(p.date, range.start, range.end)),
    };
  }, [salesInvoices, purchaseEntries, period, activeFy]);

  // Build series data based on metric & period
  const { series, primaryLabel, secondaryLabel, showSecondary, donutSlices, summaryTotals } = useMemo(() => {
    const totalSalesVal = periodSales.reduce((a, s) => a + s.grandTotal, 0);
    const totalPurchaseVal = periodPurchases.reduce((a, p) => a + p.netTotal, 0);
    const totalOutputGst = periodSales.reduce((a, s) => a + s.cgstAmt + s.sgstAmt + s.igstAmt, 0);
    const totalInputGst = periodPurchases.reduce((a, p) => a + p.gstInput, 0);

    // Top Items metric
    if (metric === 'top-items') {
      const itemMap = new Map<string, number>();
      const source = periodSales.length > 0 ? periodSales : salesInvoices;
      source.forEach((inv) => {
        inv.items.forEach((it) => {
          const key = (it.medicineName || 'Item').split(' ').slice(0, 2).join(' ');
          const base = (it.qty || 0) * (it.rate || 0);
          const afterGen = base * (1 - (it.genDiscPercent || 0) / 100);
          const afterSpl = afterGen * (1 - (it.splDiscPercent || 0) / 100);
          const lineVal = afterSpl * (1 + (it.gstPercent || 0) / 100);
          itemMap.set(key, (itemMap.get(key) || 0) + lineVal);
        });
      });
      const top = Array.from(itemMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);
      const pts: SeriesPoint[] =
        top.length > 0
          ? top.map(([name, val]) => ({ label: name, primary: val, secondary: 0 }))
          : [{ label: 'No Sales', primary: 0, secondary: 0 }];
      const palette = [prefs.salesColor, '#2563EB', '#0D9488', '#D97706', '#7C3AED', prefs.purchaseColor];
      return {
        series: pts,
        primaryLabel: 'Item Revenue',
        secondaryLabel: '',
        showSecondary: false,
        donutSlices: pts.map((p, i) => ({ label: p.label, value: p.primary, color: palette[i % palette.length] })),
        summaryTotals: { aLabel: 'Top SKU Sales', aVal: pts.reduce((x, p) => x + p.primary, 0), bLabel: 'SKUs Ranked', bVal: top.length, isCountB: true },
      };
    }

    // GST Summary metric
    if (metric === 'gst-summary') {
      const cgst = periodSales.reduce((a, s) => a + s.cgstAmt, 0);
      const sgst = periodSales.reduce((a, s) => a + s.sgstAmt, 0);
      const igst = periodSales.reduce((a, s) => a + s.igstAmt, 0);
      const pts: SeriesPoint[] = [
        { label: 'CGST', primary: cgst, secondary: totalInputGst / 2 },
        { label: 'SGST', primary: sgst, secondary: totalInputGst / 2 },
        { label: 'IGST', primary: igst, secondary: 0 },
        { label: 'Net Tax', primary: Math.max(0, totalOutputGst - totalInputGst), secondary: totalInputGst },
      ];
      return {
        series: pts,
        primaryLabel: 'Output GST',
        secondaryLabel: 'Input ITC',
        showSecondary: true,
        donutSlices: [
          { label: 'Output GST', value: Math.max(0, totalOutputGst), color: prefs.salesColor },
          { label: 'Input ITC', value: Math.max(0, totalInputGst), color: prefs.purchaseColor },
        ],
        summaryTotals: { aLabel: 'Output GST', aVal: totalOutputGst, bLabel: 'Input ITC', bVal: totalInputGst, isCountB: false },
      };
    }

    // Build chronological buckets for Sales / Purchase / Margin
    let pts: SeriesPoint[] = [];
    if (period === 'fy') {
      const base = monthlyChart.map((m) => ({
        label: m.month,
        primary: Math.round(m.salesLakhs * 100000),
        secondary: Math.round(m.purchaseLakhs * 100000),
      }));
      // Fold live Dec sales/purchases if higher
      if (base.length > 0 && (totalSalesVal > 0 || totalPurchaseVal > 0)) {
        const last = base[base.length - 1];
        last.primary = Math.max(last.primary, totalSalesVal);
        last.secondary = Math.max(last.secondary, totalPurchaseVal);
      }
      pts = base;
    } else if (period === 'today') {
      const buckets: Record<string, { s: number; p: number }> = {
        'Cash': { s: 0, p: 0 },
        'UPI': { s: 0, p: 0 },
        'Credit': { s: 0, p: 0 },
        'Bank': { s: 0, p: 0 },
      };
      periodSales.forEach((inv) => {
        const mode = inv.paymentMode || 'Credit';
        if (mode === 'Cash') buckets.Cash.s += inv.grandTotal;
        else if (mode === 'UPI') buckets.UPI.s += inv.grandTotal;
        else if (mode === 'Credit') buckets.Credit.s += inv.grandTotal;
        else buckets.Bank.s += inv.grandTotal;
      });
      if (totalPurchaseVal > 0) {
        buckets.Credit.p += totalPurchaseVal;
      }
      pts = Object.entries(buckets).map(([k, v]) => ({ label: k, primary: v.s, secondary: v.p }));
    } else {
      // Week or Month: group by date label (DD MMM)
      const map = new Map<string, { s: number; p: number; sortKey: number }>();
      const fmtDay = (dStr: string) => {
        const dt = parseFlexibleDate(dStr);
        if (!dt) return { lbl: dStr.slice(0, 5), key: 0 };
        const lbl = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        return { lbl, key: dt.getTime() };
      };
      periodSales.forEach((inv) => {
        const { lbl, key } = fmtDay(inv.date);
        const cur = map.get(lbl) || { s: 0, p: 0, sortKey: key };
        cur.s += inv.grandTotal;
        map.set(lbl, cur);
      });
      periodPurchases.forEach((pur) => {
        const { lbl, key } = fmtDay(pur.date);
        const cur = map.get(lbl) || { s: 0, p: 0, sortKey: key };
        cur.p += pur.netTotal;
        map.set(lbl, cur);
      });
      const sorted = Array.from(map.entries()).sort((a, b) => a[1].sortKey - b[1].sortKey);
      pts =
        sorted.length > 0
          ? sorted.slice(-6).map(([lbl, v]) => ({ label: lbl, primary: v.s, secondary: v.p }))
          : monthlyChart.slice(-4).map((m) => ({
              label: m.month,
              primary: Math.round(m.salesLakhs * 100000),
              secondary: Math.round(m.purchaseLakhs * 100000),
            }));
    }

    if (metric === 'profit-margin') {
      const marginPts = pts.map((p) => ({
        label: p.label,
        primary: Math.max(0, p.primary - p.secondary),
        secondary: p.primary,
      }));
      const totalMargin = marginPts.reduce((a, p) => a + p.primary, 0);
      const totalRev = marginPts.reduce((a, p) => a + p.secondary, 0);
      return {
        series: marginPts,
        primaryLabel: 'Est. Profit / Margin',
        secondaryLabel: 'Purchase Cost',
        showSecondary: false,
        donutSlices: [
          { label: 'Est. Margin', value: Math.max(0, totalMargin), color: prefs.salesColor },
          { label: 'Purchase Cost', value: Math.max(0, totalRev - totalMargin), color: prefs.purchaseColor },
        ],
        summaryTotals: { aLabel: 'Est. Margin', aVal: totalMargin, bLabel: 'Sales Base', bVal: totalRev, isCountB: false },
      };
    }

    const sumPrimary = pts.reduce((a, p) => a + p.primary, 0);
    const sumSecondary = pts.reduce((a, p) => a + p.secondary, 0);

    if (metric === 'only-sales') {
      const palette = [prefs.salesColor, '#0D9488', '#2563EB', '#15803D', '#059669', '#0284C7'];
      return {
        series: pts,
        primaryLabel: 'Sales',
        secondaryLabel: '',
        showSecondary: false,
        donutSlices: pts.map((p, i) => ({ label: p.label, value: p.primary, color: palette[i % palette.length] })),
        summaryTotals: { aLabel: 'Total Sales', aVal: sumPrimary, bLabel: 'Invoices', bVal: periodSales.length, isCountB: true },
      };
    }

    if (metric === 'only-purchase') {
      const palette = [prefs.purchaseColor, '#EA580C', '#D97706', '#B91C1C', '#E11D48', '#991B1B'];
      return {
        series: pts.map((p) => ({ label: p.label, primary: p.secondary, secondary: 0 })),
        primaryLabel: 'Purchase',
        secondaryLabel: '',
        showSecondary: false,
        donutSlices: pts.map((p, i) => ({ label: p.label, value: p.secondary, color: palette[i % palette.length] })),
        summaryTotals: { aLabel: 'Total Purchase', aVal: sumSecondary, bLabel: 'Bills', bVal: periodPurchases.length, isCountB: true },
      };
    }

    return {
      series: pts,
      primaryLabel: 'Sales',
      secondaryLabel: 'Purchase',
      showSecondary: true,
      donutSlices: [
        { label: 'Sales', value: sumPrimary, color: prefs.salesColor },
        { label: 'Purchase', value: sumSecondary, color: prefs.purchaseColor },
      ],
      summaryTotals: { aLabel: 'Sales', aVal: sumPrimary, bLabel: 'Purchase', bVal: sumSecondary, isCountB: false },
    };
  }, [metric, period, periodSales, periodPurchases, salesInvoices, monthlyChart, prefs.salesColor, prefs.purchaseColor]);

  const primarySeriesColor = metric === 'only-purchase' ? prefs.purchaseColor : prefs.salesColor;
  const secondarySeriesColor = prefs.purchaseColor;

  const maxVal = useMemo(() => {
    const vals = series.flatMap((p) => (showSecondary ? [p.primary, p.secondary] : [p.primary]));
    return Math.max(100, ...vals);
  }, [series, showSecondary]);

  const formatCompactINR = (val: number) => {
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
    if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`;
    return `₹${Math.round(val)}`;
  };

  // Smooth SVG Area / Line path generator
  const areaChartGeometry = useMemo(() => {
    const W = 320;
    const H = 136;
    const padX = 18;
    const padTop = 14;
    const padBottom = 22;
    const plotW = W - padX * 2;
    const plotH = H - padTop - padBottom;
    const n = Math.max(1, series.length);

    const coords = (accessor: (p: SeriesPoint) => number) =>
      series.map((p, i) => {
        const x = n === 1 ? W / 2 : padX + (i / (n - 1)) * plotW;
        const y = padTop + plotH - (Math.max(0, accessor(p)) / maxVal) * plotH;
        return { x, y, val: accessor(p), label: p.label };
      });

    const toSmoothPath = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length === 0) return '';
      if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    };

    const pCoords = coords((p) => p.primary);
    const sCoords = showSecondary ? coords((p) => p.secondary) : [];
    const baseY = padTop + plotH;

    const pLine = toSmoothPath(pCoords);
    const pArea =
      pCoords.length > 0
        ? `${pLine} L ${pCoords[pCoords.length - 1].x.toFixed(1)} ${baseY} L ${pCoords[0].x.toFixed(1)} ${baseY} Z`
        : '';

    const sLine = toSmoothPath(sCoords);
    const sArea =
      sCoords.length > 0
        ? `${sLine} L ${sCoords[sCoords.length - 1].x.toFixed(1)} ${baseY} L ${sCoords[0].x.toFixed(1)} ${baseY} Z`
        : '';

    return { W, H, baseY, pCoords, sCoords, pLine, pArea, sLine, sArea };
  }, [series, maxVal, showSecondary]);

  // Donut arcs geometry
  const donutGeometry = useMemo(() => {
    const total = donutSlices.reduce((a, s) => a + Math.max(0, s.value), 0);
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let accOffset = 0;
    const segments = donutSlices.map((s) => {
      const pct = total > 0 ? Math.max(0, s.value) / total : 0;
      const dashLen = pct * circumference;
      const seg = {
        ...s,
        pct: Math.round(pct * 100),
        dashArray: `${dashLen} ${circumference - dashLen}`,
        dashOffset: -accOffset,
      };
      accOffset += dashLen;
      return seg;
    });
    return { total, radius, circumference, segments };
  }, [donutSlices]);

  return (
    <section
      data-swipe-ignore="true"
      className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3.5"
    >
      {/* Top Header + Chart Type Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight">
            Interactive Analytics
          </h2>
          <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {summaryTotals.aLabel}: <strong style={{ color: primarySeriesColor }}>{formatCompactINR(summaryTotals.aVal)}</strong>
            {' · '}
            {summaryTotals.bLabel}:{' '}
            <strong style={{ color: showSecondary ? secondarySeriesColor : undefined }}>
              {summaryTotals.isCountB ? summaryTotals.bVal : formatCompactINR(summaryTotals.bVal)}
            </strong>
          </p>
        </div>

        {/* Chart Type Toggle + Palette Toggle */}
        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex items-center p-0.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant"
            role="tablist"
            aria-label="Chart Type"
          >
            {(
              [
                { id: 'bar', icon: 'bar_chart', label: 'Bar' },
                { id: 'donut', icon: 'donut_large', label: 'Pie' },
                { id: 'area', icon: 'show_chart', label: 'Area' },
              ] as Array<{ id: ChartType; icon: string; label: string }>
            ).map((ct) => {
              const active = prefs.chartType === ct.id;
              return (
                <button
                  key={ct.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    triggerHaptic('tap');
                    setActiveIdx(null);
                    updatePrefs({ chartType: ct.id });
                  }}
                  className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11.5px] font-bold transition-colors ${
                    active
                      ? 'bg-light-primary text-light-on-primary shadow-sm'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {ct.icon}
                  </span>
                  <span>{ct.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              setColorPickerOpen((v) => !v);
            }}
            aria-label="Customize Chart Colors"
            title="Customize Sales & Purchase Colors"
            className={`h-9 w-9 rounded-xl border inline-flex items-center justify-center transition-colors ${
              colorPickerOpen
                ? 'bg-light-primary text-light-on-primary border-light-primary'
                : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              palette
            </span>
          </button>
        </div>
      </div>

      {/* Metric & Period Filter Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          aria-label="Chart Metric"
          value={metric}
          onChange={(e) => {
            setActiveIdx(null);
            setMetric(e.target.value as ChartMetric);
          }}
          className="h-9 px-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface"
        >
          {METRIC_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              Metric: {opt.label}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          {PERIOD_OPTIONS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setActiveIdx(null);
                  setPeriod(p.id);
                }}
                className={`h-8 rounded-lg text-[11px] font-bold transition-colors truncate px-1 ${
                  active
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {p.id === 'fy' ? 'FY' : p.id === 'month' ? 'Month' : p.id === 'week' ? 'Week' : 'Today'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Custom Color Picker Drawer */}
      <div className="accordion-grid" data-open={colorPickerOpen ? 'true' : 'false'}>
        <div className="accordion-inner">
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Sales Color
              </span>
              <div className="flex items-center gap-1.5">
                {COLOR_SWATCHES.map((sw) => {
                  const selected = prefs.salesColor === sw.hex;
                  return (
                    <button
                      key={`s-${sw.id}`}
                      type="button"
                      title={`Sales: ${sw.label}`}
                      onClick={() => {
                        triggerHaptic('tap');
                        updatePrefs({ salesColor: sw.hex });
                      }}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-offset-2 ring-light-primary dark:ring-dark-primary' : 'opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                      aria-label={`Set Sales color to ${sw.label}`}
                    />
                  );
                })}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Purchase Color
              </span>
              <div className="flex items-center gap-1.5">
                {COLOR_SWATCHES.map((sw) => {
                  const selected = prefs.purchaseColor === sw.hex;
                  return (
                    <button
                      key={`p-${sw.id}`}
                      type="button"
                      title={`Purchase: ${sw.label}`}
                      onClick={() => {
                        triggerHaptic('tap');
                        updatePrefs({ purchaseColor: sw.hex });
                      }}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        selected ? 'scale-110 ring-2 ring-offset-2 ring-light-primary dark:ring-dark-primary' : 'opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: sw.hex }}
                      aria-label={`Set Purchase color to ${sw.label}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center justify-between gap-2 text-[11.5px] font-semibold">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: primarySeriesColor }} />
            <span>{primaryLabel}</span>
          </span>
          {showSecondary && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: secondarySeriesColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
        {activeIdx !== null && series[activeIdx] && (
          <span className="px-2 py-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container font-mono text-[11px] tabular-nums">
            {series[activeIdx].label}: {formatCompactINR(series[activeIdx].primary)}
            {showSecondary ? ` / ${formatCompactINR(series[activeIdx].secondary)}` : ''}
          </span>
        )}
      </div>

      {/* BAR GRAPH */}
      {prefs.chartType === 'bar' && (
        <div
          className="grid gap-2 items-end h-40 pt-5 pb-1 border-b border-light-outline-variant dark:border-dark-outline-variant"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, series.length)}, minmax(0, 1fr))` }}
        >
          {series.map((pt, idx) => {
            const pH = Math.max(6, Math.round((pt.primary / maxVal) * 102));
            const sH = Math.max(6, Math.round((pt.secondary / maxVal) * 102));
            const isActive = activeIdx === idx;
            return (
              <button
                key={`${pt.label}-${idx}`}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(isActive ? null : idx)}
                className="relative flex flex-col items-center justify-end gap-1.5 h-full group focus:outline-none"
              >
                {isActive && (
                  <div className="absolute -top-5 px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-mono whitespace-nowrap z-10 shadow">
                    {formatCompactINR(pt.primary)}
                    {showSecondary ? ` / ${formatCompactINR(pt.secondary)}` : ''}
                  </div>
                )}
                <div className="flex items-end justify-center gap-1 w-full h-[106px]">
                  <div
                    className="w-3.5 sm:w-4 rounded-t-md transition-all duration-300"
                    style={{
                      height: `${pH}px`,
                      backgroundColor: primarySeriesColor,
                      opacity: activeIdx !== null && !isActive ? 0.55 : 1,
                    }}
                  />
                  {showSecondary && (
                    <div
                      className="w-3.5 sm:w-4 rounded-t-md transition-all duration-300"
                      style={{
                        height: `${sH}px`,
                        backgroundColor: secondarySeriesColor,
                        opacity: activeIdx !== null && !isActive ? 0.55 : 1,
                      }}
                    />
                  )}
                </div>
                <span className="text-[10.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-full">
                  {pt.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* PIE / DONUT CHART */}
      {prefs.chartType === 'donut' && (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 py-1">
          <div className="relative w-36 h-36 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={donutGeometry.radius}
                fill="none"
                stroke="currentColor"
                className="text-light-surface-container dark:text-dark-surface-container"
                strokeWidth="22"
              />
              {donutGeometry.segments.map((seg, i) => (
                <circle
                  key={`${seg.label}-${i}`}
                  cx="70"
                  cy="70"
                  r={donutGeometry.radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="22"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-500"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Total
              </span>
              <span className="font-headline text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatCompactINR(donutGeometry.total)}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full grid grid-cols-1 gap-1.5">
            {donutGeometry.segments.map((seg, i) => (
              <div
                key={`leg-${seg.label}-${i}`}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                  <span className="text-[12px] font-semibold truncate text-light-on-surface dark:text-dark-on-surface">
                    {seg.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11.5px] tabular-nums">
                  <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
                    {formatINR(seg.value, false)}
                  </span>
                  <span className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant w-8 text-right">
                    {seg.pct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SMOOTH AREA / LINE CHART */}
      {prefs.chartType === 'area' && (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${areaChartGeometry.W} ${areaChartGeometry.H}`}
            className="w-full h-40 overflow-visible"
            role="img"
            aria-label="Smooth Area Analytics Chart"
          >
            <defs>
              <linearGradient id="myInvPrimaryArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={primarySeriesColor} stopOpacity="0.34" />
                <stop offset="100%" stopColor={primarySeriesColor} stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="myInvSecondaryArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={secondarySeriesColor} stopOpacity="0.26" />
                <stop offset="100%" stopColor={secondarySeriesColor} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal dashed guide lines */}
            {[0.25, 0.5, 0.75, 1].map((frac) => {
              const y = areaChartGeometry.baseY - frac * (areaChartGeometry.baseY - 14);
              return (
                <line
                  key={frac}
                  x1="12"
                  x2={areaChartGeometry.W - 12}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  className="text-light-outline-variant/40 dark:text-dark-outline-variant/40"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}

            {showSecondary && areaChartGeometry.sArea && (
              <>
                <path d={areaChartGeometry.sArea} fill="url(#myInvSecondaryArea)" />
                <path
                  d={areaChartGeometry.sLine}
                  fill="none"
                  stroke={secondarySeriesColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </>
            )}

            {areaChartGeometry.pArea && (
              <>
                <path d={areaChartGeometry.pArea} fill="url(#myInvPrimaryArea)" />
                <path
                  d={areaChartGeometry.pLine}
                  fill="none"
                  stroke={primarySeriesColor}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </>
            )}

            {areaChartGeometry.pCoords.map((pt, idx) => (
              <g
                key={`ap-${idx}`}
                className="cursor-pointer"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => setActiveIdx(activeIdx === idx ? null : idx)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={activeIdx === idx ? 5 : 3.4}
                  fill="#FFFFFF"
                  stroke={primarySeriesColor}
                  strokeWidth="2.4"
                />
                {showSecondary && areaChartGeometry.sCoords[idx] && (
                  <circle
                    cx={areaChartGeometry.sCoords[idx].x}
                    cy={areaChartGeometry.sCoords[idx].y}
                    r={activeIdx === idx ? 4.5 : 3}
                    fill="#FFFFFF"
                    stroke={secondarySeriesColor}
                    strokeWidth="2"
                  />
                )}
                <text
                  x={pt.x}
                  y={areaChartGeometry.H - 4}
                  textAnchor="middle"
                  className="fill-current text-light-on-surface-variant dark:text-dark-on-surface-variant text-[9.5px] font-semibold"
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}
    </section>
  );
};
