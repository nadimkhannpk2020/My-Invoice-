import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { LayoutShell } from '../components/LayoutShell';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import {
  DriveUploadConfirmModal,
  PendingDriveUpload,
} from '../components/DriveUploadConfirmModal';
import { PersistedState, useApp } from '../context/AppContext';
import { ScreenId } from '../types';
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
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';

type ReportTab =
  | 'sales'
  | 'purchase'
  | 'sales-return'
  | 'purchase-return'
  | 'stock'
  | 'expiry-reorder'
  | 'outstanding';

export const MoreReportsView: React.FC = () => {
  const {
    activeFirm,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    workspace,
    navigate,
    lastSavedAt,
    saveStateNow,
    exportBackupPayload,
    importBackupPayload,
    showToast,
    t,
  } = useApp();

  const [activeReport, setActiveReport] = useState<ReportTab>('sales');
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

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

  const filteredPurchases = useMemo(
    () => workspace.purchaseEntries.filter((pur) => matchesFyFilter(pur.fy, pur.date, activeFy)),
    [workspace.purchaseEntries, activeFy]
  );

  const filteredReturns = useMemo(
    () => workspace.returnNotes.filter((rn) => matchesFyFilter(rn.fy, rn.date, activeFy)),
    [workspace.returnNotes, activeFy]
  );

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
          rows: filteredSales.map((inv) => [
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
            'Items',
            'Units+Free',
            'Taxable Value',
            'GST Input (ITC)',
            'Net Total',
          ],
          rows: filteredPurchases.map((pur) => {
            const base = pur.items.reduce((s, it) => s + it.qty * it.purRate, 0);
            const units = pur.items.reduce((s, it) => s + it.qty + it.freeQty, 0);
            return [
              pur.purchaseNo,
              pur.supplierInvNo,
              pur.date,
              pur.supplierName,
              pur.supplierGstin || 'URP',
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
          headers: ['Credit Note No', 'Date', 'Customer', 'Medicine', 'Batch No', 'Return Qty', 'Reason', 'Credit Amount'],
          rows: metrics.creditNotes.map((cn) => [
            cn.noteNo,
            cn.date,
            cn.partyName,
            cn.medicineName,
            cn.batchNo,
            cn.qty,
            cn.reason,
            Number(cn.amount.toFixed(2)),
          ]),
        };
      case 'purchase-return':
        return {
          name: 'Purchase Return Report',
          headers: ['Debit Note No', 'Date', 'Supplier', 'Medicine', 'Batch No', 'Return Qty', 'Reason', 'Debit Amount'],
          rows: metrics.debitNotes.map((dn) => [
            dn.noteNo,
            dn.date,
            dn.partyName,
            dn.medicineName,
            dn.batchNo,
            dn.qty,
            dn.reason,
            Number(dn.amount.toFixed(2)),
          ]),
        };
      case 'stock':
        return {
          name: 'Stock Valuation',
          headers: ['Medicine', 'Manufacturer', 'Batch No', 'Expiry', 'Open+Pur', 'Sold+Free', 'Returns/Adj', 'Available', 'PTR', 'MRP', 'Valuation (PTR)'],
          rows: workspace.batches.map((b) => [
            b.medicineName,
            b.manufacturer,
            b.batchNo,
            b.expiry,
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
          { label: 'Invoices', value: String(filteredSales.length) },
          { label: 'Taxable Sales', value: formatINR(metrics.totalSalesTaxable) },
          { label: 'Output GST', value: formatINR(metrics.outwardGst) },
          { label: 'Total Sales', value: formatINR(metrics.totalSales) },
        ];
      case 'purchase':
        return [
          { label: 'Purchase Bills', value: String(filteredPurchases.length) },
          { label: 'Input GST (ITC)', value: formatINR(metrics.inputCredit) },
          { label: 'Total Purchase', value: formatINR(metrics.totalPurchase) },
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
          { label: 'Active Batches', value: String(workspace.batches.length) },
          { label: 'Stock Valuation (PTR)', value: formatINR(metrics.stockValuation) },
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

  const handleExportCurrentPDF = () => {
    const { sheet, blob } = buildCurrentReportPdfBlob();
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadPDFBlob(`${activeFirm.initials}_${sheet.name.replace(/\s+/g, '_')}_${fyTag}.pdf`, blob);
    showToast(`Saved ${sheet.name} PDF (${periodLabel})`);
  };

  const handleShareCurrentPDF = async () => {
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
    showToast('Downloaded full 3-firm JSON backup');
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
    { id: 'sales', label: 'Sales Report', count: filteredSales.length },
    { id: 'purchase', label: 'Purchase Report', count: filteredPurchases.length },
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
      subtitle: 'Live Camera & Bill OCR',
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

  const activeSheet = useMemo(
    () => getReportSheet(activeReport),
    [activeReport, workspace, metrics, filteredSales, filteredPurchases]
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
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleRestoreJsonFile}
        className="hidden"
      />

      {/* Dedicated Standalone GST Report Head Banner */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-2 border-light-primary/30 dark:border-dark-primary/40 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div>
              <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                GST Report (Dedicated Section)
              </h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                GSTR-1 Outward, GSTR-3B Input Credit, Rate-Wise Tax Breakdown &amp; HSN Summary
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('gst-report')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-md font-semibold"
          >
            <span>Open Full GST Report</span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 tabular-nums">
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-1 Outward Tax
            </span>
            <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
              {formatINR(metrics.outwardGst)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-3B Input Credit
            </span>
            <span className="font-headline text-title-md text-light-secondary dark:text-dark-secondary">
              {formatINR(metrics.inputCredit)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net GST Payable
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {formatINR(metrics.netPayable)}
            </span>
          </div>
          <div className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Batch Stock Valuation
            </span>
            <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              {formatLakhs(metrics.stockValuation)}
            </span>
          </div>
        </div>
      </section>

      {/* Expanded Business & Inventory Reports Section */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              Business &amp; Inventory Reports
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Sales, Purchase, Sales Return, Purchase Return, Stock Valuation, Expiry/Reorder &amp; Party Balances
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportCurrentPDF}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary text-light-on-primary text-label-sm"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleShareCurrentPDF}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-medium"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={handleExportCurrentExcel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                table_view
              </span>
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={handleExportCurrentCSV}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-sm hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                download
              </span>
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={requestDriveUploadCurrentReport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                cloud_upload
              </span>
              <span>Drive</span>
            </button>
          </div>
        </div>

        {/* Financial Year Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-label-sm font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1">
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                calendar_month
              </span>
              Financial Year:
            </span>
            <select
              aria-label="Filter Business Reports by Financial Year"
              value={activeFy}
              onChange={(e) => setActiveFy(e.target.value)}
              className="px-2.5 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-label-sm font-medium"
            >
              <option value="ALL">All Financial Years</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
            {!showManualFy ? (
              <button
                type="button"
                onClick={() => setShowManualFy(true)}
                className="px-2 py-1 rounded-md border border-dashed border-light-primary/50 text-[11px] font-medium text-light-primary dark:text-dark-primary"
              >
                + Manual FY
              </button>
            ) : (
              <div className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={manualFyInput}
                  onChange={(e) => setManualFyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveManualFy();
                  }}
                  placeholder="FY 2027-28"
                  className="w-28 px-2 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-label-sm"
                />
                <button
                  type="button"
                  onClick={handleSaveManualFy}
                  className="px-2 py-1 rounded-md bg-light-primary text-light-on-primary text-[11px]"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualFy(false)}
                  className="px-1.5 py-1 text-[11px] text-light-on-surface-variant"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <span className="text-[11px] text-light-on-surface-variant">
            Period: <strong className="text-light-on-surface dark:text-dark-on-surface">{periodLabel}</strong>
          </span>
        </div>

        {/* Report Selector Tabs */}
        <div
          role="tablist"
          aria-label="Business Reports"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          {reportTabs.map((rt) => {
            const selected = activeReport === rt.id;
            return (
              <button
                key={rt.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveReport(rt.id)}
                className={`px-3 py-1.5 rounded-md text-label-sm whitespace-nowrap border transition-colors ${
                  selected
                    ? 'bg-light-primary text-light-on-primary border-light-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {rt.label} ({rt.count})
              </button>
            );
          })}
        </div>

        {/* Summary KPI Bar for Selected Report */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm tabular-nums">
          <span className="font-semibold text-light-primary dark:text-dark-primary">
            {activeSheet.name} · {activeFirm.name}
          </span>
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {activeReport === 'sales' && `Total Sales: ${formatINR(metrics.totalSales)} (GST: ${formatINR(metrics.outwardGst)})`}
            {activeReport === 'purchase' && `Total Purchase: ${formatINR(metrics.totalPurchase)} (ITC: ${formatINR(metrics.inputCredit)})`}
            {activeReport === 'sales-return' && `Total Credit Notes: ${formatINR(metrics.salesReturnsTotal)}`}
            {activeReport === 'purchase-return' && `Total Debit Notes: ${formatINR(metrics.purchaseReturnsTotal)}`}
            {activeReport === 'stock' && `Total Stock Value (PTR): ${formatINR(metrics.stockValuation)}`}
            {activeReport === 'expiry-reorder' && `${metrics.nearExpiry.length} Expiry Alerts · ${metrics.lowStock.length} Low Stock SKUs`}
            {activeReport === 'outstanding' && `Receivables: ${formatINR(metrics.receivables, false)} · Payables: ${formatINR(metrics.payables, false)}`}
          </span>
        </div>

        {/* Active Report Table */}
        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant">
          <table className="w-full text-left border-collapse text-body-sm tabular-nums">
            <thead className="bg-light-primary text-light-on-primary">
              <tr>
                {activeSheet.headers.map((h) => (
                  <th key={h} className="px-3 py-2 whitespace-nowrap text-label-sm">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {activeSheet.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-light-surface-container-low/60 dark:hover:bg-dark-surface-container">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                      {typeof cell === 'number' &&
                      (activeSheet.headers[cIdx]?.toLowerCase().includes('total') ||
                        activeSheet.headers[cIdx]?.toLowerCase().includes('amount') ||
                        activeSheet.headers[cIdx]?.toLowerCase().includes('value') ||
                        activeSheet.headers[cIdx]?.toLowerCase().includes('balance') ||
                        activeSheet.headers[cIdx]?.toLowerCase().includes('gst') ||
                        activeSheet.headers[cIdx]?.toLowerCase().includes('tax') ||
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
                </tr>
              ))}
              {activeSheet.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={activeSheet.headers.length}
                    className="px-4 py-6 text-center text-light-on-surface-variant"
                  >
                    No records in {activeSheet.name} for {activeFirm.name} yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Universal Save, Export & Google Drive Cloud Backup Hub */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
              Save, Export &amp; Cloud Backup (CSV · Excel · Google Drive)
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Auto-saved locally (last saved at {lastSavedAt}). Export multi-sheet Excel workbooks or back up to Google Drive.
            </p>
          </div>
          <button
            type="button"
            onClick={saveStateNow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold"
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
                All 3 isolated firms snapshot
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
                  <span>Back Up All 3 Firms (.json) to Drive</span>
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

      <DriveUploadConfirmModal
        pending={pendingUpload}
        uploading={uploadingDrive}
        onCancel={() => setPendingUpload(null)}
        onConfirm={handleConfirmDriveUpload}
      />
    </LayoutShell>
  );
};
