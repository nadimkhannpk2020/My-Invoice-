import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { downloadCSV } from '../utils/formatters';
import { downloadExcelXLSX } from '../utils/exportUtils';
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';

type ComplianceTab = 'H1' | 'H' | 'X' | 'inspector';

export const DrugComplianceView: React.FC = () => {
  const { activeFirm, activeFy, availableFys, setActiveFy, addCustomFy, workspace, showToast } = useApp();
  const [tab, setTab] = useState<ComplianceTab>('H1');
  const [searchQuery, setSearchQuery] = useState('');
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');

  const periodLabel = activeFy === 'ALL' ? 'All Financial Years' : activeFy;

  const fyComplianceRecords = useMemo(
    () => workspace.complianceRecords.filter((r) => matchesFyFilter(r.fy, r.date, activeFy)),
    [workspace.complianceRecords, activeFy]
  );

  const records = useMemo(() => {
    const base = tab === 'inspector' ? fyComplianceRecords : fyComplianceRecords.filter((r) => r.schedule === tab);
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
    const h1 = fyComplianceRecords.filter((r) => r.schedule === 'H1').length;
    const h = fyComplianceRecords.filter((r) => r.schedule === 'H').length;
    const x = fyComplianceRecords.filter((r) => r.schedule === 'X').length;
    const purLogs = fyComplianceRecords.filter((r) => r.recordType === 'purchase').length;
    return {
      h1,
      h,
      x,
      purLogs,
    };
  }, [fyComplianceRecords]);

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

  const complianceHeaders = [
    'Date',
    'Invoice / Ref No',
    'Medicine',
    'Batch No',
    'Party / Inspector',
    'Prescriber / DL',
    'Qty',
    'Schedule',
    'Type',
  ];

  const complianceRows = () =>
    records.map((r) => [
      r.date,
      r.invoiceNo,
      r.medicineName,
      r.batchNo,
      r.buyerName,
      r.prescriber,
      r.qty,
      r.schedule,
      r.recordType,
    ]);

  const buildCompliancePdfBlob = () =>
    generateReportPDFBlob({
      title: `Drug Compliance - Schedule ${tab === 'inspector' ? 'Inspector Log' : tab}`,
      firm: activeFirm,
      periodLabel,
      summaryPairs: [
        { label: 'Schedule H1 Logs', value: String(counts.h1) },
        { label: 'Schedule X Logs', value: String(counts.x) },
        { label: 'Purchase Logs', value: String(counts.purLogs) },
        { label: 'Displayed Records', value: String(records.length) },
      ],
      headers: complianceHeaders,
      rows: complianceRows(),
    });

  const handleExportPdf = async () => {
    try {
      const fyTag = activeFy.replace(/\s+/g, '_');
      const blob = buildCompliancePdfBlob();
      await downloadPDFBlob(`${activeFirm.initials}_Schedule_${tab}_Register_${fyTag}.pdf`, blob);
      showToast(`Saved Schedule ${tab} PDF Register (${periodLabel})`);
    } catch {
      showToast('Unable to generate Compliance PDF');
    }
  };

  const handleSharePdf = async () => {
    try {
      const fyTag = activeFy.replace(/\s+/g, '_');
      const filename = `${activeFirm.initials}_Schedule_${tab}_Register_${fyTag}.pdf`;
      const blob = buildCompliancePdfBlob();
      const res = await shareFileNatively(
        filename,
        blob,
        `Schedule ${tab} Register - ${activeFirm.name}`,
        `${activeFirm.name} · Drug Compliance Register (${periodLabel})`
      );
      showToast(res === 'shared' ? 'Opened share sheet for Compliance PDF' : `Downloaded ${filename} for sharing`);
    } catch {
      showToast('Unable to share Compliance PDF');
    }
  };

  const handleExportExcel = () => {
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(`${activeFirm.initials}_Schedule_${tab}_Register_${fyTag}.xlsx`, [
      {
        name: `Schedule ${tab}`,
        headers: complianceHeaders,
        rows: complianceRows(),
      },
    ]);
    showToast(`Downloaded Schedule ${tab} Excel (.xlsx) Register`);
  };

  const handleExportCsv = () => {
    downloadCSV(
      `${activeFirm.initials}_Schedule_${tab}_Register.csv`,
      complianceHeaders,
      complianceRows()
    );
    showToast(`Downloaded Schedule ${tab} CSV Register`);
  };

  return (
    <LayoutShell
      title="Drug Compliance"
      subtitle={`Statutory Registers · ${periodLabel}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSharePdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              share
            </span>
            <span>Share</span>
          </button>
        </div>
      }
    >
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-3 gap-3 tabular-nums">
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-light-on-surface-variant">Sch H1 Logs</span>
          <span className="font-headline text-headline-sm text-light-primary dark:text-dark-primary">
            {counts.h1}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-light-on-surface-variant">Sch X Logs</span>
          <span className="font-headline text-headline-sm text-light-error dark:text-dark-error">
            {counts.x}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-light-on-surface-variant">Purchase Logs</span>
          <span className="font-headline text-headline-sm text-light-secondary dark:text-dark-secondary">
            {counts.purLogs}
          </span>
        </div>
      </div>

      {/* Batch Traceability, Financial Year & Quick Export Controls */}
      <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary">
              Drug Inspector Traceability
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Batch-wise purchase-to-sale trail, Supplier/Buyer DL &amp; GSTIN, expiry &amp; stock movement audit.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPdf}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-light-outline-variant text-label-md font-medium"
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
            <span className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">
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

      {/* Schedule Tabs */}
      <div role="tablist" aria-label="Drug Schedules" className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'H1' as const, label: 'Schedule H1', count: counts.h1 },
          { id: 'H' as const, label: 'Schedule H', count: counts.h },
          { id: 'X' as const, label: 'Schedule X', count: counts.x },
          { id: 'inspector' as const, label: 'Inspector Log', count: fyComplianceRecords.length },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl border whitespace-nowrap text-label-md font-semibold transition-all inline-flex items-center gap-2 ${
                active
                  ? 'bg-light-primary text-light-on-primary border-light-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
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

      {/* Mobile Statutory Register Cards */}
      <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
        {records.map((r) => (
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
        {records.length === 0 && (
          <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
            No entries recorded under Schedule {tab} yet.
          </div>
        )}
      </div>

      {/* Statutory Register Table (Desktop / Tablet & Print) */}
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
            {records.map((r) => (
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
                    {r.prescriber}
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
                    {r.schedule}
                  </span>
                </td>
              </tr>
            ))}
            {records.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-light-on-surface-variant">
                  No entries recorded under Schedule {tab} yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Other Statutory Registers Quick Links */}
      <section className="flex flex-col gap-2.5">
        <h2 className="font-headline text-title-sm text-light-on-surface dark:text-dark-on-surface">
          More Statutory Registers
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              const fyPurchases = workspace.purchaseEntries.filter((p) =>
                matchesFyFilter(p.fy, p.date, activeFy)
              );
              downloadCSV(
                `${activeFirm.initials}_Drug_Purchase_Register.csv`,
                ['Pur No', 'Supplier', 'Inv No', 'Date', 'Medicine', 'Batch', 'Expiry', 'Qty+Free', 'Net Total'],
                fyPurchases.flatMap((p) =>
                  p.items.map((it) => [p.purchaseNo, p.supplierName, p.supplierInvNo, p.date, it.medicineName, it.batchNo, it.expiry, `${it.qty}+${it.freeQty}`, p.netTotal])
                )
              );
              showToast(`Downloaded Drug Purchase Register (${periodLabel})`);
            }}
            className="min-h-[54px] p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between hover:border-light-primary"
          >
            <span className="text-label-md font-semibold">Drug Purchase Register (CSV)</span>
            <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
              chevron_right
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inspector')}
            className="min-h-[54px] p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between hover:border-light-primary"
          >
            <span className="text-label-md font-semibold">Inspector Audit Log</span>
            <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
              chevron_right
            </span>
          </button>
        </div>
      </section>
    </LayoutShell>
  );
};
