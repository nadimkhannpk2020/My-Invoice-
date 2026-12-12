import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { DashboardAnalyticsChart } from '../components/DashboardAnalyticsChart';
import { PullToRefresh } from '../components/PullToRefresh';
import { SwipeActionRow } from '../components/SwipeActionRow';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { formatINR, isExpired, isNearExpiry } from '../utils/formatters';
import {
  DASHBOARD_PERIOD_OPTIONS,
  DashboardPeriodId,
  getDashboardPeriodRange,
  isDateInRange,
} from '../utils/dateFyUtils';
import { ScreenId } from '../types';
import { UI_ACCENT_OPTIONS, UI_STYLE_PRESETS } from '../data/uiThemes';
import { triggerHaptic } from '../utils/haptics';

const ANALYTICS_TOGGLE_KEY = 'my_invoice_show_dashboard_analytics_v1';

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
  { id: 'gst-report', label: 'GST Report', hiLabel: 'जीएसटी रिपोर्ट', icon: 'account_balance', target: 'gst-report' },
  { id: 'ai-scan', label: 'AI Scanner', hiLabel: 'AI स्कैनर', icon: 'document_scanner', target: 'ai-scanner' },
  { id: 'customers', label: 'Customers', hiLabel: 'ग्राहक', icon: 'groups', target: 'customer-master' },
  { id: 'suppliers', label: 'Suppliers', hiLabel: 'सप्लायर', icon: 'local_shipping', target: 'supplier-master' },
  { id: 'columns', label: 'Col Manager', hiLabel: 'कॉलम', icon: 'view_column', target: 'column-manager' },
];

export const DashboardView: React.FC = () => {
  const {
    activeFirm,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    workspace,
    navigate,
    darkMode,
    toggleDarkMode,
    uiStyleId,
    setUiStyleId,
    uiAccentId,
    setUiAccentId,
    language,
    toggleLanguage,
    t,
    updateQuickActionIds,
    resetDemoData,
    createChallanFromInvoice,
    showToast,
    canCreateOrEdit,
    canManageFirmSettings,
    isActiveFirmShared,
    remoteSettings,
    shouldShowAds,
  } = useApp();

  const [fabOpen, setFabOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customQuickOpen, setCustomQuickOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [periodId, setPeriodId] = useState<DashboardPeriodId>('today');
  const [customStart, setCustomStart] = useState('2026-11-01');
  const [customEnd, setCustomEnd] = useState('2026-12-05');
  const [manualFyInput, setManualFyInput] = useState('');
  const [showAnalytics, setShowAnalytics] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(ANALYTICS_TOGGLE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const toggleAnalyticsSection = () => {
    triggerHaptic('tap');
    setShowAnalytics((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(ANALYTICS_TOGGLE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const periodRange = useMemo(
    () => getDashboardPeriodRange(periodId, activeFy, customStart, customEnd),
    [periodId, activeFy, customStart, customEnd]
  );

  const selectedPeriodMeta = useMemo(
    () => DASHBOARD_PERIOD_OPTIONS.find((o) => o.id === periodId) || DASHBOARD_PERIOD_OPTIONS[0],
    [periodId]
  );

  const filteredSales = useMemo(
    () => workspace.salesInvoices.filter((s) => isDateInRange(s.date, periodRange.start, periodRange.end)),
    [workspace.salesInvoices, periodRange]
  );

  const filteredPurchases = useMemo(
    () => workspace.purchaseEntries.filter((p) => isDateInRange(p.date, periodRange.start, periodRange.end)),
    [workspace.purchaseEntries, periodRange]
  );

  const metrics = useMemo(() => {
    const periodSales = filteredSales.reduce((acc, s) => acc + s.grandTotal, 0);
    const periodSalesCount = filteredSales.length;

    const periodPurchase = filteredPurchases.reduce((acc, p) => acc + p.netTotal, 0);
    const periodPurchaseCount = filteredPurchases.length;

    const totalReceivables = workspace.customers.reduce((acc, c) => acc + c.currentBalance, 0);
    const totalPayables = workspace.suppliers.reduce((acc, s) => acc + s.currentBalance, 0);
    const stockValuePtr = workspace.batches.reduce((acc, b) => acc + b.avail * b.ptr, 0);
    const totalBatchesCount = workspace.batches.length;

    const outputGst = filteredSales.reduce((acc, s) => acc + s.cgstAmt + s.sgstAmt + s.igstAmt, 0);
    const inputGst = filteredPurchases.reduce((acc, p) => acc + p.gstInput, 0);
    const netGst = Math.max(0, outputGst - inputGst);

    return {
      periodSales,
      periodSalesCount,
      periodPurchase,
      periodPurchaseCount,
      totalReceivables,
      customerCount: workspace.customers.length,
      totalPayables,
      supplierCount: workspace.suppliers.length,
      stockValuePtr,
      batchesCount: totalBatchesCount,
      netGst,
      outGst: outputGst,
      inGst: inputGst,
    };
  }, [workspace, filteredSales, filteredPurchases]);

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

  // Smooth 0.6s Animated KPI Counters (starting from ₹0 on firm/refresh)
  const kpiResetKey = `${activeFirm.id}-${activeFy}-${refreshTick}`;
  const animPeriodSales = useAnimatedNumber(metrics.periodSales, 600, kpiResetKey);
  const animPeriodPurchase = useAnimatedNumber(metrics.periodPurchase, 600, kpiResetKey);
  const animStockValue = useAnimatedNumber(metrics.stockValuePtr, 600, kpiResetKey);

  const handleDashboardRefresh = () => {
    setRefreshTick((n) => n + 1);
    showToast('Dashboard refreshed');
  };

  return (
    <LayoutShell
      title={`${t('Dashboard', 'डैशबोर्ड')} · ${activeFirm.name}`}
      subtitle={`${activeFirm.businessType} · ${activeFy === 'ALL' ? 'All FYs' : activeFy} · DL: ${activeFirm.drugLicence || 'N/A'} · GSTIN: ${activeFirm.gstin || 'URP'}`}
      isDashboardHeader
      showBottomNav
      notificationCount={nearExpiryBatches.length + lowStockMedicines.length}
      onOpenNotifications={() => setNotifOpen(true)}
      onOpenSettings={() => setSettingsOpen(true)}
    >
      <PullToRefresh onRefresh={handleDashboardRefresh}>
      <div className="flex flex-col gap-4 md:gap-6">
      {/* Remote Global Notice Banner (controlled live from Super Admin Control) */}
      {remoteSettings.noticeBanner?.enabled && remoteSettings.noticeBanner.message?.trim() && (
        <div
          role="status"
          className="no-print px-4 py-3 rounded-2xl bg-gradient-to-r from-[#0F2C59] via-[#15437D] to-[#0B6E4F] text-white border border-white/15 shadow-sm flex items-start gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/30 flex items-center justify-center shrink-0 mt-0.5">
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              campaign
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[10.5px] font-bold uppercase tracking-wider text-amber-200">
              Notice
            </span>
            <p className="text-[13px] font-medium leading-snug text-white whitespace-pre-wrap break-words">
              {remoteSettings.noticeBanner.message.trim()}
            </p>
          </div>
        </div>
      )}

      {/* Financial Summary Grid */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {t('Financial Summary', 'वित्तीय सारांश')}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {periodRange.displayLabel}
            </p>
          </div>

          {/* Interactive Period Filter Dropdown */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex items-center">
              <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary absolute left-2.5 pointer-events-none" aria-hidden="true">
                calendar_today
              </span>
              <select
                aria-label="Dashboard Period Filter"
                value={periodId}
                onChange={(e) => setPeriodId(e.target.value as DashboardPeriodId)}
                className="h-9 pl-8 pr-7 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-medium text-light-primary dark:text-dark-primary shadow-sm focus:outline-none focus:ring-2 focus:ring-light-primary/30 cursor-pointer"
              >
                {DASHBOARD_PERIOD_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Custom Date Range Picker (shown when Custom Date Range is selected) */}
        {periodId === 'custom' && (
          <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                From Date
              </span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                To Date
              </span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full min-h-[48px] px-3 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px]"
              />
            </label>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Period Sales */}
          <article
            onClick={() => navigate('sales-invoice')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm hover:border-light-primary transition-colors"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {periodId === 'today' ? t("Today's Sales", 'आज की बिक्री') : `${selectedPeriodMeta.shortLabel} Sales`}
              </span>
              <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                trending_up
              </span>
            </div>
            <p className="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
              {formatINR(animPeriodSales, false)}
            </p>
            <p className="font-body text-body-sm text-success dark:text-dark-secondary mt-1">
              {metrics.periodSalesCount} invoices
            </p>
          </article>

          {/* Period Purchase */}
          <article
            onClick={() => navigate('purchase-entry')}
            className="cursor-pointer p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm hover:border-light-primary transition-colors"
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {periodId === 'today' ? t("Today's Purchase", 'आज की खरीद') : `${selectedPeriodMeta.shortLabel} Purchase`}
              </span>
              <span className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                inventory
              </span>
            </div>
            <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
              {formatINR(animPeriodPurchase, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.periodPurchaseCount} supplier bills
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
              {formatINR(animStockValue, false)}
            </p>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {metrics.batchesCount.toLocaleString('en-IN')} batches
            </p>
          </article>

          {/* Net GST Position */}
          <article
            onClick={() => navigate('gst-report')}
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

      {/* Collapsible Toggle for Alerts, Charts & Recent Transactions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-light-secondary-container dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              insights
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-headline text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface leading-tight">
              {t('Alerts, Charts & Recent Transactions', 'अलर्ट, चार्ट और हाल के लेनदेन')}
            </p>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              {nearExpiryBatches.length + lowStockMedicines.length} alerts · {filteredSales.length + filteredPurchases.length} recent entries
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleAnalyticsSection}
          aria-expanded={showAnalytics}
          className={`min-h-[40px] px-4 py-2 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors ${
            showAnalytics
              ? 'bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant'
              : 'bg-light-primary text-light-on-primary shadow-sm'
          }`}
        >
          <span
            className={`material-symbols-outlined text-[20px] transition-transform duration-200 ${
              showAnalytics ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          >
            expand_more
          </span>
          <span>
            {showAnalytics
              ? t('Hide Analytics & Alerts', 'छिपाएं')
              : t('Show Analytics & Alerts', 'दिखाएं')}
          </span>
        </button>
      </div>

      <div className="accordion-grid" data-open={showAnalytics ? 'true' : 'false'}>
        <div className="accordion-inner flex flex-col gap-4 md:gap-6">
          {/* Main 2-Column Desktop Split: Alerts + Interactive Chart */}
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
                  className={`p-3.5 rounded-xl bg-warning-container text-on-warning-container flex items-center justify-between gap-3 text-left hover:opacity-95 transition-opacity ${
                    nearExpiryBatches.length > 0 ? 'animate-alert-amber-pulse' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                      schedule
                    </span>
                    <div className="min-w-0">
                      <p className="font-body text-label-lg">
                        {nearExpiryBatches.length} Batches Near Expiry (&lt; 90 Days)
                      </p>
                      <p className="font-body text-body-sm truncate">
                        {nearExpiryBatches.length > 0
                          ? nearExpiryBatches.map((b) => b.medicineName.split(' ')[0]).join(', ')
                          : 'All active batches have safe shelf life'}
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
                  className={`p-3.5 rounded-xl bg-light-error-container text-light-on-error-container flex items-center justify-between gap-3 text-left hover:opacity-95 transition-opacity ${
                    lowStockMedicines.length > 0 ? 'animate-alert-pulse' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
                      warning
                    </span>
                    <div className="min-w-0">
                      <p className="font-body text-label-lg">
                        {lowStockMedicines.length} Medicines Below Reorder Level
                      </p>
                      <p className="font-body text-body-sm truncate">
                        {lowStockMedicines.length > 0
                          ? lowStockMedicines.map((m) => m.name.split(' ').slice(0, 2).join(' ')).join(', ')
                          : 'All tracked SKUs above reorder threshold'}
                      </p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
            </section>

            {/* Advanced Interactive Multi-Type Chart */}
            <DashboardAnalyticsChart
              salesInvoices={workspace.salesInvoices}
              purchaseEntries={workspace.purchaseEntries}
              monthlyChart={workspace.monthlyChart}
              activeFy={activeFy}
            />
          </div>

          {/* Recent Transactions with Swipe-to-Action Card Reveal */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  {t('Recent Transactions', 'हाल के लेनदेन')} ({selectedPeriodMeta.shortLabel})
                </h2>
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Swipe left on any sales invoice for Print, Delivery Challan &amp; Share
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('billing-docs')}
                className="text-label-md text-light-secondary dark:text-dark-secondary hover:underline"
              >
                All Documents
              </button>
            </div>

            <div className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant dark:divide-dark-outline-variant overflow-hidden">
              {filteredSales.slice(0, 5).map((inv) => (
                <SwipeActionRow
                  key={inv.id}
                  onPrimaryClick={() => navigate('invoice-print-preview', { invoiceId: inv.id })}
                  onPrint={() => navigate('invoice-print-preview', { invoiceId: inv.id })}
                  onChallan={() => {
                    if (!canCreateOrEdit) {
                      showToast('View-Only Mode (Viewer Access)');
                      return;
                    }
                    createChallanFromInvoice(inv, {
                      date: inv.date,
                      vehicleNo: 'Local Dispatch',
                      receiverName: inv.customerName,
                    });
                  }}
                  onShare={() => navigate('invoice-print-preview', { invoiceId: inv.id })}
                >
                  <div className="w-full p-3.5 pr-1 flex items-center justify-between gap-3 text-left">
                    <div className="min-w-0">
                      <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                        {inv.customerName}
                      </p>
                      <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {inv.invoiceNo} · {inv.date} · {inv.paymentMode}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-body text-title-md text-light-primary dark:text-dark-primary tabular-nums">
                        {formatINR(inv.grandTotal)}
                      </p>
                      <span className="text-label-sm text-success dark:text-dark-secondary">Sales</span>
                    </div>
                  </div>
                </SwipeActionRow>
              ))}
              {filteredPurchases.slice(0, 3).map((pur) => (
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
                      {pur.purchaseNo} · {pur.date} · {pur.supplierInvNo}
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
              {filteredSales.length === 0 && filteredPurchases.length === 0 && (
                <div className="p-6 text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No sales or purchase entries recorded in <strong>{periodRange.displayLabel}</strong>. Try switching the period filter above.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
      </div>
      </PullToRefresh>

      {/* Portaled Backdrop + Floating Quick-Entry (+) Speed-Dial FAB (Always Viewport-Fixed) */}
      {canCreateOrEdit &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            {/* Backdrop Blur Overlay when FAB Speed-Dial is Open */}
            <AnimatePresence>
              {fabOpen && (
                <motion.div
                  key="fab-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setFabOpen(false)}
                  className="no-print fixed inset-0 z-[70] bg-black/25 backdrop-blur-[2px]"
                  aria-hidden="true"
                />
              )}
            </AnimatePresence>

            {/* Floating Quick-Entry (+) Speed-Dial FAB with Staggered Spring Fan-Out */}
            <div
              className={`no-print fixed ${
                shouldShowAds ? 'bottom-[148px] md:bottom-6' : 'bottom-[82px] md:bottom-6'
              } right-4 md:right-6 z-[75] flex flex-col items-end gap-2`}
            >
        <AnimatePresence>
          {fabOpen && (
            <motion.div
              key="fab-speed-dial"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-end gap-2"
            >
              {[
                { label: '+ Sales Entry', icon: 'receipt_long', primary: true, action: () => navigate('sales-invoice') },
                { label: '+ Purchase Entry', icon: 'add_shopping_cart', action: () => navigate('purchase-entry') },
                { label: '+ Customer Entry', icon: 'person_add', action: () => navigate('customer-master', { openAddModal: true }) },
                { label: '+ Supplier Entry', icon: 'add_business', action: () => navigate('supplier-master', { openAddModal: true }) },
                { label: '+ Credit / Debit Note', icon: 'assignment_return', action: () => navigate('billing-docs', { docHubTab: 'credit' }) },
                { label: '+ Add Product / Medicine', icon: 'inventory_2', action: () => navigate('add-medicine', { medicineId: undefined }) },
                { label: '+ Letter Pad / Docs', icon: 'description', action: () => navigate('billing-docs', { docHubTab: 'letterpad' }) },
              ].map((item, idx, arr) => (
                <motion.button
                  key={item.label}
                  type="button"
                  initial={{ opacity: 0, y: 18, scale: 0.86 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.88 }}
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 26,
                    delay: (arr.length - 1 - idx) * 0.03,
                  }}
                  onClick={() => {
                    triggerHaptic('tap');
                    setFabOpen(false);
                    item.action();
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg text-label-md font-body whitespace-nowrap ${
                    item.primary
                      ? 'bg-light-primary text-light-on-primary'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary border border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative">
          {!fabOpen && (
            <span
              className="pointer-events-none absolute inset-0 rounded-full bg-light-secondary animate-fab-pulse"
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              setFabOpen((o) => !o);
            }}
            aria-label="Quick Entry Menu"
            aria-expanded={fabOpen}
            className="relative z-10 w-14 h-14 rounded-full bg-light-secondary text-light-on-secondary shadow-xl flex items-center justify-center hover:opacity-95"
          >
            <span
              className={`material-symbols-outlined text-headline-lg transition-transform duration-200 ${
                fabOpen ? 'rotate-45' : ''
              }`}
              aria-hidden="true"
            >
              add
            </span>
          </button>
        </div>
      </div>
          </>,
          document.body
        )}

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

      {/* Settings & App UI Appearance Modal */}
      <Modal
        open={settingsOpen}
        title="Settings & App Appearance"
        subtitle={`14 UI Styles · ${UI_ACCENT_OPTIONS.length} High-Contrast Colors · Financial Year · Language`}
        fullScreenMobile
        maxWidthClass="max-w-2xl"
        onClose={() => setSettingsOpen(false)}
        stickyFooter={
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="w-full min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
          >
            Done
          </button>
        }
      >
        <div className="flex flex-col gap-5">
          {/* 7 Distinct High-Contrast Accent Colors */}
          <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  Brand Accent Color ({UI_ACCENT_OPTIONS.length} Colors)
                </p>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Pick any high-contrast color — pairs cleanly with all 14 App UI interface styles
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {UI_ACCENT_OPTIONS.map((opt) => {
                const active = uiAccentId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setUiAccentId(opt.id);
                    }}
                    className={`min-h-[52px] px-3 py-2.5 rounded-xl border flex items-center gap-2.5 text-[13px] font-bold transition-all ${
                      active
                        ? 'border-2 border-light-primary dark:border-dark-primary bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-sm'
                        : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest/70 dark:bg-dark-surface-container-low/70'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full shrink-0 ring-2 ring-white dark:ring-slate-800 shadow-sm"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span className="truncate">{opt.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 14 Distinct App UI Interface Presets */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  App UI Interface Style ({UI_STYLE_PRESETS.length} Themes)
                </p>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Switch card style, surface contrast, borders &amp; ERP density live
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {UI_STYLE_PRESETS.map((preset) => {
                const active = uiStyleId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setUiStyleId(preset.id)}
                    className={`p-3 rounded-xl text-left transition-all flex flex-col gap-2 ${
                      active
                        ? 'border-2 border-light-primary dark:border-dark-primary bg-light-primary/5 dark:bg-dark-primary/10 shadow-sm'
                        : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary/60'
                    }`}
                  >
                    {/* Mini visual UI thumbnail */}
                    <div
                      className="w-full h-11 p-1.5 flex flex-col justify-between overflow-hidden"
                      style={{
                        backgroundColor: preset.previewBg,
                        border: `1.5px solid ${preset.previewBorder}`,
                        borderRadius: preset.previewRadius,
                      }}
                    >
                      <div
                        className="h-2 w-10 rounded-full"
                        style={{ backgroundColor: preset.previewAccentBar }}
                      />
                      <div className="flex gap-1">
                        <div
                          className="h-4 flex-1"
                          style={{
                            backgroundColor: preset.previewCard,
                            border: `1px solid ${preset.previewBorder}`,
                            borderRadius: '3px',
                          }}
                        />
                        <div
                          className="h-4 flex-1"
                          style={{
                            backgroundColor: preset.previewCard,
                            border: `1px solid ${preset.previewBorder}`,
                            borderRadius: '3px',
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                          {preset.name}
                        </p>
                        {active && (
                          <span className="material-symbols-outlined text-[16px] text-light-primary dark:text-dark-primary shrink-0">
                            check_circle
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-1 mt-0.5">
                        {preset.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dark Mode & Language Toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant">
              <div>
                <p className="text-[14px] font-bold">Dark Mode</p>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Light / Dark toggle
                </p>
              </div>
              <button
                type="button"
                onClick={toggleDarkMode}
                className="min-h-[42px] px-4 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold"
              >
                {darkMode ? 'Dark On' : 'Light On'}
              </button>
            </div>
            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant">
              <div>
                <p className="text-[14px] font-bold">Language</p>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  English / हिन्दी
                </p>
              </div>
              <button
                type="button"
                onClick={toggleLanguage}
                className="min-h-[42px] px-4 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-[13px] font-bold"
              >
                {language === 'en' ? 'English' : 'हिन्दी'}
              </button>
            </div>
          </div>

          {/* Financial Year Selector + Add Custom Financial Year */}
          <div className="p-4 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container flex flex-col gap-3">
            <div>
              <p className="text-[15px] font-bold">
                Financial Year ({activeFy === 'ALL' ? 'All FYs' : activeFy})
              </p>
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Switch active FY or manually add any future financial year (e.g. 2028-29, 2029-30)
              </p>
            </div>
            <select
              value={activeFy}
              onChange={(e) => setActiveFy(e.target.value)}
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[15px] font-semibold"
            >
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
              <option value="ALL">All Financial Years</option>
            </select>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={manualFyInput}
                onChange={(e) => setManualFyInput(e.target.value)}
                placeholder="Type custom FY (e.g. 2028-29 or 2029-30)"
                className="flex-1 min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[15px] font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  if (!manualFyInput.trim()) return;
                  addCustomFy(manualFyInput.trim());
                  setManualFyInput('');
                }}
                className="min-h-[50px] px-5 rounded-xl bg-light-secondary text-light-on-secondary text-[14px] font-bold whitespace-nowrap"
              >
                + Add Custom FY
              </button>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${canManageFirmSettings && !isActiveFirmShared ? 'sm:grid-cols-2' : ''} gap-2.5`}>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                navigate('business-selection');
              }}
              className="w-full min-h-[48px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
            >
              {canManageFirmSettings && !isActiveFirmShared
                ? 'Switch / Edit Business Firm'
                : 'Switch Business Firm'}
            </button>
            {canManageFirmSettings && !isActiveFirmShared && (
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  setSettingsOpen(false);
                }}
                className="w-full min-h-[48px] rounded-xl bg-light-error-container text-light-on-error-container text-[14px] font-semibold"
              >
                Reset Demo Data
              </button>
            )}
          </div>
        </div>
      </Modal>

      {/* Customize Quick Actions Modal */}
      <Modal
        open={customQuickOpen}
        title="Customize Quick Actions (Up to 8)"
        fullScreenMobile
        onClose={() => setCustomQuickOpen(false)}
      >
        <div className="flex flex-col gap-2.5">
          {ALL_QUICK_ACTIONS.map((qa) => {
            const selected = (workspace.quickActionIds || []).includes(qa.id);
            return (
              <label
                key={qa.id}
                className="flex items-center justify-between min-h-[52px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary" aria-hidden="true">
                    {qa.icon}
                  </span>
                  <span className="text-[15px] font-medium">{qa.label}</span>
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
