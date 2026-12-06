import React, { useMemo } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { useApp } from '../context/AppContext';
import { ScreenId } from '../types';
import { downloadCSV, formatINR, formatLakhs } from '../utils/formatters';

export const MoreReportsView: React.FC = () => {
  const { activeFirm, workspace, navigate, showToast, t } = useApp();

  const gstMetrics = useMemo(() => {
    const outwardTaxable = workspace.salesInvoices.reduce((s, i) => s + i.taxableValue, 0);
    const outwardGst = workspace.salesInvoices.reduce(
      (s, i) => s + i.cgstAmt + i.sgstAmt + i.igstAmt,
      0
    );
    const inputCredit = workspace.purchaseEntries.reduce((s, p) => s + p.gstInput, 0);
    const netPayable = Math.max(0, outwardGst - inputCredit);
    const stockValuation = workspace.batches.reduce((s, b) => s + b.avail * b.ptr, 0);
    return {
      outwardTaxable,
      outwardGst,
      inputCredit,
      netPayable,
      stockValuation,
    };
  }, [workspace]);

  const handleExportGstr1 = () => {
    downloadCSV(
      `${activeFirm.initials}_GSTR1_Summary.csv`,
      ['Invoice No', 'Date', 'Customer', 'GSTIN', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Grand Total'],
      workspace.salesInvoices.map((inv) => [
        inv.invoiceNo,
        inv.date,
        inv.customerName,
        inv.customerGstin,
        inv.taxableValue.toFixed(2),
        inv.cgstAmt.toFixed(2),
        inv.sgstAmt.toFixed(2),
        inv.igstAmt.toFixed(2),
        inv.grandTotal.toFixed(2),
      ])
    );
    showToast('Exported GSTR-1 Sales Tax Register CSV');
  };

  const handleExportStockValuation = () => {
    downloadCSV(
      `${activeFirm.initials}_Stock_Valuation.csv`,
      ['Medicine', 'Batch', 'Expiry', 'Available Qty', 'PTR', 'MRP', 'Valuation (PTR)'],
      workspace.batches.map((b) => [
        b.medicineName,
        b.batchNo,
        b.expiry,
        b.avail,
        b.ptr.toFixed(2),
        b.mrp.toFixed(2),
        (b.avail * b.ptr).toFixed(2),
      ])
    );
    showToast('Exported Batch Stock Valuation CSV');
  };

  const moduleCards: Array<{
    screen: ScreenId;
    title: string;
    subtitle: string;
    icon: string;
    badge?: string;
  }> = [
    {
      screen: 'customer-master',
      title: 'Customer Master',
      subtitle: `${workspace.customers.length} Buyers & Credit Limits`,
      icon: 'groups',
    },
    {
      screen: 'customer-ledger',
      title: 'Customer Ledger',
      subtitle: 'Receivables & Receipts',
      icon: 'menu_book',
    },
    {
      screen: 'supplier-master',
      title: 'Supplier Master',
      subtitle: `${workspace.suppliers.length} Stockists & Depots`,
      icon: 'local_shipping',
    },
    {
      screen: 'supplier-ledger',
      title: 'Supplier Ledger',
      subtitle: 'Payables & Payouts',
      icon: 'account_balance_wallet',
    },
    {
      screen: 'drug-compliance',
      title: 'Drug Schedule Compliance',
      subtitle: `${workspace.complianceRecords.length} H1 / H / X Logs`,
      icon: 'verified_user',
      badge: 'Inspector Ready',
    },
    {
      screen: 'billing-docs',
      title: 'Billing & Dispatch Docs',
      subtitle: 'Tax, Quote, Challan, CN/DN, Letterhead',
      icon: 'assignment_return',
    },
    {
      screen: 'invoice-print-preview',
      title: 'Print Preview & Themes',
      subtitle: '30 Templates · A4 / A5 Auto-Fit',
      icon: 'print',
    },
    {
      screen: 'column-manager',
      title: 'Column Manager',
      subtitle: '5 Form Profiles & Custom Fields',
      icon: 'view_column',
    },
    {
      screen: 'ai-scanner',
      title: 'AI Document Scanner',
      subtitle: 'Gemini Vision Bill & Pack OCR',
      icon: 'document_scanner',
    },
    {
      screen: 'medicine-master',
      title: 'Medicine Master',
      subtitle: `${workspace.medicines.length} Active SKUs`,
      icon: 'medication',
    },
    {
      screen: 'business-selection',
      title: '3-Firm Switcher',
      subtitle: `Active: ${activeFirm.name}`,
      icon: 'storefront',
    },
  ];

  return (
    <LayoutShell
      title={t('GST & Business Reports', 'जीएसटी और रिपोर्ट्स हब')}
      subtitle={`${activeFirm.name} · ${activeFirm.gstin}`}
      backTo="dashboard"
      showBottomNav
    >
      {/* GST Filing Summary */}
      <section className="p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              GST Summary (GSTR-1 &amp; GSTR-3B)
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Live calculation from current firm invoices &amp; purchases
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleExportGstr1}
              className="px-2.5 py-1.5 rounded-md bg-light-primary text-light-on-primary text-label-sm inline-flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                download
              </span>
              <span>GSTR-1 CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportStockValuation}
              className="px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm inline-flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                inventory
              </span>
              <span>Stock CSV</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 tabular-nums">
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-1 Outward Tax
            </span>
            <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
              {formatINR(gstMetrics.outwardGst)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-3B Input Credit
            </span>
            <span className="font-headline text-title-md text-light-secondary dark:text-dark-secondary">
              {formatINR(gstMetrics.inputCredit)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net GST Payable
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {formatINR(gstMetrics.netPayable)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Batch Stock Valuation
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {formatLakhs(gstMetrics.stockValuation)}
            </span>
          </div>
        </div>
      </section>

      {/* All Modules Grid */}
      <section className="flex flex-col gap-2">
        <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
          All ERP Modules
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {moduleCards.map((mod) => (
            <button
              key={mod.screen}
              type="button"
              onClick={() => navigate(mod.screen)}
              className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary transition-colors text-left flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-md bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {mod.icon}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-body text-title-md truncate">{mod.title}</p>
                  {mod.badge && (
                    <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[10px] font-semibold shrink-0">
                      {mod.badge}
                    </span>
                  )}
                </div>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {mod.subtitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </LayoutShell>
  );
};
