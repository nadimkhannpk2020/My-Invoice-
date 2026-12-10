import React, { useEffect, useMemo, useState } from 'react';
import { ComplianceHubTab, useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { downloadCSV, formatINR, isExpired, isNearExpiry } from '../utils/formatters';
import { downloadExcelXLSX } from '../utils/exportUtils';
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';
import { triggerActionFeedback } from '../utils/haptics';

const TAB_META: Record<ComplianceHubTab, { title: string; shortLabel: string }> = {
  H_H1: { title: 'Schedule H & H1 Register', shortLabel: 'Schedule H & H1' },
  X: { title: 'Schedule X Register', shortLabel: 'Schedule X' },
  'batch-expiry': { title: 'Batch & Expiry Audit Report', shortLabel: 'Batch & Expiry' },
  traceability: { title: 'DI Purchase-to-Sales Traceability Log', shortLabel: 'DI Traceability' },
};

export const DrugComplianceView: React.FC = () => {
  const {
    activeFirm,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    workspace,
    complianceTab,
    setComplianceTab,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<ComplianceHubTab>(complianceTab || 'H_H1');
  const [searchQuery, setSearchQuery] = useState('');
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');

  useEffect(() => {
    if (complianceTab) {
      setTab(complianceTab);
    }
  }, [complianceTab]);

  const handleSelectTab = (next: ComplianceHubTab) => {
    setTab(next);
    setComplianceTab(next);
  };

  const periodLabel = activeFy === 'ALL' ? 'All Financial Years' : activeFy;

  const fyComplianceRecords = useMemo(
    () => workspace.complianceRecords.filter((r) => matchesFyFilter(r.fy, r.date, activeFy)),
    [workspace.complianceRecords, activeFy]
  );

  // Batch & Expiry Audit list derived read-only from live workspace batches
  const batchAuditRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.batches
      .map((b) => {
        const expired = isExpired(b.expiry);
        const nearExp = !expired && isNearExpiry(b.expiry);
        const status = expired ? 'Expired' : nearExp ? 'Near Expiry' : 'Safe';
        const stockVal = Math.max(0, b.avail) * Math.max(0, b.ptr || 0);
        return { ...b, status, expired, nearExp, stockVal };
      })
      .filter((b) => {
        if (!q) return true;
        return (
          b.medicineName.toLowerCase().includes(q) ||
          b.batchNo.toLowerCase().includes(q) ||
          (b.rackLocation || '').toLowerCase().includes(q) ||
          b.status.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (s: string) => (s === 'Expired' ? 0 : s === 'Near Expiry' ? 1 : 2);
        return rank(a.status) - rank(b.status) || a.medicineName.localeCompare(b.medicineName);
      });
  }, [workspace.batches, searchQuery]);

  // Combined DI Purchase-to-Sales Traceability entries
  const traceabilityRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<{
      id: string;
      date: string;
      refNo: string;
      medicineName: string;
      batchNo: string;
      partyName: string;
      dlOrPrescriber: string;
      qty: number;
      schedule: string;
      recordType: 'purchase' | 'sales' | 'inspector';
    }> = [];

    // 1) All explicit compliance records
    const seenKeys = new Set<string>();
    for (const r of fyComplianceRecords) {
      const key = `${r.recordType}|${r.invoiceNo}|${r.medicineName}|${r.batchNo}`;
      seenKeys.add(key);
      list.push({
        id: r.id,
        date: r.date,
        refNo: r.invoiceNo,
        medicineName: r.medicineName,
        batchNo: r.batchNo,
        partyName: r.buyerName,
        dlOrPrescriber: r.prescriber || '—',
        qty: r.qty,
        schedule: r.schedule,
        recordType: r.recordType,
      });
    }

    // 2) Augment with FY Purchase & Sales batch trails so DI traceability is always complete
    const fyPurchases = workspace.purchaseEntries.filter((p) =>
      matchesFyFilter(p.fy, p.date, activeFy)
    );
    for (const p of fyPurchases) {
      for (const it of p.items) {
        const key = `purchase|${p.purchaseNo}|${it.medicineName}|${it.batchNo}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        list.push({
          id: `tr-pur-${p.id}-${it.id}`,
          date: p.date,
          refNo: p.supplierInvNo || p.purchaseNo,
          medicineName: it.medicineName,
          batchNo: it.batchNo || '—',
          partyName: p.supplierName,
          dlOrPrescriber: [p.supplierDl ? `DL: ${p.supplierDl}` : '', p.supplierGstin ? `GST: ${p.supplierGstin}` : '']
            .filter(Boolean)
            .join(' · ') || 'Supplier',
          qty: it.qty + (it.freeQty || 0),
          schedule: it.schedule && it.schedule !== 'None' ? it.schedule : 'OTC',
          recordType: 'purchase',
        });
      }
    }

    const fySales = workspace.salesInvoices.filter((s) =>
      matchesFyFilter(s.fy, s.date, activeFy)
    );
    for (const s of fySales) {
      for (const it of s.items) {
        const key = `sales|${s.invoiceNo}|${it.medicineName}|${it.batchNo}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        list.push({
          id: `tr-sal-${s.id}-${it.id}`,
          date: s.date,
          refNo: s.invoiceNo,
          medicineName: it.medicineName,
          batchNo: it.batchNo || '—',
          partyName: s.customerName,
          dlOrPrescriber: [s.customerDl ? `DL: ${s.customerDl}` : '', s.customerGstin ? `GST: ${s.customerGstin}` : '']
            .filter(Boolean)
            .join(' · ') || 'Buyer',
          qty: it.qty + (it.freeQty || 0),
          schedule: it.schedule && it.schedule !== 'None' ? it.schedule : 'OTC',
          recordType: 'sales',
        });
      }
    }

    if (!q) return list;
    return list.filter(
      (r) =>
        r.medicineName.toLowerCase().includes(q) ||
        r.batchNo.toLowerCase().includes(q) ||
        r.refNo.toLowerCase().includes(q) ||
        r.partyName.toLowerCase().includes(q) ||
        r.dlOrPrescriber.toLowerCase().includes(q)
    );
  }, [fyComplianceRecords, workspace.purchaseEntries, workspace.salesInvoices, activeFy, searchQuery]);

  // Filtered Schedule H/H1 or Schedule X records
  const scheduleRecords = useMemo(() => {
    const base =
      tab === 'H_H1'
        ? fyComplianceRecords.filter((r) => r.schedule === 'H' || r.schedule === 'H1')
        : tab === 'X'
          ? fyComplianceRecords.filter((r) => r.schedule === 'X')
          : fyComplianceRecords;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (r) =>
        r.medicineName.toLowerCase().includes(q) ||
        r.batchNo.toLowerCase().includes(q) ||
        r.invoiceNo.toLowerCase().includes(q) ||
        r.buyerName.toLowerCase().includes(q) ||
        (r.prescriber || '').toLowerCase().includes(q)
    );
  }, [fyComplianceRecords, tab, searchQuery]);

  const counts = useMemo(() => {
    const hh1 = fyComplianceRecords.filter((r) => r.schedule === 'H' || r.schedule === 'H1').length;
    const x = fyComplianceRecords.filter((r) => r.schedule === 'X').length;
    const expiredOrNear = workspace.batches.filter(
      (b) => isExpired(b.expiry) || isNearExpiry(b.expiry)
    ).length;
    return {
      hh1,
      x,
      batchAudit: workspace.batches.length,
      expiredOrNear,
      traceability: traceabilityRecords.length,
    };
  }, [fyComplianceRecords, workspace.batches, traceabilityRecords.length]);

  const handleSaveManualFy = () => {
    const added = addCustomFy(manualFyInput);
    if (!added) {
      showToast('Enter a valid Financial Year (e.g. FY 2028-29 or 2028-29)');
      return;
    }
    setManualFyInput('');
    setShowManualFy(false);
    showToast(`Switched to ${added}`);
  };

  const getActiveExportPayload = () => {
    const meta = TAB_META[tab];
    if (tab === 'batch-expiry') {
      return {
        title: `${meta.title} (${periodLabel})`,
        sheetName: 'Batch Expiry Audit',
        filePrefix: `${activeFirm.initials}_Batch_Expiry_Audit`,
        headers: ['Medicine', 'Batch No', 'Expiry', 'Avail Qty', 'Status', 'Rack', 'PTR', 'Stock Value'],
        rows: batchAuditRows.map((b) => [
          b.medicineName,
          b.batchNo,
          b.expiry,
          b.avail,
          b.status,
          b.rackLocation || '—',
          Number((b.ptr || 0).toFixed(2)),
          Number(b.stockVal.toFixed(2)),
        ]),
      };
    }

    if (tab === 'traceability') {
      return {
        title: `${meta.title} (${periodLabel})`,
        sheetName: 'DI Traceability',
        filePrefix: `${activeFirm.initials}_DI_Traceability_Log`,
        headers: [
          'Date',
          'Invoice / Pur Ref',
          'Medicine',
          'Batch No',
          'Supplier / Buyer',
          'DL / GSTIN / Prescriber',
          'Qty',
          'Schedule',
          'Movement',
        ],
        rows: traceabilityRecords.map((r) => [
          r.date,
          r.refNo,
          r.medicineName,
          r.batchNo,
          r.partyName,
          r.dlOrPrescriber,
          r.qty,
          r.schedule,
          r.recordType === 'purchase' ? 'Purchase IN' : 'Sales OUT',
        ]),
      };
    }

    return {
      title: `${meta.title} (${periodLabel})`,
      sheetName: tab === 'H_H1' ? 'Schedule H & H1' : 'Schedule X',
      filePrefix: `${activeFirm.initials}_Schedule_${tab}_Register`,
      headers: [
        'Date',
        'Invoice / Ref No',
        'Medicine',
        'Batch No',
        'Party / Buyer',
        'Prescriber / DL',
        'Qty',
        'Schedule',
        'Type',
      ],
      rows: scheduleRecords.map((r) => [
        r.date,
        r.invoiceNo,
        r.medicineName,
        r.batchNo,
        r.buyerName,
        r.prescriber || '—',
        r.qty,
        r.schedule,
        r.recordType,
      ]),
    };
  };

  const buildCompliancePdfBlob = () => {
    const payload = getActiveExportPayload();
    return generateReportPDFBlob({
      title: payload.title,
      firm: activeFirm,
      periodLabel,
      summaryPairs: [
        { label: 'Schedule H & H1', value: String(counts.hh1) },
        { label: 'Schedule X', value: String(counts.x) },
        { label: 'Near/Expired Batches', value: String(counts.expiredOrNear) },
        { label: 'Displayed Entries', value: String(payload.rows.length) },
      ],
      headers: payload.headers,
      rows: payload.rows,
    });
  };

  const handleExportPdf = async (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    try {
      const payload = getActiveExportPayload();
      const fyTag = activeFy.replace(/\s+/g, '_');
      const blob = buildCompliancePdfBlob();
      await downloadPDFBlob(`${payload.filePrefix}_${fyTag}.pdf`, blob);
      showToast(`Saved ${TAB_META[tab].shortLabel} PDF (${periodLabel})`);
    } catch {
      showToast('Unable to generate Compliance PDF');
    }
  };

  const handleSharePdf = async (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    try {
      const payload = getActiveExportPayload();
      const fyTag = activeFy.replace(/\s+/g, '_');
      const filename = `${payload.filePrefix}_${fyTag}.pdf`;
      const blob = buildCompliancePdfBlob();
      const res = await shareFileNatively(
        filename,
        blob,
        `${TAB_META[tab].title} - ${activeFirm.name}`,
        `${activeFirm.name} · ${TAB_META[tab].title} (${periodLabel})`
      );
      showToast(
        res === 'shared'
          ? 'Opened share sheet for Compliance PDF'
          : `Downloaded ${filename} for sharing`
      );
    } catch {
      showToast('Unable to share Compliance PDF');
    }
  };

  const handleExportExcel = (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    const payload = getActiveExportPayload();
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(`${payload.filePrefix}_${fyTag}.xlsx`, [
      {
        name: payload.sheetName,
        headers: payload.headers,
        rows: payload.rows,
      },
    ]);
    showToast(`Downloaded ${TAB_META[tab].shortLabel} Excel (.xlsx)`);
  };

  const handleExportCsv = (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    const payload = getActiveExportPayload();
    downloadCSV(`${payload.filePrefix}.csv`, payload.headers, payload.rows);
    showToast(`Downloaded ${TAB_META[tab].shortLabel} CSV`);
  };

  const handlePrint = (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    window.print();
  };

  return (
    <LayoutShell
      title="Drug Inspector & Schedule"
      subtitle={`Statutory Registers · ${periodLabel}`}
      backTo="more-reports"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-surface-container text-light-on-surface dark:bg-dark-surface-container-high dark:text-dark-on-surface text-label-sm font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              print
            </span>
            <span className="hidden sm:inline">Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-label-sm font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSharePdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-secondary text-light-on-secondary text-label-sm font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              share
            </span>
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
      }
    >
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
        <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-0.5">
          <span className="text-[11.5px] font-semibold text-light-on-surface-variant">Sch H &amp; H1</span>
          <span className="font-headline text-headline-sm text-light-primary dark:text-dark-primary">
            {counts.hh1}
          </span>
        </div>
        <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-0.5">
          <span className="text-[11.5px] font-semibold text-light-on-surface-variant">Sch X Logs</span>
          <span className="font-headline text-headline-sm text-light-error dark:text-dark-error">
            {counts.x}
          </span>
        </div>
        <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-0.5">
          <span className="text-[11.5px] font-semibold text-light-on-surface-variant">Expiry Alerts</span>
          <span className="font-headline text-headline-sm text-amber-600 dark:text-amber-400">
            {counts.expiredOrNear}
          </span>
        </div>
        <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-0.5">
          <span className="text-[11.5px] font-semibold text-light-on-surface-variant">DI Trail Logs</span>
          <span className="font-headline text-headline-sm text-light-secondary dark:text-dark-secondary">
            {counts.traceability}
          </span>
        </div>
      </div>

      {/* Drug Inspector Header & Quick Export Controls */}
      <section className="no-print p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary">
              {TAB_META[tab].title}
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Statutory pharmacy audit trail · DL {activeFirm.drugLicence || 'Not Set'} · {periodLabel}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-light-outline-variant text-label-md font-semibold hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-light-outline-variant text-label-md font-medium"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* FY Selector & Search Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 border-t border-light-outline-variant/60">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter Drug Compliance by Financial Year"
              value={activeFy}
              onChange={(e) => {
                if (e.target.value === '__ADD_CUSTOM_FY__') {
                  setShowManualFy(true);
                  return;
                }
                setActiveFy(e.target.value);
              }}
              className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px] font-semibold"
            >
              <option value="ALL">All Financial Years</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
              <option value="__ADD_CUSTOM_FY__">+ Add Custom Financial Year...</option>
            </select>
            {showManualFy && (
              <div className="flex items-center gap-1.5 w-full">
                <input
                  type="text"
                  value={manualFyInput}
                  onChange={(e) => setManualFyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveManualFy();
                  }}
                  placeholder="e.g. 2028-29"
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
                />
                <button
                  type="button"
                  onClick={handleSaveManualFy}
                  className="min-h-[44px] px-3.5 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualFy(false)}
                  className="min-h-[44px] px-3 rounded-xl border border-light-outline-variant text-label-md"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <div className="relative">
            <span
              className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search medicine, batch, invoice, party, prescriber..."
              className="w-full min-h-[46px] pl-10 pr-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px]"
            />
          </div>
        </div>
      </section>

      {/* 4 Dedicated Compliance Register Tabs (2x2 on mobile, 4-col on desktop) */}
      <div role="tablist" aria-label="Drug Inspector Registers" className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2">
        {(
          [
            { id: 'H_H1' as const, label: 'Schedule H & H1', count: counts.hh1 },
            { id: 'X' as const, label: 'Schedule X', count: counts.x },
            { id: 'batch-expiry' as const, label: 'Batch & Expiry Audit', count: counts.batchAudit },
            { id: 'traceability' as const, label: 'DI Traceability Log', count: counts.traceability },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTab(item.id)}
              className={`min-h-[46px] px-3 py-2 rounded-xl border text-[12.5px] font-semibold transition-all flex items-center justify-between gap-1.5 text-left ${
                active
                  ? 'bg-light-primary text-light-on-primary border-light-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="truncate">{item.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold shrink-0 ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-light-surface-container-high dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB VIEW 1 & 2: Schedule H & H1 Register / Schedule X Register */}
      {(tab === 'H_H1' || tab === 'X') && (
        <>
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {scheduleRecords.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface truncate">
                      {r.medicineName}
                    </p>
                    <p className="font-mono text-[12px] text-light-on-surface-variant">
                      Batch: {r.batchNo} · Inv: {r.invoiceNo}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      r.schedule === 'X'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : r.schedule === 'H'
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-light-secondary-container text-light-on-secondary-container'
                    }`}
                  >
                    Sch {r.schedule}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Party / Buyer</span>
                    <span className="font-medium block truncate">{r.buyerName}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Prescriber / DL</span>
                    <span className="block truncate">{r.prescriber || '—'}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Date · Type</span>
                    <span className="capitalize">
                      {r.date} · {r.recordType}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-light-on-surface-variant">Quantity</span>
                    <span className="font-headline text-title-sm">{r.qty}</span>
                  </div>
                </div>
              </div>
            ))}
            {scheduleRecords.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No entries recorded under {TAB_META[tab].title} yet. Select Schedule H, H1, or X on any Sales or Purchase line item to auto-log here.
              </div>
            )}
          </div>

          <div className="print-only-sheet hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Date / Inv</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Medicine &amp; Batch</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Buyer / Prescriber</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Qty</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Sch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {scheduleRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {r.date}
                      <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {r.invoiceNo}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-medium">
                      {r.medicineName}
                      <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {r.batchNo}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {r.buyerName}
                      <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {r.prescriber || '—'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">{r.qty}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          r.schedule === 'X'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : r.schedule === 'H'
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-light-secondary-container text-light-on-secondary-container'
                        }`}
                      >
                        Sch {r.schedule}
                      </span>
                    </td>
                  </tr>
                ))}
                {scheduleRecords.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-light-on-surface-variant">
                      No entries recorded under {TAB_META[tab].title} yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB VIEW 3: Batch & Expiry Audit Report */}
      {tab === 'batch-expiry' && (
        <>
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {batchAuditRows.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface truncate">
                      {b.medicineName}
                    </p>
                    <p className="font-mono text-[12px] text-light-on-surface-variant">
                      Batch: {b.batchNo} · Exp: {b.expiry}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      b.expired
                        ? 'bg-light-error-container text-light-on-error-container animate-alert-pulse'
                        : b.nearExp
                          ? 'bg-warning-container text-on-warning-container animate-alert-pulse'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Avail Qty</span>
                    <span className="font-bold">{b.avail}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Rack</span>
                    <span>{b.rackLocation || '—'}</span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-light-on-surface-variant">Stock Value</span>
                    <span className="font-bold text-light-primary dark:text-dark-primary">
                      {formatINR(b.stockVal, false)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {batchAuditRows.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No batch stock records match your search.
              </div>
            )}
          </div>

          <div className="print-only-sheet hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3">Medicine</th>
                  <th className="px-3.5 py-3">Batch No</th>
                  <th className="px-3.5 py-3">Expiry</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3">Rack</th>
                  <th className="px-3.5 py-3 text-right">Avail Qty</th>
                  <th className="px-3.5 py-3 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {batchAuditRows.map((b) => (
                  <tr key={b.id}>
                    <td className="px-3.5 py-2.5 font-medium">{b.medicineName}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[12px]">{b.batchNo}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[12px]">{b.expiry}</td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          b.expired
                            ? 'bg-light-error-container text-light-on-error-container'
                            : b.nearExp
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">{b.rackLocation || '—'}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">{b.avail}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">
                      {formatINR(b.stockVal, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB VIEW 4: DI Purchase-to-Sales Traceability Log */}
      {tab === 'traceability' && (
        <>
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {traceabilityRecords.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface truncate">
                      {r.medicineName}
                    </p>
                    <p className="font-mono text-[12px] text-light-on-surface-variant">
                      Batch: {r.batchNo} · Ref: {r.refNo}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      r.recordType === 'purchase'
                        ? 'bg-light-secondary-container text-light-on-secondary-container'
                        : 'bg-light-primary/15 text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    {r.recordType === 'purchase' ? 'Purchase IN' : 'Sales OUT'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Party</span>
                    <span className="font-medium block truncate">{r.partyName}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">DL / GSTIN</span>
                    <span className="block truncate">{r.dlOrPrescriber}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Date · Sch</span>
                    <span>
                      {r.date} · {r.schedule}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-light-on-surface-variant">Qty</span>
                    <span className="font-headline text-title-sm">{r.qty}</span>
                  </div>
                </div>
              </div>
            ))}
            {traceabilityRecords.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No purchase or sales traceability logs found for {periodLabel}.
              </div>
            )}
          </div>

          <div className="print-only-sheet hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Date / Ref</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Medicine &amp; Batch</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Supplier / Buyer &amp; DL</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Movement</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Qty</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Sch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {traceabilityRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {r.date}
                      <span className="block font-mono text-[11px] text-light-on-surface-variant">
                        {r.refNo}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-medium">
                      {r.medicineName}
                      <span className="block font-mono text-[11px] text-light-on-surface-variant">
                        {r.batchNo}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      {r.partyName}
                      <span className="block text-[11px] text-light-on-surface-variant">
                        {r.dlOrPrescriber}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          r.recordType === 'purchase'
                            ? 'bg-light-secondary-container text-light-on-secondary-container'
                            : 'bg-light-primary/15 text-light-primary dark:text-dark-primary'
                        }`}
                      >
                        {r.recordType === 'purchase' ? 'Purchase IN' : 'Sales OUT'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">{r.qty}</td>
                    <td className="px-3.5 py-2.5 font-semibold">{r.schedule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </LayoutShell>
  );
};
