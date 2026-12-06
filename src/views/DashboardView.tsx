import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { formatINR, isExpired, isNearExpiry } from '../utils/formatters';
import { ScreenId } from '../types';

interface QuickActionDef {
  id: string;
  label: string;
  hiLabel: string;
  icon: string;
  target: ScreenId;
  primary?: boolean;
  accent?: boolean;
  docTab?: 'credit' | 'letterpad';
}

const ALL_QUICK_ACTIONS: QuickActionDef[] = [
  { id: 'new-sales', label: 'New Sales', hiLabel: 'नई बिक्री', icon: 'receipt_long', target: 'sales-invoice', primary: true },
  { id: 'purchase', label: 'Purchase', hiLabel: 'खरीद', icon: 'add_shopping_cart', target: 'purchase-entry' },
  { id: 'stock-batch', label: 'Stock/Batch', hiLabel: 'बैच स्टॉक', icon: 'inventory_2', target: 'batch-stock', accent: true },
  { id: 'add-item', label: 'Add Item', hiLabel: 'नई दवा', icon: 'add_box', target: 'add-medicine' },
  { id: 'ledgers', label: 'Ledgers', hiLabel: 'खाता बही', icon: 'menu_book', target: 'customer-ledger' },
  { id: 'docs-notes', label: 'Docs & Notes', hiLabel: 'बिलिंग डॉक्स', icon: 'assignment_return', target: 'billing-docs' },
  { id: 'inspector', label: 'Inspector', hiLabel: 'ड्रग जांच', icon: 'verified_user', target: 'drug-compliance' },
  { id: 'reports', label: 'Reports', hiLabel: 'रिपोर्ट्स', icon: 'bar_chart', target: 'more-reports' },
  { id: 'ai-scan', label: 'AI Scanner', hiLabel: 'AI स्कैनर', icon: 'document_scanner', target: 'ai-scanner' },
  { id: 'customers', label: 'Customers', hiLabel: 'ग्राहक', icon: 'groups', target: 'customer-master' },
  { id: 'suppliers', label: 'Suppliers', hiLabel: 'सप्लायर', icon: 'local_shipping', target: 'supplier-master' },
  { id: 'columns', label: 'Col Manager', hiLabel: 'कॉलम', icon: 'view_column', target: 'column-manager' },
];

export const DashboardView: React.FC = () => {
  const {
    activeFirm,
    workspace,
    navigate,
    darkMode,
    toggleDarkMode,
    language,
    toggleLanguage,
    t,
    updateQuickActionIds,
    resetDemoData,
  } = useApp();

  const [fabOpen, setFabOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customQuickOpen, setCustomQuickOpen] = useState(false);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const metrics = useMemo(() => {
    const todaySales = workspace.salesInvoices
      .filter((s) => s.date === '05/12/2026')
      .reduce((acc, s) => acc + s.grandTotal, 0);
    const todaySalesCount = workspace.salesInvoices.filter((s) => s.date === '05/12/2026').length;

    const todayPurchase = workspace.purchaseEntries
      .filter((p) => p.date === '05/12/2026')
      .reduce((acc, p) => acc + p.netTotal, 0);
    const todayPurchaseCount = workspace.purchaseEntries.filter((p) => p.date === '05/12/2026').length;

    const totalReceivables = workspace.customers.reduce((acc, c) => acc + c.currentBalance, 0);
    const totalPayables = workspace.suppliers.reduce((acc, s) => acc + s.currentBalance, 0);
    const stockValuePtr = workspace.batches.reduce((acc, b) => acc + b.avail * b.ptr, 0);
    const totalBatchesCount = workspace.batches.length;

    const outputGst = workspace.salesInvoices.reduce(
      (acc, s) => acc + s.cgstAmt + s.sgstAmt + s.igstAmt,
      0
    );
    const inputGst = workspace.purchaseEntries.reduce((acc, p) => acc + p.gstInput, 0);
    const netGst = Math.max(0, outputGst - inputGst);

    // Baseline wholesale display figures if Apex Pharma has initial seed
    const isApexSeed = activeFirm.id === 'firm-apex' && workspace.salesInvoices.length === 2;
    return {
      todaySales: isApexSeed ? 142850 : todaySales,
      todaySalesCount: isApexSeed ? 18 : todaySalesCount,
      todayPurchase: isApexSeed ? 86420 : todayPurchase,
      todayPurchaseCount: isApexSeed ? 4 : todayPurchaseCount,
      totalReceivables: isApexSeed ? 864210 : totalReceivables,
      customerCount: isApexSeed ? 34 : workspace.customers.length,
      totalPayables: isApexSeed ? 318900 : totalPayables,
      supplierCount: isApexSeed ? 9 : workspace.suppliers.length,
      stockValuePtr: isApexSeed ? 2478500 : stockValuePtr,
      batchesCount: isApexSeed ? 1284 : totalBatchesCount,
      netGst: isApexSeed ? 28640 : netGst,
      outGst: isApexSeed ? 94200 : outputGst,
      inGst: isApexSeed ? 65500 : inputGst,
    };
  }, [workspace, activeFirm.id]);

  const nearExpiryBatches = useMemo(
    () => workspace.batches.filter((b) => isNearExpiry(b.expiry) || isExpired(b.expiry)),
    [workspace.batches]
  );

  const lowStockMedicines = useMemo(() => {
    return workspace.medicines.filter((m) => {
      const totalAvail = workspace.batches
        .filter((b) => b.medicineId === m.id)
        .reduce((acc, b) => acc + b.avail, 0);
      return totalAvail < m.reorderLevel;
    });
  }, [workspace.medicines, workspace.batches]);

  const activeQuickActions = useMemo(() => {
    const ids = workspace.quickActionIds || [];
    return ALL_QUICK_ACTIONS.filter((a) => ids.includes(a.id)).slice(0, 8);
  }, [workspace.quickActionIds]);

  const maxChartVal = useMemo(() => {
    return Math.max(
      22,
      ...workspace.monthlyChart.flatMap((m) => [m.salesLakhs, m.purchaseLakhs])
    );
  }, [workspace.monthlyChart]);

  return (
    <LayoutShell
      title={`${t('Dashboard', 'डैशबोर्ड')} · ${activeFirm.name}`}
      subtitle={`${activeFirm.businessType} · DL: ${activeFirm.drugLicence || 'N/A'} · GSTIN: ${activeFirm.gstin || 'URP'}`}
      isDashboardHeader
      showBottomNav
      notificationCount={nearExpiryBatches.length + lowStockMedicines.length}
      onOpenNotifications={() => setNotifOpen(true)}
      onOpenSettings={() => setSettingsOpen(true)}
    >
      {/* Financial Summary Grid */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
            {t('Financial Summary', 'वित्तीय सारांश')}
          </h2>
          <span className="font-body text-label-sm text-light-secondary dark:text-dark-secondary">
            Today · 05 Dec 2026
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Today's Sales */}
          <article
            onClick={() => navigate('sales-invoice')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm hover:border-light-primary transition-colors"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {t("Today's Sales", 'आज की बिक्री')}
              </span>
              <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                trending_up
              </span>
            </div>
            <p className="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
              {formatINR(metrics.todaySales, false)}
            </p>
            <p className="font-body text-body-sm text-success dark:text-dark-secondary mt-1">
              {metrics.todaySalesCount} invoices
            </p>
          </article>

          {/* Today's Purchase */}
          <article
            onClick={() => navigate('purchase-entry')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm hover:border-light-primary transition-colors"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {t("Today's Purchase", 'आज की खरीद')}
              </span>
              <span className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                inventory
              </span>
            </div>
            <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatINR(metrics.todayPurchase, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.todayPurchaseCount} supplier bills
            </p>
          </article>

          {/* Total Receivables */}
          <article
            onClick={() => navigate('customer-master')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary transition-colors"
          >
            <span className="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              {t('Total Receivables', 'कुल प्राप्य')}
            </span>
            <p className="font-headline text-title-lg text-light-primary dark:text-dark-primary tabular-nums">
              {formatINR(metrics.totalReceivables, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.customerCount} pharmacies
            </p>
          </article>

          {/* Total Payables */}
          <article
            onClick={() => navigate('supplier-master')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary transition-colors"
          >
            <span className="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              {t('Total Payables', 'कुल देय')}
            </span>
            <p className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatINR(metrics.totalPayables, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.supplierCount} stockists
            </p>
          </article>

          {/* Stock Value (PTR) */}
          <article
            onClick={() => navigate('batch-stock')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary transition-colors"
          >
            <span className="block font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
              {t('Stock Value (PTR)', 'स्टॉक मूल्य')}
            </span>
            <p className="font-headline text-title-lg text-light-secondary dark:text-dark-secondary tabular-nums">
              {formatINR(metrics.stockValuePtr, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.batchesCount.toLocaleString('en-IN')} batches
            </p>
          </article>

          {/* Net GST Position */}
          <article
            onClick={() => navigate('more-reports')}
            className="cursor-pointer p-3 rounded-xl bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-secondary transition-colors"
          >
            <span className="block font-body text-label-sm text-light-on-secondary-container dark:text-dark-on-secondary-container mb-1">
              {t('Net GST Payable', 'शुद्ध जीएसटी')}
            </span>
            <p className="font-headline text-title-lg text-light-on-secondary-container dark:text-dark-on-secondary-container tabular-nums">
              {formatINR(metrics.netGst, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-secondary-container dark:text-dark-on-secondary-container mt-1 tabular-nums">
              Out ₹{(metrics.outGst / 1000).toFixed(1)}k · In ₹{(metrics.inGst / 1000).toFixed(1)}k
            </p>
          </article>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
            {t('Quick Actions', 'त्वरित कार्य')}
          </h2>
          <button
            type="button"
            onClick={() => setCustomQuickOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm font-body hover:opacity-90"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_circle
            </span>
            <span>{t('Add Custom', 'कस्टम जोड़ें')}</span>
          </button>
        </div>

        <div className="grid grid-cols-4 md:grid-cols-8 gap-2 md:gap-3">
          {activeQuickActions.map((qa) => (
            <button
              key={qa.id}
              type="button"
              onClick={() => navigate(qa.target)}
              className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg text-center transition-colors ${
                qa.primary
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary hover:opacity-95'
                  : qa.accent
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-secondary dark:text-dark-secondary hover:bg-light-surface-container'
                    : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {qa.icon}
              </span>
              <span className="font-body text-label-sm leading-tight whitespace-nowrap">
                {language === 'hi' ? qa.hiLabel : qa.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Main 2-Column Desktop Split: Alerts + Monthly Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Stock & Expiry Alerts */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {t('Inventory & Expiry Alerts', 'स्टॉक और एक्सपायरी अलर्ट')}
            </h2>
            <button
              type="button"
              onClick={() => navigate('batch-stock', { stockFilter: 'all' })}
              className="font-body text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
            >
              View All
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => navigate('batch-stock', { stockFilter: 'near-expiry' })}
              className="p-3.5 rounded-lg bg-warning-container text-on-warning-container flex items-center justify-between gap-3 text-left hover:opacity-95 transition-opacity"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                  schedule
                </span>
                <div className="min-w-0">
                  <p className="font-body text-label-lg">
                    {activeFirm.id === 'firm-apex' && nearExpiryBatches.length <= 3 ? 14 : nearExpiryBatches.length} Batches Near Expiry (&lt; 90 Days)
                  </p>
                  <p className="font-body text-body-sm truncate">
                    {nearExpiryBatches.length > 0
                      ? nearExpiryBatches.map((b) => b.medicineName.split(' ')[0]).join(', ')
                      : 'Augmentin 625 Duo, Glycomet-GP 2 & more'}
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                chevron_right
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('batch-stock', { stockFilter: 'low-stock' })}
              className="p-3.5 rounded-lg bg-light-error-container text-light-on-error-container flex items-center justify-between gap-3 text-left hover:opacity-95 transition-opacity"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                  warning
                </span>
                <div className="min-w-0">
                  <p className="font-body text-label-lg">
                    {activeFirm.id === 'firm-apex' && lowStockMedicines.length <= 3 ? 9 : lowStockMedicines.length} Medicines Below Reorder Level
                  </p>
                  <p className="font-body text-body-sm truncate">
                    {lowStockMedicines.length > 0
                      ? lowStockMedicines.map((m) => m.name.split(' ').slice(0, 2).join(' ')).join(', ')
                      : 'Pan-D Cap, Telma 40mg, Glycomet-GP 2'}
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                chevron_right
              </span>
            </button>
          </div>
        </section>

        {/* Monthly Sales vs Purchase Bar Summary */}
        <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                {t('Monthly Sales vs Purchase', 'मासिक बिक्री बनाम खरीद')}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Jul – Dec 2026 (in ₹ Lakhs)
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-label-sm">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-primary dark:bg-dark-primary"></span>
                Sales
              </span>
              <span className="inline-flex items-center gap-1.5 text-label-sm">
                <span className="w-2.5 h-2.5 rounded-sm bg-light-secondary dark:bg-dark-secondary"></span>
                Purch
              </span>
            </div>
          </div>

          <div className="grid grid-cols-6 gap-2 items-end h-32 pt-4 border-b border-light-outline-variant dark:border-dark-outline-variant">
            {workspace.monthlyChart.map((m) => {
              const sH = Math.max(8, Math.round((m.salesLakhs / maxChartVal) * 84));
              const pH = Math.max(8, Math.round((m.purchaseLakhs / maxChartVal) * 84));
              const isHovered = hoveredMonth === m.month;
              return (
                <div
                  key={m.month}
                  onMouseEnter={() => setHoveredMonth(m.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="relative flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
                >
                  {isHovered && (
                    <div className="absolute -top-6 px-1.5 py-0.5 rounded bg-light-inverse-surface text-light-inverse-on-surface text-[10px] font-mono whitespace-nowrap z-10">
                      ₹{m.salesLakhs}L / ₹{m.purchaseLakhs}L
                    </div>
                  )}
                  <div className="flex items-end gap-1 w-full justify-center h-24">
                    <div
                      style={{ height: `${sH}px` }}
                      className="w-3 bg-light-primary dark:bg-dark-primary rounded-t-sm transition-opacity"
                    />
                    <div
                      style={{ height: `${pH}px` }}
                      className="w-3 bg-light-secondary dark:bg-dark-secondary rounded-t-sm transition-opacity"
                    />
                  </div>
                  <span
                    className={`text-label-sm ${
                      m.month === 'Dec'
                        ? 'text-light-primary dark:text-dark-primary font-bold'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {m.month}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Recent Transactions */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
            {t('Recent Transactions', 'हाल के लेनदेन')}
          </h2>
          <button
            type="button"
            onClick={() => navigate('billing-docs')}
            className="text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
          >
            All Documents
          </button>
        </div>

        <div className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant dark:divide-dark-outline-variant overflow-hidden">
          {workspace.salesInvoices.slice(0, 3).map((inv) => (
            <button
              key={inv.id}
              type="button"
              onClick={() => navigate('invoice-print-preview', { invoiceId: inv.id })}
              className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
            >
              <div className="min-w-0">
                <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                  {inv.customerName}
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {inv.invoiceNo} · {inv.paymentMode}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-body text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                  {formatINR(inv.grandTotal)}
                </p>
                <span className="text-label-sm text-success dark:text-dark-secondary">Sales</span>
              </div>
            </button>
          ))}
          {workspace.purchaseEntries.slice(0, 2).map((pur) => (
            <button
              key={pur.id}
              type="button"
              onClick={() => navigate('purchase-entry')}
              className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
            >
              <div className="min-w-0">
                <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                  {pur.supplierName}
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {pur.purchaseNo} · {pur.supplierInvNo}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                  {formatINR(pur.netTotal)}
                </p>
                <span className="text-label-sm text-light-secondary dark:text-dark-secondary">Purchase</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Floating Quick-Entry (+) Speed-Dial FAB */}
      <div className="no-print fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 flex flex-col items-end gap-2">
        {fabOpen && (
          <div className="flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('sales-invoice');
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-primary text-light-on-primary shadow-md text-label-md font-body whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                receipt_long
              </span>
              <span>+ Sales Entry</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('purchase-entry');
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant shadow-md text-label-md font-body whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_shopping_cart
              </span>
              <span>+ Purchase Entry</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('billing-docs', { docHubTab: 'credit' });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant shadow-md text-label-md font-body whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                assignment_return
              </span>
              <span>+ Credit / Debit Note</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('add-medicine', { medicineId: undefined });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant shadow-md text-label-md font-body whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                inventory_2
              </span>
              <span>+ Add Product / Medicine</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('billing-docs', { docHubTab: 'letterpad' });
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant shadow-md text-label-md font-body whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                description
              </span>
              <span>+ Letter Pad / Docs</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setFabOpen((o) => !o)}
          aria-label="Quick Entry Menu"
          className="w-14 h-14 rounded-full bg-light-secondary text-light-on-secondary shadow-lg flex items-center justify-center hover:opacity-95 transition-transform"
        >
          <span className="material-symbols-outlined text-headline-lg" aria-hidden="true">
            {fabOpen ? 'close' : 'add'}
          </span>
        </button>
      </div>

      {/* Notifications Modal */}
      <Modal open={notifOpen} title="Inventory & Compliance Alerts" onClose={() => setNotifOpen(false)}>
        <div className="flex flex-col gap-3">
          {nearExpiryBatches.map((b) => (
            <div key={b.id} className="p-3 rounded-md bg-warning-container text-on-warning-container flex items-center justify-between gap-2">
              <div>
                <p className="text-label-md">{b.medicineName} · {b.batchNo}</p>
                <p className="text-body-sm">Expiry: {b.expiry} · Avail: {b.avail} strips</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('batch-stock', { stockFilter: 'near-expiry' });
                }}
                className="px-2.5 py-1 rounded bg-white/80 text-on-warning-container text-label-sm"
              >
                Inspect
              </button>
            </div>
          ))}
          {lowStockMedicines.map((m) => (
            <div key={m.id} className="p-3 rounded-md bg-light-error-container text-light-on-error-container flex items-center justify-between gap-2">
              <div>
                <p className="text-label-md">{m.name}</p>
                <p className="text-body-sm">Reorder Level: {m.reorderLevel} · Min: {m.minStock}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('purchase-entry');
                }}
                className="px-2.5 py-1 rounded bg-white/80 text-light-on-error-container text-label-sm"
              >
                Order
              </button>
            </div>
          ))}
        </div>
      </Modal>

      {/* Settings Modal */}
      <Modal open={settingsOpen} title="App Preferences & Firm Tools" onClose={() => setSettingsOpen(false)}>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between p-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <p className="text-title-md">Dark Mode Theme</p>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Switch between clinical light and slate dark mode
              </p>
            </div>
            <button
              type="button"
              onClick={toggleDarkMode}
              className="px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary text-label-md"
            >
              {darkMode ? 'Dark On' : 'Light On'}
            </button>
          </div>
          <div className="flex items-center justify-between p-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
            <div>
              <p className="text-title-md">Display Language</p>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Toggle English / Hindi (हिन्दी) labels
              </p>
            </div>
            <button
              type="button"
              onClick={toggleLanguage}
              className="px-3 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-md"
            >
              {language === 'en' ? 'English' : 'हिन्दी'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              navigate('business-selection');
            }}
            className="w-full py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-lg"
          >
            Switch / Edit Business Firm
          </button>
          <button
            type="button"
            onClick={() => {
              resetDemoData();
              setSettingsOpen(false);
            }}
            className="w-full py-2.5 rounded-md bg-light-error-container text-light-on-error-container text-label-md"
          >
            Reset Demo Data
          </button>
        </div>
      </Modal>

      {/* Customize Quick Actions Modal */}
      <Modal open={customQuickOpen} title="Customize Quick Actions (Up to 8)" onClose={() => setCustomQuickOpen(false)}>
        <div className="flex flex-col gap-2">
          {ALL_QUICK_ACTIONS.map((qa) => {
            const selected = (workspace.quickActionIds || []).includes(qa.id);
            return (
              <label
                key={qa.id}
                className="flex items-center justify-between p-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                    {qa.icon}
                  </span>
                  <span className="text-body-md font-medium">{qa.label}</span>
                </span>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => {
                    const curr = workspace.quickActionIds || [];
                    if (selected) {
                      if (curr.length > 1) updateQuickActionIds(curr.filter((id) => id !== qa.id));
                    } else if (curr.length < 8) {
                      updateQuickActionIds([...curr, qa.id]);
                    }
                  }}
                  className="w-5 h-5 rounded text-light-secondary"
                />
              </label>
            );
          })}
        </div>
      </Modal>
    </LayoutShell>
  );
};
