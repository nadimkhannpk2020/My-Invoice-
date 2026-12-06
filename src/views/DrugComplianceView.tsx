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
  const { activeFirm, activeFy, availableFys, setActiveFy, workspace, showToast } = useApp();
  const [tab, setTab] = useState<ComplianceTab>('H1');

  const periodLabel = activeFy === 'ALL' ? 'All Financial Years' : activeFy;

  const fyComplianceRecords = useMemo(
    () => workspace.complianceRecords.filter((r) => matchesFyFilter(r.fy, r.date, activeFy)),
    [workspace.complianceRecords, activeFy]
  );

  const records = useMemo(() => {
    if (tab === 'inspector') {
      return fyComplianceRecords;
    }
    return fyComplianceRecords.filter((r) => r.schedule === tab);
  }, [fyComplianceRecords, tab]);

  const counts = useMemo(() => {
    const h1 = fyComplianceRecords.filter((r) => r.schedule === 'H1').length;
    const x = fyComplianceRecords.filter((r) => r.schedule === 'X').length;
    const purLogs = fyComplianceRecords.filter((r) => r.recordType === 'purchase').length;
    return {
      h1,
      x,
      purLogs,
    };
  }, [fyComplianceRecords]);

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
      {/* Schedule Tabs */}
      <div role="tablist" aria-label="Drug Schedules" className="flex items-center gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant overflow-x-auto">
        {[
          { id: 'H1' as const, label: 'Schedule H1' },
          { id: 'H' as const, label: 'Schedule H' },
          { id: 'X' as const, label: 'Schedule X' },
          { id: 'inspector' as const, label: 'Inspector Log' },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 border-b-2 whitespace-nowrap text-label-md transition-colors ${
                active
                  ? 'border-light-primary text-light-primary dark:border-dark-primary dark:text-dark-primary'
                  : 'border-transparent text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Batch Traceability & Drug Inspector Readiness */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-body text-label-md text-light-primary dark:text-dark-primary">
              Drug Inspector Traceability
            </span>
            <select
              aria-label="Filter Drug Compliance by Financial Year"
              value={activeFy}
              onChange={(e) => setActiveFy(e.target.value)}
              className="px-2 py-0.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[11px] font-medium"
            >
              <option value="ALL">All Financial Years</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-2.5 py-1 rounded-sm bg-light-primary text-light-on-primary text-[11px]"
            >
              Save PDF
            </button>
            <button
              type="button"
              onClick={handleSharePdf}
              className="px-2.5 py-1 rounded-sm bg-light-secondary-container text-light-on-secondary-container text-[11px] font-medium"
            >
              Share PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-2.5 py-1 rounded-sm bg-light-secondary text-light-on-secondary text-[11px]"
            >
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1 rounded-sm border border-light-outline-variant text-[11px]"
            >
              CSV
            </button>
          </div>
        </div>
        <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Batch-wise purchase-to-sale trail, Supplier/Buyer DL &amp; GSTIN, expiry/non-moving &amp; stock movement summary.
        </p>
      </section>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="p-3 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
          <span className="block text-[11px] text-light-on-surface-variant">Sch H1 Logs</span>
          <span className="font-headline text-title-lg text-light-primary dark:text-dark-primary tabular-nums">
            {counts.h1}
          </span>
        </div>
        <div className="p-3 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
          <span className="block text-[11px] text-light-on-surface-variant">Sch X Logs</span>
          <span className="font-headline text-title-lg text-light-error dark:text-dark-error tabular-nums">
            {counts.x}
          </span>
        </div>
        <div className="p-3 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
          <span className="block text-[11px] text-light-on-surface-variant">Purchase Logs</span>
          <span className="font-headline text-title-lg text-light-secondary dark:text-dark-secondary tabular-nums">
            {counts.purLogs}
          </span>
        </div>
      </div>

      {/* Statutory Register Table */}
      <div className="print-only-sheet w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
        <table className="w-full text-left border-collapse text-body-sm tabular-nums">
          <thead className="bg-light-primary text-light-on-primary">
            <tr>
              <th className="px-2.5 py-2 whitespace-nowrap">Date / Inv</th>
              <th className="px-2.5 py-2 whitespace-nowrap">Medicine &amp; Batch</th>
              <th className="px-2.5 py-2 whitespace-nowrap">Buyer / Prescriber</th>
              <th className="px-2.5 py-2 whitespace-nowrap text-right">Qty</th>
              <th className="px-2.5 py-2 whitespace-nowrap">Sch</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {records.map((r) => (
              <tr key={r.id}>
                <td className="px-2.5 py-2 whitespace-nowrap">
                  {r.date}
                  <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {r.invoiceNo}
                  </span>
                </td>
                <td className="px-2.5 py-2 whitespace-nowrap font-medium">
                  {r.medicineName}
                  <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {r.batchNo}
                  </span>
                </td>
                <td className="px-2.5 py-2 whitespace-nowrap">
                  {r.buyerName}
                  <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {r.prescriber}
                  </span>
                </td>
                <td className="px-2.5 py-2 text-right font-semibold">{r.qty}</td>
                <td className="px-2.5 py-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] ${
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
                <td colSpan={5} className="px-4 py-6 text-center text-light-on-surface-variant">
                  No entries recorded under Schedule {tab} yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Other Statutory Registers Quick Links */}
      <section className="flex flex-col gap-2">
        <h2 className="font-body text-label-md text-light-on-surface dark:text-dark-on-surface">
          More Statutory Registers
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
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
            className="p-3 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between hover:border-light-primary"
          >
            <span className="text-body-sm font-medium">Drug Purchase Reg</span>
            <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
              chevron_right
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('inspector')}
            className="p-3 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between hover:border-light-primary"
          >
            <span className="text-body-sm font-medium">Inspector Audit Log</span>
            <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
              chevron_right
            </span>
          </button>
        </div>
      </section>
    </LayoutShell>
  );
};
