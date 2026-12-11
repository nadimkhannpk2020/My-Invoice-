import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import {
  DriveUploadConfirmModal,
  PendingDriveUpload,
} from '../components/DriveUploadConfirmModal';
import { TeamAccessSection } from '../components/TeamAccessSection';
import { SuperAdminConsole } from '../components/SuperAdminConsole';
import { ComplianceHubTab, PersistedState, useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { PurchaseEntryRecord, SalesInvoiceRecord, ScreenId } from '../types';
import {
  downloadCSV,
  formatINR,
  formatLakhs,
  isExpired,
  isNearExpiry,
} from '../utils/formatters';
import {
  buildExcelWorkbookBlob,
  downloadExcelXLSX,
  downloadJSONBackup,
  SheetDefinition,
} from '../utils/exportUtils';
import {
  DriveFileSummary,
  getCurrentDriveUser,
  getGoogleDriveAccessToken,
  googleDriveLogout,
  googleDriveSignIn,
  initGoogleDriveAuth,
  listAppDriveFiles,
  uploadFileToGoogleDrive,
} from '../services/googleDriveService';
import {
  getDashboardPeriodRange,
  isDateInRange,
  matchesFyFilter,
  parseFlexibleDate,
} from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateInvoicePDFBlob,
  generatePurchasePDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';
import { PullToRefresh } from '../components/PullToRefresh';
import { triggerActionFeedback, triggerHaptic } from '../utils/haptics';
import { buildDigitalInvoiceUrl, generateQrDataUrl } from '../utils/qrCodeUtils';

type ReportTab =
  | 'sales'
  | 'purchase'
  | 'sales-return'
  | 'purchase-return'
  | 'stock'
  | 'expiry-reorder'
  | 'outstanding';

type BusinessAuditTab = 'item-sales' | 'low-dead-stock' | 'party-dues' | 'profit-margin';

type ReportDatePreset = 'all' | 'today' | 'week' | 'month' | 'custom';

const LAST_BACKUP_KEY = 'my_invoice_last_backup_ts_v1';
const MORE_SECTIONS_KEY = 'my_invoice_more_sections_v1';

interface MoreSectionState {
  modules: boolean;
  gst: boolean;
  compliance: boolean;
  reports: boolean;
  backup: boolean;
}

function loadMoreSectionState(): MoreSectionState {
  const defaults: MoreSectionState = {
    modules: true,
    gst: true,
    compliance: true,
    reports: false,
    backup: false,
  };
  try {
    const raw = localStorage.getItem(MORE_SECTIONS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      modules: typeof parsed.modules === 'boolean' ? parsed.modules : defaults.modules,
      gst: typeof parsed.gst === 'boolean' ? parsed.gst : defaults.gst,
      compliance: typeof parsed.compliance === 'boolean' ? parsed.compliance : defaults.compliance,
      reports: typeof parsed.reports === 'boolean' ? parsed.reports : defaults.reports,
      backup: typeof parsed.backup === 'boolean' ? parsed.backup : defaults.backup,
    };
  } catch {
    return defaults;
  }
}

function readLastBackupDisplay(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

export const MoreReportsView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    workspace,
    navigate,
    lastSavedAt,
    saveStateNow,
    cloudSyncState,
    lastCloudSyncAt,
    cloudSyncError,
    isOnline,
    syncCloudNow,
    exportBackupPayload,
    importBackupPayload,
    createChallanFromInvoice,
    deleteSalesInvoice,
    deletePurchaseEntry,
    canCreateOrEdit,
    canDeleteRecords,
    setComplianceTab,
    showToast,
    t,
  } = useApp();

  const { user: cloudUser, logout: logoutCloudUser, openAuthPrompt } = useAuth();
  const [loggingOutCloud, setLoggingOutCloud] = useState(false);

  const handleCloudLogout = async () => {
    setLoggingOutCloud(true);
    try {
      await logoutCloudUser();
      showToast('Signed out of cloud account');
    } catch {
      showToast('Unable to sign out right now');
    } finally {
      setLoggingOutCloud(false);
    }
  };

  const [activeReport, setActiveReport] = useState<ReportTab>('sales');
  const [activeAuditReport, setActiveAuditReport] = useState<BusinessAuditTab | null>(null);
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');
  const [confirmDeleteInvId, setConfirmDeleteInvId] = useState<string | null>(null);
  const [confirmDeletePurId, setConfirmDeletePurId] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Top Control Hub: Quick Global Search & Data Health / Backup Status
  const [globalSearch, setGlobalSearch] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => readLastBackupDisplay());
  const [sectionsOpen, setSectionsOpen] = useState<MoreSectionState>(loadMoreSectionState);
  const [tabShimmer, setTabShimmer] = useState(false);

  const toggleSection = (key: keyof MoreSectionState) => {
    triggerHaptic('tap');
    setSectionsOpen((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(MORE_SECTIONS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const recordBackupTimestamp = () => {
    const formatted = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    setLastBackupAt(formatted);
    try {
      localStorage.setItem(LAST_BACKUP_KEY, formatted);
    } catch {
      // ignore
    }
  };

  // Smart Filters for Sales Report & Purchase Report
  const [salesQuery, setSalesQuery] = useState('');
  const [salesCustomerFilter, setSalesCustomerFilter] = useState('');
  const [salesDatePreset, setSalesDatePreset] = useState<ReportDatePreset>('all');
  const [salesFromDate, setSalesFromDate] = useState('2026-11-01');
  const [salesToDate, setSalesToDate] = useState('2026-12-31');

  const [purchaseQuery, setPurchaseQuery] = useState('');
  const [purchaseSupplierFilter, setPurchaseSupplierFilter] = useState('');
  const [purchaseDatePreset, setPurchaseDatePreset] = useState<ReportDatePreset>('all');
  const [purchaseFromDate, setPurchaseFromDate] = useState('2026-11-01');
  const [purchaseToDate, setPurchaseToDate] = useState('2026-12-31');

  const [selectedInvoiceForModal, setSelectedInvoiceForModal] =
    useState<SalesInvoiceRecord | null>(null);
  const [selectedPurchaseForModal, setSelectedPurchaseForModal] =
    useState<PurchaseEntryRecord | null>(null);

  useEffect(() => {
    setGlobalSearch('');
    setSalesQuery('');
    setSalesCustomerFilter('');
    setSalesDatePreset('all');
    setPurchaseQuery('');
    setPurchaseSupplierFilter('');
    setPurchaseDatePreset('all');
    setSelectedInvoiceForModal(null);
    setSelectedPurchaseForModal(null);
  }, [activeFirm.id]);

  const switchReportTab = (tab: ReportTab) => {
    if (tab === activeReport) return;
    triggerHaptic('tap');
    setTabShimmer(true);
    setActiveReport(tab);
    window.setTimeout(() => setTabShimmer(false), 210);
  };

  const handlePullRefresh = () => {
    setTabShimmer(true);
    window.setTimeout(() => setTabShimmer(false), 320);
    showToast('Reports & backup status synced');
  };

  // Google Drive Auth & Cloud Backup State
  const [driveUser, setDriveUser] = useState<User | null>(() =>
    getGoogleDriveAccessToken() ? getCurrentDriveUser() : null
  );
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getGoogleDriveAccessToken())
  );
  const [signingIn, setSigningIn] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [pendingUpload, setPendingUpload] = useState<PendingDriveUpload | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const refreshDriveFiles = async () => {
    const files = await listAppDriveFiles();
    setDriveFiles(files);
  };

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveConnected(true);
        refreshDriveFiles();
      },
      () => {
        setDriveUser(null);
        setDriveConnected(false);
        setDriveFiles([]);
      }
    );
    if (getGoogleDriveAccessToken()) {
      refreshDriveFiles();
    }
    return () => unsub();
  }, []);

  const handleDriveSignIn = async () => {
    setSigningIn(true);
    try {
      const res = await googleDriveSignIn();
      setDriveUser(res.user);
      setDriveConnected(true);
      showToast(`Connected Google Drive (${res.user.email || 'Google Account'})`);
      await refreshDriveFiles();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled';
      showToast(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleDriveSignOut = async () => {
    await googleDriveLogout();
    setDriveUser(null);
    setDriveConnected(false);
    setDriveFiles([]);
    showToast('Disconnected Google Drive');
  };

  const filteredSales = useMemo(
    () => workspace.salesInvoices.filter((inv) => matchesFyFilter(inv.fy, inv.date, activeFy)),
    [workspace.salesInvoices, activeFy]
  );

  const distinctCustomers = useMemo(() => {
    const names = new Set<string>();
    filteredSales.forEach((s) => {
      if (s.customerName?.trim()) names.add(s.customerName.trim());
    });
    workspace.customers.forEach((c) => {
      if (c.name?.trim()) names.add(c.name.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [filteredSales, workspace.customers]);

  const matchesDatePreset = (
    dateStr: string,
    preset: ReportDatePreset,
    fromIso: string,
    toIso: string
  ): boolean => {
    if (preset === 'all') return true;
    if (preset === 'custom') {
      const s = parseFlexibleDate(fromIso);
      const e = parseFlexibleDate(toIso);
      if (!s || !e) return true;
      const start = new Date(s.getFullYear(), s.getMonth(), s.getDate(), 0, 0, 0, 0);
      const end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999);
      return isDateInRange(dateStr, start, end);
    }
    const mapped = preset === 'today' ? 'today' : preset === 'week' ? '7d' : 'this-month';
    const range = getDashboardPeriodRange(mapped, activeFy);
    return isDateInRange(dateStr, range.start, range.end);
  };

  const searchedSales = useMemo(() => {
    const q = salesQuery.trim().toLowerCase();
    const c = salesCustomerFilter.trim().toLowerCase();
    return filteredSales.filter((inv) => {
      if (q) {
        const hitNo = inv.invoiceNo.toLowerCase().includes(q);
        const hitCust = inv.customerName.toLowerCase().includes(q);
        const hitItem = inv.items.some((it) => it.medicineName.toLowerCase().includes(q));
        if (!hitNo && !hitCust && !hitItem) return false;
      }
      if (c && inv.customerName.trim().toLowerCase() !== c) return false;
      if (!matchesDatePreset(inv.date, salesDatePreset, salesFromDate, salesToDate)) return false;
      return true;
    });
  }, [filteredSales, salesQuery, salesCustomerFilter, salesDatePreset, salesFromDate, salesToDate, activeFy]);

  const filteredPurchases = useMemo(
    () => workspace.purchaseEntries.filter((pur) => matchesFyFilter(pur.fy, pur.date, activeFy)),
    [workspace.purchaseEntries, activeFy]
  );

  const distinctSuppliers = useMemo(() => {
    const names = new Set<string>();
    filteredPurchases.forEach((p) => {
      if (p.supplierName?.trim()) names.add(p.supplierName.trim());
    });
    workspace.suppliers.forEach((s) => {
      if (s.name?.trim()) names.add(s.name.trim());
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [filteredPurchases, workspace.suppliers]);

  const searchedPurchases = useMemo(() => {
    const q = purchaseQuery.trim().toLowerCase();
    const s = purchaseSupplierFilter.trim().toLowerCase();
    return filteredPurchases.filter((pur) => {
      if (q) {
        const hitNo = pur.purchaseNo.toLowerCase().includes(q);
        const hitInv = (pur.supplierInvNo || '').toLowerCase().includes(q);
        const hitSup = pur.supplierName.toLowerCase().includes(q);
        const hitItem = pur.items.some((it) => it.medicineName.toLowerCase().includes(q));
        if (!hitNo && !hitInv && !hitSup && !hitItem) return false;
      }
      if (s && pur.supplierName.trim().toLowerCase() !== s) return false;
      if (!matchesDatePreset(pur.date, purchaseDatePreset, purchaseFromDate, purchaseToDate)) return false;
      return true;
    });
  }, [filteredPurchases, purchaseQuery, purchaseSupplierFilter, purchaseDatePreset, purchaseFromDate, purchaseToDate, activeFy]);

  // Quick Global Search Results (Invoices, Purchases, Customers, Suppliers, Batches, Medicines/Items)
  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return null;
    const invoices = workspace.salesInvoices
      .filter(
        (inv) =>
          inv.invoiceNo.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.items.some(
            (it) =>
              it.medicineName.toLowerCase().includes(q) ||
              (it.batchNo || '').toLowerCase().includes(q)
          )
      )
      .slice(0, 4);
    const purchases = workspace.purchaseEntries
      .filter(
        (p) =>
          p.purchaseNo.toLowerCase().includes(q) ||
          (p.supplierInvNo || '').toLowerCase().includes(q) ||
          p.supplierName.toLowerCase().includes(q) ||
          p.items.some((it) => it.medicineName.toLowerCase().includes(q))
      )
      .slice(0, 4);
    const customers = workspace.customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          (c.gstin || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
    const suppliers = workspace.suppliers
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          (s.gstin || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
    const batches = workspace.batches
      .filter(
        (b) =>
          b.batchNo.toLowerCase().includes(q) ||
          b.medicineName.toLowerCase().includes(q)
      )
      .slice(0, 4);
    const medicines = workspace.medicines
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.genericSalt || '').toLowerCase().includes(q) ||
          (m.manufacturer || '').toLowerCase().includes(q) ||
          (m.hsn || '').toLowerCase().includes(q)
      )
      .slice(0, 4);
    const totalCount =
      invoices.length +
      purchases.length +
      customers.length +
      suppliers.length +
      batches.length +
      medicines.length;
    return { invoices, purchases, customers, suppliers, batches, medicines, totalCount };
  }, [globalSearch, workspace]);

  const totalSavedRecordsCount = useMemo(
    () =>
      workspace.salesInvoices.length +
      workspace.purchaseEntries.length +
      workspace.customers.length +
      workspace.suppliers.length +
      workspace.medicines.length +
      workspace.batches.length,
    [workspace]
  );

  // Read-only Business & Stock Audit data (used by Non-Pharmacy Audit Hub Modal)
  const businessAuditData = useMemo(() => {
    const itemSalesMap = new Map<
      string,
      { name: string; qty: number; salesValue: number; estCost: number }
    >();
    const soldItemNames = new Set<string>();
    const avgCostByName = new Map<string, number>();

    for (const m of workspace.medicines) {
      if (m.purRate > 0) avgCostByName.set(m.name.trim().toLowerCase(), m.purRate);
    }
    for (const p of filteredPurchases) {
      for (const it of p.items) {
        if (it.purRate > 0) {
          avgCostByName.set(it.medicineName.trim().toLowerCase(), it.purRate);
        }
      }
    }

    for (const inv of filteredSales) {
      for (const it of inv.items) {
        const key = it.medicineName.trim().toLowerCase();
        soldItemNames.add(key);
        const existing = itemSalesMap.get(key) || {
          name: it.medicineName,
          qty: 0,
          salesValue: 0,
          estCost: 0,
        };
        const gross = Math.max(0, it.qty) * Math.max(0, it.rate);
        const afterGen = gross * (1 - (it.genDiscPercent || 0) / 100);
        const net = afterGen * (1 - (it.splDiscPercent || 0) / 100);
        const unitCost = avgCostByName.get(key) ?? it.rate * 0.8;
        existing.qty += it.qty;
        existing.salesValue += net;
        existing.estCost += it.qty * unitCost;
        itemSalesMap.set(key, existing);
      }
    }

    const itemSalesRows = Array.from(itemSalesMap.values()).sort(
      (a, b) => b.salesValue - a.salesValue
    );

    const lowDeadStockRows = workspace.batches
      .map((b) => {
        const med = workspace.medicines.find(
          (m) => m.id === b.medicineId || m.name.toLowerCase() === b.medicineName.toLowerCase()
        );
        const reorder = med?.reorderLevel ?? 15;
        const neverSold = !soldItemNames.has(b.medicineName.trim().toLowerCase());
        const status =
          b.avail <= 0
            ? 'Out of Stock'
            : b.avail <= reorder
              ? 'Low Stock'
              : neverSold
                ? 'Dead / Slow Stock'
                : 'Healthy';
        return {
          id: b.id,
          name: b.medicineName,
          batchNo: b.batchNo || '—',
          avail: b.avail,
          reorder,
          stockVal: Math.max(0, b.avail) * Math.max(0, b.ptr || 0),
          status,
        };
      })
      .filter((r) => r.status !== 'Healthy')
      .sort((a, b) => a.avail - b.avail);

    const partyDuesRows = [
      ...workspace.customers
        .filter((c) => c.currentBalance > 0)
        .map((c) => ({
          id: `c-${c.id}`,
          name: c.name,
          partyType: 'Customer (Receivable)',
          phone: c.phone || '—',
          balance: c.currentBalance,
        })),
      ...workspace.suppliers
        .filter((s) => s.currentBalance > 0)
        .map((s) => ({
          id: `s-${s.id}`,
          name: s.name,
          partyType: 'Supplier (Payable)',
          phone: s.phone || '—',
          balance: s.currentBalance,
        })),
    ].sort((a, b) => b.balance - a.balance);

    const profitMarginRows = itemSalesRows.map((r) => {
      const profit = r.salesValue - r.estCost;
      const marginPct = r.salesValue > 0 ? (profit / r.salesValue) * 100 : 0;
      return { ...r, profit, marginPct };
    });

    return {
      itemSalesRows,
      lowDeadStockRows,
      partyDuesRows,
      profitMarginRows,
      complianceCount: workspace.complianceRecords.filter((r) =>
        matchesFyFilter(r.fy, r.date, activeFy)
      ).length,
    };
  }, [filteredSales, filteredPurchases, workspace.batches, workspace.medicines, workspace.customers, workspace.suppliers, workspace.complianceRecords, activeFy]);

  const openPharmacyComplianceTab = (targetTab: ComplianceHubTab) => {
    triggerHaptic('tap');
    setComplianceTab(targetTab);
    navigate('drug-compliance');
  };

  const getAuditExportPayload = (auditKey: BusinessAuditTab) => {
    const fyLabel = activeFy === 'ALL' ? 'All Financial Years' : activeFy;
    if (auditKey === 'item-sales') {
      return {
        title: `Item-wise Sales Summary (${fyLabel})`,
        filePrefix: `${activeFirm.initials}_Item_Sales_Summary`,
        headers: [itemNameLabel, 'Sold Qty', 'Avg Rate', 'Net Sales Value'],
        rows: businessAuditData.itemSalesRows.map((r) => [
          r.name,
          r.qty,
          r.qty > 0 ? Number((r.salesValue / r.qty).toFixed(2)) : 0,
          Number(r.salesValue.toFixed(2)),
        ]),
      };
    }
    if (auditKey === 'low-dead-stock') {
      return {
        title: `Low & Dead Stock Report (${fyLabel})`,
        filePrefix: `${activeFirm.initials}_Low_Dead_Stock_Report`,
        headers: [itemNameLabel, 'Batch / Ref', 'Avail Qty', 'Reorder Level', 'Stock Value', 'Status'],
        rows: businessAuditData.lowDeadStockRows.map((r) => [
          r.name,
          r.batchNo,
          r.avail,
          r.reorder,
          Number(r.stockVal.toFixed(2)),
          r.status,
        ]),
      };
    }
    if (auditKey === 'party-dues') {
      return {
        title: `Party Outstanding Dues (${fyLabel})`,
        filePrefix: `${activeFirm.initials}_Party_Outstanding_Dues`,
        headers: ['Party Name', 'Type', 'Phone', 'Outstanding Balance'],
        rows: businessAuditData.partyDuesRows.map((r) => [
          r.name,
          r.partyType,
          r.phone,
          Number(r.balance.toFixed(2)),
        ]),
      };
    }
    return {
      title: `Profit & Margin Audit (${fyLabel})`,
      filePrefix: `${activeFirm.initials}_Profit_Margin_Audit`,
      headers: [itemNameLabel, 'Sold Qty', 'Sales Value', 'Est Cost', 'Est Profit', 'Margin %'],
      rows: businessAuditData.profitMarginRows.map((r) => [
        r.name,
        r.qty,
        Number(r.salesValue.toFixed(2)),
        Number(r.estCost.toFixed(2)),
        Number(r.profit.toFixed(2)),
        `${r.marginPct.toFixed(1)}%`,
      ]),
    };
  };

  const handleExportAuditPdf = async (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    if (!activeAuditReport) return;
    try {
      const payload = getAuditExportPayload(activeAuditReport);
      const fyTag = activeFy.replace(/\s+/g, '_');
      const blob = generateReportPDFBlob({
        title: payload.title,
        firm: activeFirm,
        periodLabel: activeFy === 'ALL' ? 'All Financial Years' : activeFy,
        summaryPairs: [{ label: 'Total Records', value: String(payload.rows.length) }],
        headers: payload.headers,
        rows: payload.rows,
      });
      await downloadPDFBlob(`${payload.filePrefix}_${fyTag}.pdf`, blob);
      showToast(`Downloaded ${payload.title} PDF`);
    } catch {
      showToast('Unable to export Audit PDF');
    }
  };

  const handleShareAuditPdf = async (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    if (!activeAuditReport) return;
    try {
      const payload = getAuditExportPayload(activeAuditReport);
      const fyTag = activeFy.replace(/\s+/g, '_');
      const filename = `${payload.filePrefix}_${fyTag}.pdf`;
      const blob = generateReportPDFBlob({
        title: payload.title,
        firm: activeFirm,
        periodLabel: activeFy === 'ALL' ? 'All Financial Years' : activeFy,
        summaryPairs: [{ label: 'Total Records', value: String(payload.rows.length) }],
        headers: payload.headers,
        rows: payload.rows,
      });
      const res = await shareFileNatively(
        filename,
        blob,
        `${payload.title} - ${activeFirm.name}`,
        `${activeFirm.name} · ${payload.title}`
      );
      showToast(res === 'shared' ? 'Opened share sheet for Audit PDF' : `Downloaded ${filename}`);
    } catch {
      showToast('Unable to share Audit PDF');
    }
  };

  const handleExportAuditExcel = (e?: React.MouseEvent<HTMLElement>) => {
    triggerActionFeedback(e);
    if (!activeAuditReport) return;
    const payload = getAuditExportPayload(activeAuditReport);
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(`${payload.filePrefix}_${fyTag}.xlsx`, [
      { name: 'Audit Report', headers: payload.headers, rows: payload.rows },
    ]);
    showToast(`Downloaded ${payload.title} Excel (.xlsx)`);
  };

  const filteredReturns = useMemo(
    () => workspace.returnNotes.filter((rn) => matchesFyFilter(rn.fy, rn.date, activeFy)),
    [workspace.returnNotes, activeFy]
  );

  const searchedSalesTotals = useMemo(() => {
    const totalSales = searchedSales.reduce((s, i) => s + i.grandTotal, 0);
    const taxable = searchedSales.reduce((s, i) => s + i.taxableValue, 0);
    const gst = searchedSales.reduce((s, i) => s + i.cgstAmt + i.sgstAmt + i.igstAmt, 0);
    return { totalSales, taxable, gst };
  }, [searchedSales]);

  const searchedPurchaseTotals = useMemo(() => {
    const totalPurchase = searchedPurchases.reduce((s, p) => s + p.netTotal, 0);
    const itc = searchedPurchases.reduce((s, p) => s + p.gstInput, 0);
    return { totalPurchase, itc };
  }, [searchedPurchases]);

  const periodLabel = activeFy === 'ALL' ? 'All Financial Years' : activeFy;

  const metrics = useMemo(() => {
    const totalSales = filteredSales.reduce((s, i) => s + i.grandTotal, 0);
    const totalSalesTaxable = filteredSales.reduce((s, i) => s + i.taxableValue, 0);
    const outwardGst = filteredSales.reduce(
      (s, i) => s + i.cgstAmt + i.sgstAmt + i.igstAmt,
      0
    );
    const totalPurchase = filteredPurchases.reduce((s, p) => s + p.netTotal, 0);
    const inputCredit = filteredPurchases.reduce((s, p) => s + p.gstInput, 0);
    const netPayable = Math.max(0, outwardGst - inputCredit);
    const stockValuation = workspace.batches.reduce((s, b) => s + b.avail * b.ptr, 0);
    const creditNotes = filteredReturns.filter((r) => r.type === 'credit');
    const debitNotes = filteredReturns.filter((r) => r.type === 'debit');
    const salesReturnsTotal = creditNotes.reduce((s, r) => s + r.amount, 0);
    const purchaseReturnsTotal = debitNotes.reduce((s, r) => s + r.amount, 0);
    const nearExpiry = workspace.batches.filter(
      (b) => isNearExpiry(b.expiry) || isExpired(b.expiry)
    );
    const lowStock = workspace.medicines.filter((m) => {
      const avail = workspace.batches
        .filter((b) => b.medicineId === m.id)
        .reduce((acc, b) => acc + b.avail, 0);
      return avail < m.reorderLevel;
    });
    const receivables = workspace.customers.reduce((s, c) => s + c.currentBalance, 0);
    const payables = workspace.suppliers.reduce((s, sup) => s + sup.currentBalance, 0);

    return {
      totalSales,
      totalSalesTaxable,
      outwardGst,
      totalPurchase,
      inputCredit,
      netPayable,
      stockValuation,
      creditNotes,
      debitNotes,
      salesReturnsTotal,
      purchaseReturnsTotal,
      nearExpiry,
      lowStock,
      receivables,
      payables,
    };
  }, [workspace, filteredSales, filteredPurchases, filteredReturns]);

  // Build standardized sheet data for any report tab or full workbook
  const getReportSheet = (tabId: ReportTab): SheetDefinition => {
    switch (tabId) {
      case 'sales':
        return {
          name: 'Sales Report',
          headers: [
            'Invoice No',
            'Date',
            'Customer',
            'GSTIN',
            'Payment',
            'Tax Mode',
            'Taxable Value',
            'Discounts',
            'CGST',
            'SGST',
            'IGST',
            'Grand Total',
          ],
          rows: searchedSales.map((inv) => [
            inv.invoiceNo,
            inv.date,
            inv.customerName,
            inv.customerGstin || 'URP',
            inv.paymentMode,
            inv.taxMode === 'incl' ? 'Inclusive' : 'Exclusive',
            Number(inv.taxableValue.toFixed(2)),
            Number((inv.genDiscountAmt + inv.splDiscountAmt).toFixed(2)),
            Number(inv.cgstAmt.toFixed(2)),
            Number(inv.sgstAmt.toFixed(2)),
            Number(inv.igstAmt.toFixed(2)),
            Number(inv.grandTotal.toFixed(2)),
          ]),
        };
      case 'purchase':
        return {
          name: 'Purchase Report',
          headers: [
            'Purchase No',
            'Supplier Inv No',
            'Date',
            'Supplier',
            'GSTIN',
            'Tax Mode',
            'Items',
            'Units+Free',
            'Taxable Value',
            'GST Input (ITC)',
            'Net Total',
          ],
          rows: searchedPurchases.map((pur) => {
            const mode = pur.taxMode || 'excl';
            const base =
              pur.taxableValue ??
              pur.items.reduce((s, it) => {
                const lb = it.qty * it.purRate;
                return s + (mode === 'incl' ? lb / (1 + it.gstPercent / 100) : lb);
              }, 0);
            const units = pur.items.reduce((s, it) => s + it.qty + it.freeQty, 0);
            return [
              pur.purchaseNo,
              pur.supplierInvNo || '-',
              pur.date,
              pur.supplierName,
              pur.supplierGstin || 'URP',
              mode === 'incl' ? 'Inclusive' : 'Exclusive',
              pur.items.length,
              units,
              Number(base.toFixed(2)),
              Number(pur.gstInput.toFixed(2)),
              Number(pur.netTotal.toFixed(2)),
            ];
          }),
        };
      case 'sales-return':
        return {
          name: 'Sales Return Report',
          headers: ['Credit Note No', 'Date', 'Customer', itemLabel, 'Batch No', 'Return Qty', 'Reason', 'Credit Amount'],
          rows: metrics.creditNotes.map((cn) => [
            cn.noteNo,
            cn.date,
            cn.partyName,
            cn.medicineName,
            cn.batchNo || '-',
            cn.qty,
            cn.reason,
            Number(cn.amount.toFixed(2)),
          ]),
        };
      case 'purchase-return':
        return {
          name: 'Purchase Return Report',
          headers: ['Debit Note No', 'Date', 'Supplier', itemLabel, 'Batch No', 'Return Qty', 'Reason', 'Debit Amount'],
          rows: metrics.debitNotes.map((dn) => [
            dn.noteNo,
            dn.date,
            dn.partyName,
            dn.medicineName,
            dn.batchNo || '-',
            dn.qty,
            dn.reason,
            Number(dn.amount.toFixed(2)),
          ]),
        };
      case 'stock':
        return {
          name: 'Stock Valuation',
          headers: [itemLabel, 'Brand / Mfg', 'Batch No', 'Expiry', 'Open+Pur', 'Sold+Free', 'Returns/Adj', 'Available', 'Rate', 'MRP', 'Valuation'],
          rows: workspace.batches.map((b) => [
            b.medicineName,
            b.manufacturer,
            b.batchNo || '-',
            b.expiry || '-',
            b.openPur,
            b.soldFree,
            b.returnsAdj,
            b.avail,
            Number(b.ptr.toFixed(2)),
            Number(b.mrp.toFixed(2)),
            Number((b.avail * b.ptr).toFixed(2)),
          ]),
        };
      case 'expiry-reorder':
        return {
          name: 'Expiry & Reorder',
          headers: ['Alert Type', 'Medicine', 'Batch / Code', 'Expiry / Reorder Level', 'Available Qty', 'Value (PTR)'],
          rows: [
            ...metrics.nearExpiry.map((b) => [
              isExpired(b.expiry) ? 'Expired' : 'Near Expiry (<90d)',
              b.medicineName,
              b.batchNo,
              b.expiry,
              b.avail,
              Number((b.avail * b.ptr).toFixed(2)),
            ]),
            ...metrics.lowStock.map((m) => {
              const avail = workspace.batches
                .filter((b) => b.medicineId === m.id)
                .reduce((acc, b) => acc + b.avail, 0);
              return [
                'Low Stock (Reorder)',
                m.name,
                m.code,
                `Reorder < ${m.reorderLevel}`,
                avail,
                Number((avail * m.purRate).toFixed(2)),
              ];
            }),
          ],
        };
      case 'outstanding':
        return {
          name: 'Party Outstanding',
          headers: ['Party Type', 'Party Name', 'Location / Area', 'GSTIN', 'Opening Balance', 'Current Balance', 'Status'],
          rows: [
            ...workspace.customers.map((c) => [
              'Customer (Receivable)',
              c.name,
              c.area,
              c.gstin || 'URP',
              Number(c.openingBalance.toFixed(2)),
              Number(c.currentBalance.toFixed(2)),
              c.status,
            ]),
            ...workspace.suppliers.map((s) => [
              'Supplier (Payable)',
              s.name,
              s.location,
              s.gstin || 'URP',
              Number(s.openingBalance.toFixed(2)),
              Number(s.currentBalance.toFixed(2)),
              `${s.termsDays}d terms`,
            ]),
          ],
        };
    }
  };

  const buildAllFirmSheets = (): SheetDefinition[] => [
    getReportSheet('sales'),
    getReportSheet('purchase'),
    getReportSheet('sales-return'),
    getReportSheet('purchase-return'),
    getReportSheet('stock'),
    getReportSheet('expiry-reorder'),
    getReportSheet('outstanding'),
    {
      name: 'GST Summary',
      headers: ['Metric', 'Amount (INR)'],
      rows: [
        ['Outward Taxable Value', Number(metrics.totalSalesTaxable.toFixed(2))],
        ['GSTR-1 Output Tax', Number(metrics.outwardGst.toFixed(2))],
        ['GSTR-3B Input Credit (ITC)', Number(metrics.inputCredit.toFixed(2))],
        ['Net GST Payable', Number(metrics.netPayable.toFixed(2))],
      ],
    },
  ];

  const buildCurrentReportSummaryPairs = (tabId: ReportTab) => {
    switch (tabId) {
      case 'sales':
        return [
          { label: 'Invoices', value: String(searchedSales.length) },
          { label: 'Taxable Sales', value: formatINR(searchedSalesTotals.taxable) },
          { label: 'Output GST', value: formatINR(searchedSalesTotals.gst) },
          { label: 'Total Sales', value: formatINR(searchedSalesTotals.totalSales) },
        ];
      case 'purchase':
        return [
          { label: 'Purchase Bills', value: String(searchedPurchases.length) },
          { label: 'Input GST (ITC)', value: formatINR(searchedPurchaseTotals.itc) },
          { label: 'Total Purchase', value: formatINR(searchedPurchaseTotals.totalPurchase) },
        ];
      case 'sales-return':
        return [
          { label: 'Credit Notes', value: String(metrics.creditNotes.length) },
          { label: 'Total Sales Return', value: formatINR(metrics.salesReturnsTotal) },
        ];
      case 'purchase-return':
        return [
          { label: 'Debit Notes', value: String(metrics.debitNotes.length) },
          { label: 'Total Purchase Return', value: formatINR(metrics.purchaseReturnsTotal) },
        ];
      case 'stock':
        return [
          { label: isPharmacy ? 'Active Batches' : 'Active Stock Lines', value: String(workspace.batches.length) },
          { label: 'Stock Valuation', value: formatINR(metrics.stockValuation) },
        ];
      case 'expiry-reorder':
        return [
          { label: 'Expiry Alerts', value: String(metrics.nearExpiry.length) },
          { label: 'Low Stock SKUs', value: String(metrics.lowStock.length) },
        ];
      case 'outstanding':
        return [
          { label: 'Customer Receivables', value: formatINR(metrics.receivables, false) },
          { label: 'Supplier Payables', value: formatINR(metrics.payables, false) },
        ];
    }
  };

  const buildCurrentReportPdfBlob = () => {
    const sheet = getReportSheet(activeReport);
    return {
      sheet,
      blob: generateReportPDFBlob({
        title: sheet.name,
        firm: activeFirm,
        periodLabel,
        summaryPairs: buildCurrentReportSummaryPairs(activeReport),
        headers: sheet.headers,
        rows: sheet.rows,
      }),
    };
  };

  const handleExportCurrentPDF = async () => {
    try {
      const { sheet, blob } = buildCurrentReportPdfBlob();
      const fyTag = activeFy.replace(/\s+/g, '_');
      await downloadPDFBlob(`${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}_${fyTag}.pdf`, blob);
      showToast(`Saved ${sheet.name} PDF (${periodLabel})`);
    } catch {
      showToast('Unable to generate report PDF');
    }
  };

  const handleShareCurrentPDF = async () => {
    try {
      const { sheet, blob } = buildCurrentReportPdfBlob();
      const fyTag = activeFy.replace(/\s+/g, '_');
      const filename = `${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}_${fyTag}.pdf`;
      const result = await shareFileNatively(
        filename,
        blob,
        `${sheet.name} - ${activeFirm.name}`,
        `${activeFirm.name} · ${sheet.name} (${periodLabel})`
      );
      showToast(result === 'shared' ? `Opened share sheet for ${sheet.name} PDF` : `Downloaded ${filename} for sharing`);
    } catch {
      showToast('Unable to share report PDF');
    }
  };

  const handleDownloadInvoiceModalPDF = async (inv: SalesInvoiceRecord) => {
    try {
      const colProfile = workspace.columnProfiles[inv.formMode] || workspace.columnProfiles.pharma;
      let digitalInvoiceQrDataUrl: string | undefined;
      if (inv.showDigitalInvoiceQr ?? Boolean(activeFirm.defaultShowDigitalInvoiceQr)) {
        try {
          digitalInvoiceQrDataUrl = await generateQrDataUrl(
            buildDigitalInvoiceUrl(activeFirm, inv),
            180
          );
        } catch {
          digitalInvoiceQrDataUrl = undefined;
        }
      }
      const blob = generateInvoicePDFBlob(activeFirm, inv, colProfile, {
        digitalInvoiceQrDataUrl,
      });
      const filename = `${inv.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`;
      await downloadPDFBlob(filename, blob);
      showToast(`Downloaded Invoice PDF ${inv.invoiceNo}`);
    } catch {
      showToast('Unable to generate Invoice PDF');
    }
  };

  const handleShareInvoiceModalPDF = async (inv: SalesInvoiceRecord) => {
    try {
      const colProfile = workspace.columnProfiles[inv.formMode] || workspace.columnProfiles.pharma;
      let digitalInvoiceQrDataUrl: string | undefined;
      if (inv.showDigitalInvoiceQr ?? Boolean(activeFirm.defaultShowDigitalInvoiceQr)) {
        try {
          digitalInvoiceQrDataUrl = await generateQrDataUrl(
            buildDigitalInvoiceUrl(activeFirm, inv),
            180
          );
        } catch {
          digitalInvoiceQrDataUrl = undefined;
        }
      }
      const blob = generateInvoicePDFBlob(activeFirm, inv, colProfile, {
        digitalInvoiceQrDataUrl,
      });
      const filename = `${inv.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`;
      const res = await shareFileNatively(
        filename,
        blob,
        `Tax Invoice ${inv.invoiceNo}`,
        `${activeFirm.name} · Invoice ${inv.invoiceNo} · ${inv.customerName} · ${formatINR(inv.grandTotal)}`
      );
      showToast(res === 'shared' ? `Shared Invoice ${inv.invoiceNo}` : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Invoice PDF');
    }
  };

  const handleDownloadPurchaseModalPDF = async (pur: PurchaseEntryRecord) => {
    try {
      const blob = generatePurchasePDFBlob(activeFirm, pur);
      const filename = `${pur.purchaseNo.replace(/[^\w-]/g, '_')}.pdf`;
      await downloadPDFBlob(filename, blob);
      showToast(`Downloaded Purchase PDF ${pur.purchaseNo}`);
    } catch {
      showToast('Unable to generate Purchase PDF');
    }
  };

  const handleSharePurchaseModalPDF = async (pur: PurchaseEntryRecord) => {
    try {
      const blob = generatePurchasePDFBlob(activeFirm, pur);
      const filename = `${pur.purchaseNo.replace(/[^\w-]/g, '_')}.pdf`;
      const res = await shareFileNatively(
        filename,
        blob,
        `Purchase Bill ${pur.purchaseNo}`,
        `${activeFirm.name} · Purchase ${pur.purchaseNo} (${pur.supplierInvNo || '-'}) · ${pur.supplierName} · ${formatINR(pur.netTotal)}`
      );
      showToast(res === 'shared' ? `Shared Purchase ${pur.purchaseNo}` : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Purchase PDF');
    }
  };

  const handleExportCurrentCSV = () => {
    const sheet = getReportSheet(activeReport);
    downloadCSV(
      `${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}.csv`,
      sheet.headers,
      sheet.rows
    );
    showToast(`Exported ${sheet.name} CSV`);
  };

  const handleExportCurrentExcel = () => {
    const sheet = getReportSheet(activeReport);
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(
      `${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}_${fyTag}.xlsx`,
      [sheet]
    );
    showToast(`Exported ${sheet.name} Excel (.xlsx)`);
  };

  const handleExportFullFirmExcel = () => {
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(
      `${activeFirm.initials}_All_Business_Reports_${fyTag}.xlsx`,
      buildAllFirmSheets()
    );
    showToast(`Exported complete 8-sheet Excel workbook for ${activeFirm.name} (${periodLabel})`);
  };

  const handleSaveManualFy = () => {
    const added = addCustomFy(manualFyInput);
    if (!added) {
      showToast('Enter a valid Financial Year (e.g. FY 2027-28 or 2027-28)');
      return;
    }
    setManualFyInput('');
    setShowManualFy(false);
    showToast(`Switched to ${added}`);
  };

  const handleDownloadJsonBackup = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadJSONBackup(`MY_INVOICE_Backup_${stamp}.json`, exportBackupPayload());
    recordBackupTimestamp();
    showToast('Downloaded full 8-firm JSON backup');
  };

  const handleRestoreJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as PersistedState;
        importBackupPayload(parsed);
      } catch {
        showToast('Unable to parse backup JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const requestDriveUploadCurrentReport = () => {
    if (!driveConnected) {
      showToast('Sign in with Google below to save directly to Google Drive');
      return;
    }
    const sheet = getReportSheet(activeReport);
    const stamp = new Date().toISOString().slice(0, 10);
    setPendingUpload({
      filename: `${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}_${stamp}.xlsx`,
      description: `${sheet.name} Excel workbook for ${activeFirm.name} (${sheet.rows.length} rows).`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buildBlob: () => buildExcelWorkbookBlob([sheet]),
    });
  };

  const requestDriveUploadFullExcel = () => {
    if (!driveConnected) {
      showToast('Sign in with Google first to back up to Google Drive');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    setPendingUpload({
      filename: `${activeFirm.initials}_Complete_ERP_Reports_${stamp}.xlsx`,
      description: `All 8 business & GST report sheets (Sales, Purchase, Sales Return, Purchase Return, Stock, Expiry/Reorder, Outstanding, GST Summary) for ${activeFirm.name}.`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buildBlob: () => buildExcelWorkbookBlob(buildAllFirmSheets()),
    });
  };

  const requestDriveUploadJsonBackup = () => {
    if (!driveConnected) {
      showToast('Sign in with Google first to back up to Google Drive');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    setPendingUpload({
      filename: `MY_INVOICE_All_Firms_Backup_${stamp}.json`,
      description: `Full restorable JSON backup containing all isolated business firms, invoices, purchases, stock, ledgers, and compliance registers.`,
      mimeType: 'application/json',
      buildBlob: () =>
        new Blob([JSON.stringify(exportBackupPayload(), null, 2)], {
          type: 'application/json;charset=utf-8',
        }),
    });
  };

  const handleConfirmDriveUpload = async () => {
    if (!pendingUpload) return;
    setUploadingDrive(true);
    try {
      const uploaded = await uploadFileToGoogleDrive(
        pendingUpload.filename,
        pendingUpload.buildBlob(),
        pendingUpload.mimeType
      );
      recordBackupTimestamp();
      showToast(`Saved "${uploaded.name}" to Google Drive`);
      setPendingUpload(null);
      await refreshDriveFiles();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Drive upload failed';
      showToast(msg);
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('sign in')) {
        setDriveConnected(false);
        setDriveUser(null);
      }
    } finally {
      setUploadingDrive(false);
    }
  };

  const reportTabs: Array<{ id: ReportTab; label: string; count: number }> = [
    { id: 'sales', label: 'Sales Report', count: searchedSales.length },
    { id: 'purchase', label: 'Purchase Report', count: searchedPurchases.length },
    { id: 'sales-return', label: 'Sales Return', count: metrics.creditNotes.length },
    { id: 'purchase-return', label: 'Purchase Return', count: metrics.debitNotes.length },
    { id: 'stock', label: 'Stock Valuation', count: workspace.batches.length },
    {
      id: 'expiry-reorder',
      label: 'Expiry & Reorder',
      count: metrics.nearExpiry.length + metrics.lowStock.length,
    },
    {
      id: 'outstanding',
      label: 'Party Outstanding',
      count: workspace.customers.length + workspace.suppliers.length,
    },
  ];

  const moduleCards: Array<{
    screen: ScreenId;
    title: string;
    subtitle: string;
    icon: string;
    badge?: string;
  }> = [
    {
      screen: 'gst-report',
      title: 'GST Report',
      subtitle: 'GSTR-1, GSTR-3B ITC, Rate-Wise & HSN',
      icon: 'account_balance',
      badge: 'Dedicated',
    },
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
    ...(isPharmacy
      ? [
          {
            screen: 'drug-compliance' as ScreenId,
            title: 'Drug Schedule Compliance',
            subtitle: `${workspace.complianceRecords.length} H1 / H / X Logs`,
            icon: 'verified_user',
            badge: 'Inspector Ready',
          },
        ]
      : []),
    {
      screen: 'billing-docs',
      title: 'Billing & Dispatch Docs',
      subtitle: 'Tax, Quote, Challan, CN/DN, Letterhead',
      icon: 'assignment_return',
    },
    {
      screen: 'invoice-print-preview',
      title: 'Print Preview & Themes',
      subtitle: '32 Layouts · A4 / A5 Auto-Fit',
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
      subtitle: 'Live Camera & Bill OCR',
      icon: 'document_scanner',
    },
    {
      screen: 'medicine-master',
      title: `${itemLabel} Master`,
      subtitle: `${workspace.medicines.length} Active SKUs`,
      icon: isPharmacy ? 'medication' : 'inventory_2',
    },
    {
      screen: 'business-selection',
      title: '8-Firm Switcher',
      subtitle: `Active: ${activeFirm.name}`,
      icon: 'storefront',
    },
  ];

  const activeSheet = useMemo(
    () => getReportSheet(activeReport),
    [activeReport, workspace, metrics, searchedSales, searchedPurchases, itemLabel]
  );

  return (
    <LayoutShell
      title={t('Business Reports & Backups', 'व्यापार रिपोर्ट्स और बैकअप')}
      subtitle={`${activeFirm.name} · ${activeFirm.gstin || 'Unregistered'} · ${periodLabel}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        <button
          type="button"
          onClick={saveStateNow}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            save
          </span>
          <span>Save All</span>
        </button>
      }
    >
      <PullToRefresh onRefresh={handlePullRefresh}>
      <div className="flex flex-col gap-4">
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleRestoreJsonFile}
        className="hidden"
      />

      {/* TOP CONTROL HUB: (a) Quick Global Search + (b) Backup & Data Health Status Card */}
      <section className="flex flex-col gap-3">
        {/* (a) Quick Global Search Bar */}
        <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-2.5">
          <div className="relative flex items-center">
            <span
              className="material-symbols-outlined text-[22px] text-light-primary dark:text-dark-primary absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder={`Quick Global Search: Invoice, Bill, Customer, Supplier, Batch, ${itemLabel}...`}
              aria-label="Quick Global Search"
              className="w-full min-h-[50px] pl-11 pr-10 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14.5px] font-medium focus:outline-none focus:ring-2 focus:ring-light-primary/30"
            />
            {globalSearch && (
              <button
                type="button"
                onClick={() => setGlobalSearch('')}
                aria-label="Clear global search"
                className="absolute right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            )}
          </div>

          {globalSearchResults && (
            <div className="flex flex-col gap-2 pt-1 max-h-80 overflow-y-auto">
              <div className="flex items-center justify-between text-[11.5px] font-semibold text-light-on-surface-variant">
                <span>Instant Matches ({globalSearchResults.totalCount})</span>
                <span>Tap any result to open</span>
              </div>

              {globalSearchResults.totalCount === 0 && (
                <p className="text-center py-4 text-[13px] text-light-on-surface-variant">
                  No invoices, purchases, parties, batches, or {itemLabel.toLowerCase()}s matched "{globalSearch}".
                </p>
              )}

              {globalSearchResults.invoices.map((inv) => (
                <button
                  key={`gs-inv-${inv.id}`}
                  type="button"
                  onClick={() => setSelectedInvoiceForModal(inv)}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                      Sales Invoice
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{inv.customerName}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {inv.invoiceNo} · {inv.date}
                    </p>
                  </div>
                  <span className="font-headline text-[14px] font-bold text-light-primary dark:text-dark-primary shrink-0 tabular-nums">
                    {formatINR(inv.grandTotal)}
                  </span>
                </button>
              ))}

              {globalSearchResults.purchases.map((pur) => (
                <button
                  key={`gs-pur-${pur.id}`}
                  type="button"
                  onClick={() => setSelectedPurchaseForModal(pur)}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200">
                      Purchase Bill
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{pur.supplierName}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {pur.purchaseNo} · {pur.supplierInvNo || '-'} · {pur.date}
                    </p>
                  </div>
                  <span className="font-headline text-[14px] font-bold shrink-0 tabular-nums">
                    {formatINR(pur.netTotal)}
                  </span>
                </button>
              ))}

              {globalSearchResults.customers.map((c) => (
                <button
                  key={`gs-cust-${c.id}`}
                  type="button"
                  onClick={() => navigate('customer-ledger', { customerId: c.id })}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200">
                      Customer
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{c.name}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {c.phone || 'No phone'} · {c.gstin || 'URP'}
                    </p>
                  </div>
                  <span className="text-[12.5px] font-bold text-light-primary dark:text-dark-primary shrink-0 tabular-nums">
                    {formatINR(c.currentBalance, false)}
                  </span>
                </button>
              ))}

              {globalSearchResults.suppliers.map((s) => (
                <button
                  key={`gs-sup-${s.id}`}
                  type="button"
                  onClick={() => navigate('supplier-ledger', { supplierId: s.id })}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                      Supplier
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{s.name}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {s.phone || 'No phone'} · {s.gstin || 'URP'}
                    </p>
                  </div>
                  <span className="text-[12.5px] font-bold shrink-0 tabular-nums">
                    {formatINR(s.currentBalance, false)}
                  </span>
                </button>
              ))}

              {globalSearchResults.batches.map((b) => (
                <button
                  key={`gs-batch-${b.id}`}
                  type="button"
                  onClick={() => navigate('batch-stock')}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200">
                      Batch Stock
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{b.medicineName}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      Batch: {b.batchNo} · Exp: {b.expiry}
                    </p>
                  </div>
                  <span className="text-[12.5px] font-bold text-light-secondary shrink-0">
                    Avail: {b.avail}
                  </span>
                </button>
              ))}

              {globalSearchResults.medicines.map((m) => (
                <button
                  key={`gs-med-${m.id}`}
                  type="button"
                  onClick={() => navigate('medicine-master')}
                  className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container hover:border-light-primary border border-transparent flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-200">
                      {itemLabel} Master
                    </span>
                    <p className="text-[13.5px] font-bold truncate mt-0.5">{m.name}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {m.manufacturer || '-'} · HSN: {m.hsn || '-'}
                    </p>
                  </div>
                  <span className="text-[12px] font-semibold text-light-on-surface-variant shrink-0">
                    GST {m.gstPercent}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* (b) Backup & Data Health Status Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-br from-light-surface-container-lowest to-light-secondary-container/35 dark:from-dark-surface-container-low dark:to-dark-secondary-container/25 border border-light-primary/25 dark:border-dark-primary/30 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                verified_user
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  Backup &amp; Data Health
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-light-primary/12 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary text-[11px] font-bold">
                  {periodLabel}
                </span>
              </div>
              <p className="text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                Last Backup:{' '}
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  {lastBackupAt || 'Not backed up yet'}
                </strong>
              </p>
              <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5 tabular-nums">
                {totalSavedRecordsCount} saved records · Auto-saved {lastSavedAt} · Net GST {formatINR(metrics.netPayable, false)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadJsonBackup();
            }}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13.5px] font-bold inline-flex items-center justify-center gap-2 shadow-sm shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              backup
            </span>
            <span>Quick Backup</span>
          </button>
        </div>

        {/* (c) Cloud Account & Real-Time Firestore Sync Card */}
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm text-white ${
                !cloudUser
                  ? 'bg-slate-600'
                  : cloudSyncState === 'error'
                    ? 'bg-rose-600'
                    : cloudSyncState === 'offline-pending' || !isOnline
                      ? 'bg-amber-600'
                      : cloudSyncState === 'syncing'
                        ? 'bg-blue-600'
                        : 'bg-light-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[23px]" aria-hidden="true">
                {!cloudUser
                  ? 'cloud_off'
                  : cloudSyncState === 'error'
                    ? 'cloud_alert'
                    : cloudSyncState === 'offline-pending' || !isOnline
                      ? 'cloud_queue'
                      : cloudSyncState === 'syncing'
                        ? 'sync'
                        : 'cloud_done'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-headline text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  {cloudUser ? 'Cloud Account' : 'Offline / Local Mode'}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    !cloudUser
                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      : cloudSyncState === 'error'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-200'
                        : cloudSyncState === 'offline-pending' || !isOnline
                          ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                          : cloudSyncState === 'syncing'
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200'
                  }`}
                >
                  {!cloudUser
                    ? 'Local Only'
                    : cloudSyncState === 'error'
                      ? 'Sync Issue'
                      : cloudSyncState === 'offline-pending' || !isOnline
                        ? 'Offline · Auto-Sync Queued'
                        : cloudSyncState === 'syncing'
                          ? 'Syncing...'
                          : 'Synced to Cloud'}
                </span>
              </div>

              {cloudUser ? (
                <>
                  <p className="text-[12.5px] font-semibold text-light-primary dark:text-dark-primary truncate mt-0.5">
                    {cloudUser.email}
                  </p>
                  <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    {cloudSyncError
                      ? cloudSyncError
                      : lastCloudSyncAt
                        ? `All 8 firms synced across Android & Desktop · Last synced ${lastCloudSyncAt}`
                        : 'All 8 firms automatically synced across your devices'}
                  </p>
                </>
              ) : (
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Sign in with Email &amp; Password to sync all 8 firms, invoices, purchases, and batch stock across Android &amp; Desktop.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cloudUser ? (
              <>
                <button
                  type="button"
                  disabled={cloudSyncState === 'syncing'}
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    void syncCloudNow();
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    sync
                  </span>
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  disabled={loggingOutCloud}
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    void handleCloudLogout();
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl border border-light-error/40 text-light-error hover:bg-light-error-container/30 text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    logout
                  </span>
                  <span>{loggingOutCloud ? 'Signing out...' : 'Logout'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  openAuthPrompt();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-light-primary hover:opacity-95 text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  cloud_upload
                </span>
                <span>Sign In / Cloud Sync</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Firm-Level Multi-User Access (Owner / Editor / Viewer) */}
      <TeamAccessSection />

      {/* Hidden Dynamic Super Admin Console (Rendered strictly for Root Master Admin only) */}
      <SuperAdminConsole />

      {/* Collapsible Section 1: All ERP Modules (Compact 2-Column Mobile Grid: 1-2, 1-2) */}
      <section className="rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('modules')}
          aria-expanded={sectionsOpen.modules}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-light-primary/10 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                grid_view
              </span>
            </span>
            <div className="min-w-0">
              <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                All ERP Modules ({moduleCards.length})
              </h2>
              <p className="text-[11.5px] text-light-on-surface-variant truncate">
                Ledgers, Compliance, Print Themes, Column Manager &amp; Masters
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-bold text-light-primary dark:text-dark-primary shrink-0">
            <span>{sectionsOpen.modules ? 'Hide' : 'Show'}</span>
            <span
              className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                sectionsOpen.modules ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              expand_more
            </span>
          </span>
        </button>

        <div className="accordion-grid" data-open={sectionsOpen.modules ? 'true' : 'false'}>
          <div className="accordion-inner">
            <div className="p-3.5 pt-1 grid grid-cols-2 lg:grid-cols-3 gap-2.5">
              {moduleCards.map((mod) => (
                <button
                  key={mod.screen}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    navigate(mod.screen);
                  }}
                  className="p-3 rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary transition-colors text-left flex flex-col gap-2 min-h-[96px]"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="w-9 h-9 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0 shadow-xs">
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        {mod.icon}
                      </span>
                    </div>
                    {mod.badge && (
                      <span className="px-1.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[9.5px] font-bold shrink-0">
                        {mod.badge}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-body text-[13.5px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface truncate">
                      {mod.title}
                    </p>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
                      {mod.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Section 2: GST Report & Tax Filings */}
      <section className="rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-primary/25 dark:border-dark-primary/35 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('gst')}
          aria-expanded={sectionsOpen.gst}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                GST Report &amp; Tax Filings
              </h2>
              <p className="text-[11.5px] text-light-on-surface-variant truncate">
                Net Payable: {formatINR(metrics.netPayable, false)} · GSTR-1, GSTR-3B &amp; HSN
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-bold text-light-primary dark:text-dark-primary shrink-0">
            <span>{sectionsOpen.gst ? 'Hide' : 'Show'}</span>
            <span
              className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                sectionsOpen.gst ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              expand_more
            </span>
          </span>
        </button>

        <div className="accordion-grid" data-open={sectionsOpen.gst ? 'true' : 'false'}>
          <div className="accordion-inner">
            <div className="px-4 pb-4 pt-1 flex flex-wrap items-center justify-between gap-3">
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Outward Tax {formatINR(metrics.outwardGst, false)} − Input ITC {formatINR(metrics.inputCredit, false)} · Stock Valuation {formatLakhs(metrics.stockValuation)}
              </p>
              <button
                type="button"
                onClick={() => navigate('gst-report')}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-md font-semibold shadow-sm"
              >
                <span>Open Full GST Report</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Section 2B: Dedicated Compliance / Business Audit Hub Card (Matches GST Card Style with 2x2 Grid) */}
      <section className="rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-primary/25 dark:border-dark-primary/35 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('compliance')}
          aria-expanded={sectionsOpen.compliance}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-secondary text-light-on-secondary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                {isPharmacy ? 'verified_user' : 'analytics'}
              </span>
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                {isPharmacy ? 'Drug Inspector & Schedule Report' : 'Business & Stock Audit Hub'}
              </h2>
              <p className="text-[11.5px] text-light-on-surface-variant truncate">
                {isPharmacy
                  ? `Schedule H/H1, Schedule X, Expiry Audit & DI Traceability (${businessAuditData.complianceCount} logs)`
                  : `Item Sales, Low/Dead Stock, Party Dues & Profit Margins`}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-bold text-light-primary dark:text-dark-primary shrink-0">
            <span>{sectionsOpen.compliance ? 'Hide' : 'Show'}</span>
            <span
              className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                sectionsOpen.compliance ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              expand_more
            </span>
          </span>
        </button>

        <div className="accordion-grid" data-open={sectionsOpen.compliance ? 'true' : 'false'}>
          <div className="accordion-inner">
            <div className="p-3.5 pt-1 grid grid-cols-2 gap-2.5">
              {isPharmacy ? (
                <>
                  <button
                    type="button"
                    onClick={() => openPharmacyComplianceTab('H_H1')}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        medication
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Schedule H &amp; H1 Register
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      Prescription &amp; DL audit
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPharmacyComplianceTab('X')}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        gpp_maybe
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Schedule X Register
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      Restricted narcotic drugs
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPharmacyComplianceTab('batch-expiry')}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        event_busy
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Batch &amp; Expiry Audit Report
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      Expired &amp; near-expiry stock
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPharmacyComplianceTab('traceability')}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        fact_check
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      DI Purchase-to-Sales Traceability Log
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      End-to-end batch trail
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setActiveAuditReport('item-sales');
                    }}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-primary/12 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        bar_chart
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Item-wise Sales Summary
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      {businessAuditData.itemSalesRows.length} active items
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setActiveAuditReport('low-dead-stock');
                    }}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        inventory
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Low &amp; Dead Stock Report
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      {businessAuditData.lowDeadStockRows.length} items flagged
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setActiveAuditReport('party-dues');
                    }}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        account_balance_wallet
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Party Outstanding Dues
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      {businessAuditData.partyDuesRows.length} open balances
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      setActiveAuditReport('profit-margin');
                    }}
                    className="p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-left flex flex-col gap-1.5 min-h-[86px] transition-colors"
                  >
                    <span className="w-8 h-8 rounded-lg bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        trending_up
                      </span>
                    </span>
                    <span className="text-[13px] font-bold leading-snug text-light-on-surface dark:text-dark-on-surface">
                      Profit &amp; Margin Audit
                    </span>
                    <span className="text-[10.5px] text-light-on-surface-variant">
                      Estimated gross margins
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Section 3: Central Register & Business Reports (Default Collapsed with Smart Filters) */}
      <section className="rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('reports')}
          aria-expanded={sectionsOpen.reports}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                assessment
              </span>
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Sales, Purchase &amp; Business Reports
              </h2>
              <p className="text-[11.5px] text-light-on-surface-variant truncate">
                {filteredSales.length} sales · {filteredPurchases.length} purchases · Smart Party, Bill &amp; Date Filters
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-light-primary text-light-on-primary text-[12px] font-bold shrink-0 shadow-xs">
            <span>{sectionsOpen.reports ? 'Hide Reports' : 'Show Reports'}</span>
            <span
              className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                sectionsOpen.reports ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              expand_more
            </span>
          </span>
        </button>

        <div className="accordion-grid" data-open={sectionsOpen.reports ? 'true' : 'false'}>
          <div className="accordion-inner">
            <div className="p-4 pt-1 flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    handleExportCurrentPDF();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-sm font-semibold shadow-sm"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    picture_as_pdf
                  </span>
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    handleShareCurrentPDF();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    share
                  </span>
                  <span>Share</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    handleExportCurrentExcel();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-primary-container text-light-on-primary text-label-sm font-semibold"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    table_view
                  </span>
                  <span>Excel</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    handleExportCurrentCSV();
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-label-sm font-medium hover:bg-light-surface-container"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    download
                  </span>
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={requestDriveUploadCurrentReport}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-sm font-semibold"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    cloud_upload
                  </span>
                  <span>Drive</span>
                </button>
              </div>

              {/* Financial Year Selector Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                      calendar_month
                    </span>
                    FY:
                  </span>
                  <select
                    aria-label="Filter Business Reports by Financial Year"
                    value={activeFy}
                    onChange={(e) => {
                      if (e.target.value === '__ADD_CUSTOM_FY__') {
                        setShowManualFy(true);
                        return;
                      }
                      setActiveFy(e.target.value);
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px] font-semibold"
                  >
                    <option value="ALL">All Financial Years</option>
                    {availableFys.map((fy) => (
                      <option key={fy} value={fy}>
                        {fy}
                      </option>
                    ))}
                    <option value="__ADD_CUSTOM_FY__">+ Add Custom Financial Year...</option>
                  </select>
                  {!showManualFy ? (
                    <button
                      type="button"
                      onClick={() => setShowManualFy(true)}
                      className="min-h-[42px] px-3 py-2 rounded-xl border border-dashed border-light-primary/60 text-label-sm font-semibold text-light-primary dark:text-dark-primary"
                    >
                      + Custom FY
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={manualFyInput}
                        onChange={(e) => setManualFyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveManualFy();
                        }}
                        placeholder="e.g. 2028-29"
                        className="w-32 min-h-[42px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveManualFy}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-sm font-semibold"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowManualFy(false)}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-light-outline-variant text-label-sm text-light-on-surface-variant"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Report Selector Tabs */}
              <div
                role="tablist"
                aria-label="Business Reports"
                className="flex gap-2 overflow-x-auto pb-1"
              >
                {reportTabs.map((rt) => {
                  const selected = activeReport === rt.id;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => switchReportTab(rt.id)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl text-label-md font-semibold whitespace-nowrap border transition-all inline-flex items-center gap-2 ${
                        selected
                          ? 'bg-light-primary text-light-on-primary border-light-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                          : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/50'
                      }`}
                    >
                      <span>{rt.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          selected
                            ? 'bg-white/20 text-white'
                            : 'bg-light-surface-container-highest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface'
                        }`}
                      >
                        {rt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Smart Filter Bar for Sales Report */}
              {activeReport === 'sales' && (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 flex flex-col gap-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      aria-label="Customer-wise Sales Filter"
                      value={salesCustomerFilter}
                      onChange={(e) => setSalesCustomerFilter(e.target.value)}
                      className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px] font-medium"
                    >
                      <option value="">All Customers ({distinctCustomers.length})</option>
                      {distinctCustomers.map((cName) => (
                        <option key={cName} value={cName}>
                          {cName}
                        </option>
                      ))}
                    </select>

                    <div className="relative">
                      <span className="material-symbols-outlined text-[19px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                        receipt_long
                      </span>
                      <input
                        type="text"
                        value={salesQuery}
                        onChange={(e) => setSalesQuery(e.target.value)}
                        placeholder="Invoice No / Item..."
                        className="w-full min-h-[46px] pl-9 pr-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Date Period Sales Filter"
                        value={salesDatePreset}
                        onChange={(e) => setSalesDatePreset(e.target.value as ReportDatePreset)}
                        className="flex-1 min-h-[46px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px] font-medium"
                      >
                        <option value="all">Date: All</option>
                        <option value="today">Today</option>
                        <option value="week">This Week (7 Days)</option>
                        <option value="month">This Month</option>
                        <option value="custom">Custom Date Range</option>
                      </select>
                      {(salesQuery || salesCustomerFilter || salesDatePreset !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setSalesQuery('');
                            setSalesCustomerFilter('');
                            setSalesDatePreset('all');
                          }}
                          className="min-h-[46px] px-3 rounded-xl border border-light-outline-variant text-label-sm text-light-error font-bold shrink-0"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {salesDatePreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-light-on-surface-variant">From Date</span>
                        <input
                          type="date"
                          value={salesFromDate}
                          onChange={(e) => setSalesFromDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13px]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-light-on-surface-variant">To Date</span>
                        <input
                          type="date"
                          value={salesToDate}
                          onChange={(e) => setSalesToDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Smart Filter Bar for Purchase Report */}
              {activeReport === 'purchase' && (
                <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 flex flex-col gap-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      aria-label="Supplier-wise Purchase Filter"
                      value={purchaseSupplierFilter}
                      onChange={(e) => setPurchaseSupplierFilter(e.target.value)}
                      className="w-full min-h-[46px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px] font-medium"
                    >
                      <option value="">All Suppliers ({distinctSuppliers.length})</option>
                      {distinctSuppliers.map((sName) => (
                        <option key={sName} value={sName}>
                          {sName}
                        </option>
                      ))}
                    </select>

                    <div className="relative">
                      <span className="material-symbols-outlined text-[19px] text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                        search
                      </span>
                      <input
                        type="text"
                        value={purchaseQuery}
                        onChange={(e) => setPurchaseQuery(e.target.value)}
                        placeholder="Bill No / Supplier Inv..."
                        className="w-full min-h-[46px] pl-9 pr-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Date Period Purchase Filter"
                        value={purchaseDatePreset}
                        onChange={(e) => setPurchaseDatePreset(e.target.value as ReportDatePreset)}
                        className="flex-1 min-h-[46px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13.5px] font-medium"
                      >
                        <option value="all">Date: All</option>
                        <option value="today">Today</option>
                        <option value="week">This Week (7 Days)</option>
                        <option value="month">This Month</option>
                        <option value="custom">Custom Date Range</option>
                      </select>
                      {(purchaseQuery || purchaseSupplierFilter || purchaseDatePreset !== 'all') && (
                        <button
                          type="button"
                          onClick={() => {
                            setPurchaseQuery('');
                            setPurchaseSupplierFilter('');
                            setPurchaseDatePreset('all');
                          }}
                          className="min-h-[46px] px-3 rounded-xl border border-light-outline-variant text-label-sm text-light-error font-bold shrink-0"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  {purchaseDatePreset === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-light-on-surface-variant">From Date</span>
                        <input
                          type="date"
                          value={purchaseFromDate}
                          onChange={(e) => setPurchaseFromDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13px]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold text-light-on-surface-variant">To Date</span>
                        <input
                          type="date"
                          value={purchaseToDate}
                          onChange={(e) => setPurchaseToDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[13px]"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Skeleton Shimmer Loading State when switching report tabs or pulling to refresh */}
              {tabShimmer && (
                <div className="flex flex-col gap-2.5" aria-busy="true">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="h-20 rounded-xl animate-shimmer" />
                  ))}
                </div>
              )}

              {!tabShimmer && (
                <>

        {/* Summary KPI Bar for Selected Report */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-body-sm tabular-nums">
          <span className="font-semibold text-light-primary dark:text-dark-primary">
            {activeSheet.name} · {activeFirm.name}
            {(activeReport === 'sales' || activeReport === 'purchase') && (
              <span className="ml-2 text-[11px] font-normal text-light-secondary dark:text-dark-secondary">
                (Tap any entry to inspect &amp; re-generate PDF)
              </span>
            )}
          </span>
          <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
            {activeReport === 'sales' && `Matching Sales: ${formatINR(searchedSalesTotals.totalSales)} (GST: ${formatINR(searchedSalesTotals.gst)})`}
            {activeReport === 'purchase' && `Matching Purchase: ${formatINR(searchedPurchaseTotals.totalPurchase)} (ITC: ${formatINR(searchedPurchaseTotals.itc)})`}
            {activeReport === 'sales-return' && `Total Credit Notes: ${formatINR(metrics.salesReturnsTotal)}`}
            {activeReport === 'purchase-return' && `Total Debit Notes: ${formatINR(metrics.purchaseReturnsTotal)}`}
            {activeReport === 'stock' && `Total Stock Value: ${formatINR(metrics.stockValuation)}`}
            {activeReport === 'expiry-reorder' && `${metrics.nearExpiry.length} Expiry Alerts · ${metrics.lowStock.length} Low Stock SKUs`}
            {activeReport === 'outstanding' && `Receivables: ${formatINR(metrics.receivables, false)} · Payables: ${formatINR(metrics.payables, false)}`}
          </span>
        </div>

        {/* Mobile-First Spacious Summary Cards (shown on phones) */}
        <div className="md:hidden flex flex-col gap-2.5 tabular-nums">
          {activeSheet.rows.map((row, rIdx) => {
            const isClickable = activeReport === 'sales' || activeReport === 'purchase';
            const handleCardClick = () => {
              if (activeReport === 'sales') {
                const inv = searchedSales[rIdx];
                if (inv) setSelectedInvoiceForModal(inv);
              } else if (activeReport === 'purchase') {
                const pur = searchedPurchases[rIdx];
                if (pur) setSelectedPurchaseForModal(pur);
              }
            };
            const formatCell = (cell: string | number, cIdx: number) => {
              const h = (activeSheet.headers[cIdx] || '').toLowerCase();
              if (
                typeof cell === 'number' &&
                (h.includes('total') ||
                  h.includes('amount') ||
                  h.includes('value') ||
                  h.includes('balance') ||
                  h.includes('gst') ||
                  h.includes('tax') ||
                  h.includes('rate') ||
                  h.includes('ptr') ||
                  h.includes('mrp') ||
                  h.includes('discount') ||
                  h.includes('credit') ||
                  h.includes('debit') ||
                  h.includes('valuation'))
              ) {
                return formatINR(cell);
              }
              return String(cell ?? '—');
            };
            const primaryTitle = formatCell(row[0], 0);
            const secondarySubtitle = row.length > 2 ? `${formatCell(row[2], 2)} · ${formatCell(row[1], 1)}` : formatCell(row[1], 1);
            const lastIdx = row.length - 1;
            const highlightVal = formatCell(row[lastIdx], lastIdx);
            const highlightLabel = activeSheet.headers[lastIdx] || 'Value';

            return (
              <div
                key={rIdx}
                onClick={isClickable ? handleCardClick : undefined}
                className={`p-3.5 rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container/60 flex flex-col gap-2.5 ${
                  isClickable ? 'active:scale-[0.99] cursor-pointer hover:border-light-primary' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[13px] font-bold text-light-primary dark:text-dark-primary truncate">
                      {primaryTitle}
                    </p>
                    <p className="text-[13px] font-medium text-light-on-surface dark:text-dark-on-surface truncate">
                      {secondarySubtitle}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wide text-light-on-surface-variant">
                      {highlightLabel}
                    </span>
                    <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                      {highlightVal}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 text-[12px]">
                  {row.slice(3, Math.min(row.length - 1, 9)).map((cell, offset) => {
                    const actualIdx = offset + 3;
                    return (
                      <div key={actualIdx} className="min-w-0">
                        <span className="block text-[10px] text-light-on-surface-variant truncate">
                          {activeSheet.headers[actualIdx]}
                        </span>
                        <span className="font-medium text-light-on-surface dark:text-dark-on-surface truncate block">
                          {formatCell(cell, actualIdx)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {isClickable && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCardClick();
                      }}
                      className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        picture_as_pdf
                      </span>
                      <span>Inspect &amp; PDF</span>
                    </button>
                    {activeReport === 'sales' && searchedSales[rIdx] && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const inv = searchedSales[rIdx];
                          createChallanFromInvoice(inv, {
                            date: inv.date,
                            vehicleNo: 'Local Dispatch',
                            receiverName: inv.customerName,
                          });
                        }}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-[#0F766E] text-white text-label-sm font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                          local_shipping
                        </span>
                        <span>Challan</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {activeSheet.rows.length === 0 && (
            <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
              No matching records in {activeSheet.name} for {activeFirm.name}.
            </div>
          )}
        </div>

        {/* Active Report Table (Desktop / Tablet & Print) */}
        <div className="hidden md:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant">
          <table className="w-full text-left border-collapse text-body-sm tabular-nums">
            <thead className="bg-light-primary text-light-on-primary">
              <tr>
                {activeSheet.headers.map((h) => (
                  <th key={h} className="px-3.5 py-3 whitespace-nowrap text-label-sm font-semibold">
                    {h}
                  </th>
                ))}
                {(activeReport === 'sales' || activeReport === 'purchase') && (
                  <th className="px-3.5 py-3 whitespace-nowrap text-label-sm font-semibold text-right">
                    Open / PDF
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {activeSheet.rows.map((row, rIdx) => {
                const isClickable = activeReport === 'sales' || activeReport === 'purchase';
                const handleRowClick = () => {
                  if (activeReport === 'sales') {
                    const inv = searchedSales[rIdx];
                    if (inv) setSelectedInvoiceForModal(inv);
                  } else if (activeReport === 'purchase') {
                    const pur = searchedPurchases[rIdx];
                    if (pur) setSelectedPurchaseForModal(pur);
                  }
                };
                return (
                  <tr
                    key={rIdx}
                    onClick={isClickable ? handleRowClick : undefined}
                    className={`${
                      isClickable
                        ? 'cursor-pointer hover:bg-light-secondary-container/30 dark:hover:bg-dark-secondary-container/25'
                        : 'hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container'
                    }`}
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 whitespace-nowrap ${
                          isClickable && cIdx === 0
                            ? 'font-mono font-semibold text-light-primary dark:text-dark-primary underline'
                            : ''
                        }`}
                      >
                        {typeof cell === 'number' &&
                        (activeSheet.headers[cIdx]?.toLowerCase().includes('total') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('amount') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('value') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('balance') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('gst') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('tax') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('rate') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('ptr') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('mrp') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('discount') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('credit') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('debit') ||
                          activeSheet.headers[cIdx]?.toLowerCase().includes('valuation'))
                          ? formatINR(cell)
                          : cell}
                      </td>
                    ))}
                    {isClickable && (
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRowClick();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-[12px] font-semibold"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            picture_as_pdf
                          </span>
                          <span>View / PDF</span>
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {activeSheet.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={activeSheet.headers.length + (activeReport === 'sales' || activeReport === 'purchase' ? 1 : 0)}
                    className="px-4 py-8 text-center text-light-on-surface-variant"
                  >
                    No matching records in {activeSheet.name} for {activeFirm.name}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible Section 4: Universal Save, Export & Google Drive Cloud Backup Hub */}
      <section className="rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('backup')}
          aria-expanded={sectionsOpen.backup}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container/60"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-light-primary/10 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                cloud_done
              </span>
            </div>
            <div className="min-w-0">
              <h2 className="font-headline text-[15.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Export, Restore &amp; Google Drive Backup
              </h2>
              <p className="text-[11.5px] text-light-on-surface-variant truncate">
                Full Firm Excel (.xlsx) · JSON Backup/Restore · Google Drive Sync
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[11.5px] font-bold text-light-primary dark:text-dark-primary shrink-0">
            <span>{sectionsOpen.backup ? 'Hide' : 'Show'}</span>
            <span
              className={`material-symbols-outlined text-[18px] transition-transform duration-200 ${
                sectionsOpen.backup ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              expand_more
            </span>
          </span>
        </button>

        <div className="accordion-grid" data-open={sectionsOpen.backup ? 'true' : 'false'}>
          <div className="accordion-inner">
            <div className="p-4 pt-1 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Auto-saved locally ({lastSavedAt}). Export multi-sheet Excel workbooks or back up to Google Drive.
                </p>
                <button
                  type="button"
                  onClick={saveStateNow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    check_circle
                  </span>
                  <span>Save Data Now</span>
                </button>
              </div>

        {/* Local Export / Backup Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleExportFullFirmExcel}
            className="p-3 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary text-left flex items-center gap-2.5"
          >
            <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
              table_view
            </span>
            <div className="min-w-0">
              <p className="text-label-md font-semibold truncate">Full Firm Excel (.xlsx)</p>
              <p className="text-[11px] text-light-on-surface-variant truncate">
                All 8 reports in one workbook
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={handleDownloadJsonBackup}
            className="p-3 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary text-left flex items-center gap-2.5"
          >
            <span className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              download_for_offline
            </span>
            <div className="min-w-0">
              <p className="text-label-md font-semibold truncate">Download JSON Backup</p>
              <p className="text-[11px] text-light-on-surface-variant truncate">
                All 8 isolated firms snapshot
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="p-3 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary text-left flex items-center gap-2.5"
          >
            <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
              restore
            </span>
            <div className="min-w-0">
              <p className="text-label-md font-semibold truncate">Restore JSON Backup</p>
              <p className="text-[11px] text-light-on-surface-variant truncate">
                Import saved backup file
              </p>
            </div>
          </button>
        </div>

        {/* Google Drive Backup Card */}
        <div className="p-3.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
                add_to_drive
              </span>
              <div>
                <p className="text-label-md font-semibold">Google Drive Cloud Backup</p>
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {driveConnected && driveUser
                    ? `Connected as ${driveUser.email || driveUser.displayName}`
                    : 'Sign in with Google to save Excel reports & backups directly to your Google Drive'}
                </p>
              </div>
            </div>

            {driveConnected ? (
              <button
                type="button"
                onClick={handleDriveSignOut}
                className="px-3 py-1.5 rounded-md border border-light-outline-variant text-label-sm text-light-error"
              >
                Disconnect Drive
              </button>
            ) : (
              <GoogleSignInButton onClick={handleDriveSignIn} loading={signingIn} />
            )}
          </div>

          {driveConnected && (
            <>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={requestDriveUploadFullExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-light-primary text-light-on-primary text-label-sm font-medium"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    cloud_upload
                  </span>
                  <span>Save Full Firm Excel (.xlsx) to Drive</span>
                </button>
                <button
                  type="button"
                  onClick={requestDriveUploadJsonBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-light-secondary text-light-on-secondary text-label-sm font-medium"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    backup
                  </span>
                  <span>Back Up All 8 Firms (.json) to Drive</span>
                </button>
              </div>

              {driveFiles.length > 0 && (
                <div className="pt-2 border-t border-light-outline-variant/70 dark:border-dark-outline-variant/70">
                  <p className="text-[11px] font-semibold text-light-on-surface-variant mb-1.5">
                    Recent Backups Saved by MY INVOICE
                  </p>
                  <ul className="flex flex-col gap-1">
                    {driveFiles.slice(0, 5).map((f) => (
                      <li
                        key={f.id}
                        className="flex items-center justify-between gap-2 text-body-sm py-1 px-2 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-low"
                      >
                        <span className="font-mono text-[11px] truncate">{f.name}</span>
                        {f.modifiedTime && (
                          <span className="text-[10px] text-light-on-surface-variant shrink-0">
                            {new Date(f.modifiedTime).toLocaleDateString('en-IN')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
            </div>
          </div>
        </div>
      </section>

      </div>
      </PullToRefresh>

      <DriveUploadConfirmModal
        pending={pendingUpload}
        uploading={uploadingDrive}
        onCancel={() => setPendingUpload(null)}
        onConfirm={handleConfirmDriveUpload}
      />

      {/* Sales Invoice Detail & Re-Generate PDF Modal */}
      <Modal
        open={Boolean(selectedInvoiceForModal)}
        title={selectedInvoiceForModal ? `Tax Invoice · ${selectedInvoiceForModal.invoiceNo}` : 'Invoice Detail'}
        onClose={() => setSelectedInvoiceForModal(null)}
        maxWidthClass="max-w-3xl"
      >
        {selectedInvoiceForModal && (
          <div className="flex flex-col gap-3 tabular-nums">
            <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-start justify-between gap-2 text-body-sm">
              <div>
                <p className="font-headline text-title-sm text-light-primary dark:text-dark-primary">
                  {selectedInvoiceForModal.customerName}
                </p>
                <p className="font-mono text-[11px] text-light-on-surface-variant">
                  GSTIN: {selectedInvoiceForModal.customerGstin || 'URP'}
                  {isPharmacy && selectedInvoiceForModal.customerDl
                    ? ` · DL: ${selectedInvoiceForModal.customerDl}`
                    : ''}
                </p>
                {(selectedInvoiceForModal.customerPhone || selectedInvoiceForModal.customerEmail) && (
                  <p className="text-[11px] text-light-on-surface-variant">
                    {[selectedInvoiceForModal.customerPhone, selectedInvoiceForModal.customerEmail]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <div className="text-right text-[11px]">
                <p className="font-semibold">
                  Date: {selectedInvoiceForModal.date} · {selectedInvoiceForModal.fy || activeFirm.fy}
                </p>
                <p className="text-light-on-surface-variant">
                  {selectedInvoiceForModal.paymentMode} ·{' '}
                  {selectedInvoiceForModal.taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}
                </p>
              </div>
            </div>

            <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">{itemNameLabel}</th>
                    {isPharmacy && (
                      <>
                        <th className="px-2.5 py-2">Batch</th>
                        <th className="px-2.5 py-2">Exp</th>
                      </>
                    )}
                    <th className="px-2.5 py-2 text-right">Qty</th>
                    <th className="px-2.5 py-2 text-right">Rate</th>
                    <th className="px-2.5 py-2 text-right">GST%</th>
                    <th className="px-2.5 py-2 text-right">GST Amt</th>
                    <th className="px-2.5 py-2 text-right">Gross Amt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {selectedInvoiceForModal.items.map((item, idx) => {
                    const base = item.qty * item.rate;
                    const afterGen = base * (1 - (item.genDiscPercent || 0) / 100);
                    const splPct = Math.max(0, item.splDiscPercent || 0);
                    const afterDisc = splPct > 0 ? afterGen * (1 - splPct / 100) : afterGen;
                    const taxable =
                      selectedInvoiceForModal.taxMode === 'incl'
                        ? afterDisc / (1 + (item.gstPercent || 0) / 100)
                        : afterDisc;
                    const gstAmt =
                      selectedInvoiceForModal.taxMode === 'incl'
                        ? afterDisc - taxable
                        : afterDisc * ((item.gstPercent || 0) / 100);
                    const grossAmt =
                      selectedInvoiceForModal.taxMode === 'incl' ? afterDisc : afterDisc + gstAmt;
                    return (
                      <tr key={item.id}>
                        <td className="px-2.5 py-1.5">{idx + 1}</td>
                        <td className="px-2.5 py-1.5 font-medium">{item.medicineName}</td>
                        {isPharmacy && (
                          <>
                            <td className="px-2.5 py-1.5 font-mono text-[11px]">{item.batchNo || '-'}</td>
                            <td className="px-2.5 py-1.5 text-[11px]">{item.expiry || '-'}</td>
                          </>
                        )}
                        <td className="px-2.5 py-1.5 text-right">
                          {item.qty}
                          {item.freeQty > 0 ? `+${item.freeQty}` : ''}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{formatINR(item.rate)}</td>
                        <td className="px-2.5 py-1.5 text-right">{item.gstPercent}%</td>
                        <td className="px-2.5 py-1.5 text-right text-light-secondary">
                          {formatINR(gstAmt)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-semibold">
                          {formatINR(grossAmt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <div className="flex flex-wrap gap-4">
                {(selectedInvoiceForModal.genDiscountAmt || 0) > 0 && (
                  <span className="text-light-secondary">
                    Gen Disc: <strong>-{formatINR(selectedInvoiceForModal.genDiscountAmt)}</strong>
                  </span>
                )}
                {(selectedInvoiceForModal.splDiscountAmt || 0) > 0 && (
                  <span className="text-light-secondary">
                    Special Disc: <strong>-{formatINR(selectedInvoiceForModal.splDiscountAmt)}</strong>
                  </span>
                )}
                <span>
                  Taxable: <strong>{formatINR(selectedInvoiceForModal.taxableValue)}</strong>
                </span>
                <span>
                  Total GST:{' '}
                  <strong>
                    {formatINR(
                      selectedInvoiceForModal.cgstAmt +
                        selectedInvoiceForModal.sgstAmt +
                        selectedInvoiceForModal.igstAmt
                    )}
                  </strong>
                </span>
              </div>
              <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                Grand Total: {formatINR(selectedInvoiceForModal.grandTotal)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleDownloadInvoiceModalPDF(selectedInvoiceForModal)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  picture_as_pdf
                </span>
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const inv = selectedInvoiceForModal;
                  setSelectedInvoiceForModal(null);
                  createChallanFromInvoice(inv, {
                    date: inv.date,
                    vehicleNo: 'Local Dispatch',
                    receiverName: inv.customerName,
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-[#0F766E] text-white text-label-md font-bold"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  local_shipping
                </span>
                <span>Delivery Challan</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareInvoiceModalPDF(selectedInvoiceForModal)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  share
                </span>
                <span>Share PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = selectedInvoiceForModal.id;
                  setSelectedInvoiceForModal(null);
                  setConfirmDeleteInvId(null);
                  navigate('invoice-print-preview', { invoiceId: id });
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2.5 px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  print
                </span>
                <span>Print Preview</span>
              </button>
            </div>

            {(canCreateOrEdit || canDeleteRecords) && (
              <div
                className={`grid ${canCreateOrEdit && canDeleteRecords ? 'grid-cols-2' : 'grid-cols-1'} gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60`}
              >
                {canCreateOrEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedInvoiceForModal.id;
                      setSelectedInvoiceForModal(null);
                      setConfirmDeleteInvId(null);
                      navigate('sales-invoice', { editInvoiceId: id });
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-md font-semibold"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      edit
                    </span>
                    <span>Edit Invoice</span>
                  </button>
                )}
                {canDeleteRecords &&
                  (confirmDeleteInvId === selectedInvoiceForModal.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedInvoiceForModal.id;
                        deleteSalesInvoice(id);
                        setConfirmDeleteInvId(null);
                        setSelectedInvoiceForModal(null);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-red-600 text-white text-label-md font-bold"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete_forever
                      </span>
                      <span>Confirm Delete &amp; Restore Stock</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteInvId(selectedInvoiceForModal.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 text-label-md font-semibold"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                      <span>Delete Invoice</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Purchase Bill Detail & Re-Generate PDF Modal */}
      <Modal
        open={Boolean(selectedPurchaseForModal)}
        title={
          selectedPurchaseForModal
            ? `Purchase Bill · ${selectedPurchaseForModal.purchaseNo}`
            : 'Purchase Detail'
        }
        onClose={() => {
          setSelectedPurchaseForModal(null);
          setConfirmDeletePurId(null);
        }}
        maxWidthClass="max-w-3xl"
      >
        {selectedPurchaseForModal && (
          <div className="flex flex-col gap-3 tabular-nums">
            <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-start justify-between gap-2 text-body-sm">
              <div>
                <p className="font-headline text-title-sm text-light-primary dark:text-dark-primary">
                  {selectedPurchaseForModal.supplierName}
                </p>
                <p className="font-mono text-[11px] text-light-on-surface-variant">
                  Supplier Inv: {selectedPurchaseForModal.supplierInvNo || '-'} · GSTIN:{' '}
                  {selectedPurchaseForModal.supplierGstin || 'URP'}
                  {isPharmacy && selectedPurchaseForModal.supplierDl
                    ? ` · DL: ${selectedPurchaseForModal.supplierDl}`
                    : ''}
                </p>
              </div>
              <div className="text-right text-[11px]">
                <p className="font-semibold">
                  Date: {selectedPurchaseForModal.date} · {selectedPurchaseForModal.fy || activeFirm.fy}
                </p>
                <p className="text-light-on-surface-variant">
                  Tax Mode:{' '}
                  {(selectedPurchaseForModal.taxMode || 'excl') === 'incl'
                    ? 'Including GST'
                    : 'Excluding GST'}
                </p>
              </div>
            </div>

            <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
              <table className="w-full text-left border-collapse text-[12px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-2.5 py-2">#</th>
                    <th className="px-2.5 py-2">{itemNameLabel}</th>
                    <th className="px-2.5 py-2">Pack</th>
                    {isPharmacy && (
                      <>
                        <th className="px-2.5 py-2">Batch</th>
                        <th className="px-2.5 py-2">Exp</th>
                      </>
                    )}
                    <th className="px-2.5 py-2 text-right">Qty</th>
                    <th className="px-2.5 py-2 text-right">Pur Rate</th>
                    <th className="px-2.5 py-2 text-right">GST%</th>
                    <th className="px-2.5 py-2 text-right">GST Amt</th>
                    <th className="px-2.5 py-2 text-right">Total Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {selectedPurchaseForModal.items.map((item, idx) => {
                    const mode = selectedPurchaseForModal.taxMode || 'excl';
                    const grossBase = item.qty * item.purRate;
                    const afterGen = grossBase * (1 - (item.discountPercent || 0) / 100);
                    const splPct = Math.max(0, item.specialDiscPercent || 0);
                    const lineBase = splPct > 0 ? afterGen * (1 - splPct / 100) : afterGen;
                    const taxable =
                      mode === 'incl' ? lineBase / (1 + (item.gstPercent || 0) / 100) : lineBase;
                    const gstAmt =
                      mode === 'incl' ? lineBase - taxable : lineBase * ((item.gstPercent || 0) / 100);
                    const totalVal = mode === 'incl' ? lineBase : lineBase + gstAmt;
                    return (
                      <tr key={item.id}>
                        <td className="px-2.5 py-1.5">{idx + 1}</td>
                        <td className="px-2.5 py-1.5 font-medium">{item.medicineName}</td>
                        <td className="px-2.5 py-1.5 text-[11px]">{item.pack || '-'}</td>
                        {isPharmacy && (
                          <>
                            <td className="px-2.5 py-1.5 font-mono text-[11px]">{item.batchNo || '-'}</td>
                            <td className="px-2.5 py-1.5 text-[11px]">{item.expiry || '-'}</td>
                          </>
                        )}
                        <td className="px-2.5 py-1.5 text-right">
                          {item.qty}
                          {item.freeQty > 0 ? `+${item.freeQty}` : ''}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{formatINR(item.purRate)}</td>
                        <td className="px-2.5 py-1.5 text-right">{item.gstPercent}%</td>
                        <td className="px-2.5 py-1.5 text-right text-light-secondary">
                          {formatINR(gstAmt)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-semibold">
                          {formatINR(totalVal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container flex flex-wrap items-center justify-between gap-2 text-body-sm">
              <div className="flex flex-wrap gap-4">
                {(selectedPurchaseForModal.genDiscountAmt || 0) > 0 && (
                  <span className="text-light-secondary">
                    Gen Disc: <strong>-{formatINR(selectedPurchaseForModal.genDiscountAmt!)}</strong>
                  </span>
                )}
                {(selectedPurchaseForModal.splDiscountAmt || 0) > 0 && (
                  <span className="text-light-secondary">
                    Special Disc: <strong>-{formatINR(selectedPurchaseForModal.splDiscountAmt!)}</strong>
                  </span>
                )}
                <span>
                  Input GST (ITC): <strong>{formatINR(selectedPurchaseForModal.gstInput)}</strong>
                </span>
              </div>
              <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                Net Purchase: {formatINR(selectedPurchaseForModal.netTotal)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  handleDownloadPurchaseModalPDF(selectedPurchaseForModal);
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-primary text-light-on-primary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  picture_as_pdf
                </span>
                <span>Download Purchase PDF</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  handleSharePurchaseModalPDF(selectedPurchaseForModal);
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  share
                </span>
                <span>Share Purchase PDF</span>
              </button>
            </div>

            {(canCreateOrEdit || canDeleteRecords) && (
              <div
                className={`grid ${canCreateOrEdit && canDeleteRecords ? 'grid-cols-2' : 'grid-cols-1'} gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60`}
              >
                {canCreateOrEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = selectedPurchaseForModal.id;
                      setSelectedPurchaseForModal(null);
                      setConfirmDeletePurId(null);
                      navigate('purchase-entry', { editPurchaseId: id });
                    }}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-md font-semibold"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      edit
                    </span>
                    <span>Edit Purchase</span>
                  </button>
                )}
                {canDeleteRecords &&
                  (confirmDeletePurId === selectedPurchaseForModal.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedPurchaseForModal.id;
                        deletePurchaseEntry(id);
                        setConfirmDeletePurId(null);
                        setSelectedPurchaseForModal(null);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-red-600 text-white text-label-md font-bold"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete_forever
                      </span>
                      <span>Confirm Delete &amp; Reverse Stock</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePurId(selectedPurchaseForModal.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] py-2 px-3 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 text-label-md font-semibold"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                      <span>Delete Purchase</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Non-Pharmacy Business & Stock Audit Report Modal */}
      <Modal
        open={activeAuditReport !== null}
        title={
          activeAuditReport === 'item-sales'
            ? 'Item-wise Sales Summary'
            : activeAuditReport === 'low-dead-stock'
              ? 'Low & Dead Stock Report'
              : activeAuditReport === 'party-dues'
                ? 'Party Outstanding Dues'
                : 'Profit & Margin Audit'
        }
        subtitle={`${activeFirm.name} · ${activeFy === 'ALL' ? 'All Financial Years' : activeFy}`}
        onClose={() => setActiveAuditReport(null)}
        fullScreenMobile
        maxWidthClass="max-w-3xl"
        stickyFooter={
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={handleExportAuditPdf}
              className="min-h-[44px] px-3 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleExportAuditExcel}
              className="min-h-[44px] px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                window.print();
              }}
              className="min-h-[44px] px-3 rounded-xl border border-light-outline-variant text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={handleShareAuditPdf}
              className="min-h-[44px] px-3 rounded-xl bg-light-secondary text-light-on-secondary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
          </div>
        }
      >
        {activeAuditReport && (
          <div className="print-only-sheet w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
            {activeAuditReport === 'item-sales' && (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-3 py-2.5">{itemNameLabel}</th>
                    <th className="px-3 py-2.5 text-right">Sold Qty</th>
                    <th className="px-3 py-2.5 text-right">Avg Rate</th>
                    <th className="px-3 py-2.5 text-right">Sales Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {businessAuditData.itemSalesRows.map((r) => (
                    <tr key={r.name}>
                      <td className="px-3 py-2 font-medium">{r.name}</td>
                      <td className="px-3 py-2 text-right font-semibold">{r.qty}</td>
                      <td className="px-3 py-2 text-right">
                        {formatINR(r.qty > 0 ? r.salesValue / r.qty : 0)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-light-primary dark:text-dark-primary">
                        {formatINR(r.salesValue)}
                      </td>
                    </tr>
                  ))}
                  {businessAuditData.itemSalesRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-light-on-surface-variant">
                        No sales items recorded in this Financial Year.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeAuditReport === 'low-dead-stock' && (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-3 py-2.5">{itemNameLabel}</th>
                    <th className="px-3 py-2.5 text-right">Avail</th>
                    <th className="px-3 py-2.5 text-right">Value</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {businessAuditData.lowDeadStockRows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-medium">
                        {r.name}
                        <span className="block font-mono text-[10.5px] text-light-on-surface-variant">
                          Ref: {r.batchNo}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-bold">{r.avail}</td>
                      <td className="px-3 py-2 text-right">{formatINR(r.stockVal, false)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            r.status === 'Out of Stock'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : 'bg-warning-container text-on-warning-container'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {businessAuditData.lowDeadStockRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-light-on-surface-variant">
                        All stock levels are healthy.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeAuditReport === 'party-dues' && (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-3 py-2.5">Party Name</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {businessAuditData.partyDuesRows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 font-medium">
                        {r.name}
                        <span className="block text-[10.5px] text-light-on-surface-variant">
                          {r.phone}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11.5px]">{r.partyType}</td>
                      <td className="px-3 py-2 text-right font-bold text-light-error dark:text-dark-error">
                        {formatINR(r.balance)}
                      </td>
                    </tr>
                  ))}
                  {businessAuditData.partyDuesRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-light-on-surface-variant">
                        No pending customer or supplier dues.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {activeAuditReport === 'profit-margin' && (
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead className="bg-light-primary text-light-on-primary">
                  <tr>
                    <th className="px-3 py-2.5">{itemNameLabel}</th>
                    <th className="px-3 py-2.5 text-right">Sales</th>
                    <th className="px-3 py-2.5 text-right">Est Profit</th>
                    <th className="px-3 py-2.5 text-right">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {businessAuditData.profitMarginRows.map((r) => (
                    <tr key={r.name}>
                      <td className="px-3 py-2 font-medium">
                        {r.name}
                        <span className="block text-[10.5px] text-light-on-surface-variant">
                          Qty: {r.qty}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">{formatINR(r.salesValue, false)}</td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-400">
                        {formatINR(r.profit, false)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {r.marginPct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                  {businessAuditData.profitMarginRows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-light-on-surface-variant">
                        No sales entries available to compute margins yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>
    </LayoutShell>
  );
};
