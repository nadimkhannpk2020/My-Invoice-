import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import {
  DriveUploadConfirmModal,
  PendingDriveUpload,
} from '../components/DriveUploadConfirmModal';
import { PersistedState, useApp } from '../context/AppContext';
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
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateInvoicePDFBlob,
  generatePurchasePDFBlob,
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
    exportBackupPayload,
    importBackupPayload,
    showToast,
    t,
  } = useApp();

  const [activeReport, setActiveReport] = useState<ReportTab>('sales');
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Searchable Sales Report & Purchase Report filters + Click-to-Open Detail Modals
  const [salesQuery, setSalesQuery] = useState('');
  const [salesDateFilter, setSalesDateFilter] = useState('');
  const [salesCustomerFilter, setSalesCustomerFilter] = useState('');

  const [purchaseQuery, setPurchaseQuery] = useState('');
  const [purchaseDateFilter, setPurchaseDateFilter] = useState('');
  const [purchaseSupplierFilter, setPurchaseSupplierFilter] = useState('');

  const [selectedInvoiceForModal, setSelectedInvoiceForModal] =
    useState<SalesInvoiceRecord | null>(null);
  const [selectedPurchaseForModal, setSelectedPurchaseForModal] =
    useState<PurchaseEntryRecord | null>(null);

  useEffect(() => {
    setSalesQuery('');
    setSalesDateFilter('');
    setSalesCustomerFilter('');
    setPurchaseQuery('');
    setPurchaseDateFilter('');
    setPurchaseSupplierFilter('');
    setSelectedInvoiceForModal(null);
    setSelectedPurchaseForModal(null);
  }, [activeFirm.id]);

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

  const searchedSales = useMemo(() => {
    const q = salesQuery.trim().toLowerCase();
    const d = salesDateFilter.trim().toLowerCase();
    const c = salesCustomerFilter.trim().toLowerCase();
    return filteredSales.filter((inv) => {
      if (q) {
        const hitNo = inv.invoiceNo.toLowerCase().includes(q);
        const hitCust = inv.customerName.toLowerCase().includes(q);
        const hitItem = inv.items.some((it) => it.medicineName.toLowerCase().includes(q));
        if (!hitNo && !hitCust && !hitItem) return false;
      }
      if (d && !inv.date.toLowerCase().includes(d)) return false;
      if (c && !inv.customerName.toLowerCase().includes(c)) return false;
      return true;
    });
  }, [filteredSales, salesQuery, salesDateFilter, salesCustomerFilter]);

  const filteredPurchases = useMemo(
    () => workspace.purchaseEntries.filter((pur) => matchesFyFilter(pur.fy, pur.date, activeFy)),
    [workspace.purchaseEntries, activeFy]
  );

  const searchedPurchases = useMemo(() => {
    const q = purchaseQuery.trim().toLowerCase();
    const d = purchaseDateFilter.trim().toLowerCase();
    const s = purchaseSupplierFilter.trim().toLowerCase();
    return filteredPurchases.filter((pur) => {
      if (q) {
        const hitNo = pur.purchaseNo.toLowerCase().includes(q);
        const hitInv = (pur.supplierInvNo || '').toLowerCase().includes(q);
        const hitSup = pur.supplierName.toLowerCase().includes(q);
        const hitItem = pur.items.some((it) => it.medicineName.toLowerCase().includes(q));
        if (!hitNo && !hitInv && !hitSup && !hitItem) return false;
      }
      if (d && !pur.date.toLowerCase().includes(d)) return false;
      if (s && !pur.supplierName.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [filteredPurchases, purchaseQuery, purchaseDateFilter, purchaseSupplierFilter]);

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
      const blob = generateInvoicePDFBlob(activeFirm, inv, colProfile);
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
      const blob = generateInvoicePDFBlob(activeFirm, inv, colProfile);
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
      <input
        ref={restoreInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleRestoreJsonFile}
        className="hidden"
      />

      {/* Executive Business Overview KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Sales
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-primary/10 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                trending_up
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-primary dark:text-dark-primary leading-tight">
            {formatINR(metrics.totalSales)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {filteredSales.length} invoices · Tax {formatINR(metrics.outwardGst, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Purchase
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-secondary/15 text-light-secondary dark:text-dark-secondary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                shopping_cart
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-secondary dark:text-dark-secondary leading-tight">
            {formatINR(metrics.totalPurchase)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {filteredPurchases.length} bills · ITC {formatINR(metrics.inputCredit, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-secondary-container/45 dark:bg-dark-secondary-container/30 border border-light-primary/25 dark:border-dark-primary/35 shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-secondary-container dark:text-dark-on-secondary-container">
              Net GST Payable
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                account_balance
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-tight">
            {formatINR(metrics.netPayable)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Out {formatINR(metrics.outwardGst, false)} − ITC {formatINR(metrics.inputCredit, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Stock Valuation
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                inventory_2
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-tight">
            {formatLakhs(metrics.stockValuation)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Rec: {formatINR(metrics.receivables, false)} · Pay: {formatINR(metrics.payables, false)}
          </span>
        </div>
      </section>

      {/* Dedicated Standalone GST Report Head Banner */}
      <section className="p-4 sm:p-5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-2 border-light-primary/25 dark:border-dark-primary/35 shadow-sm flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div>
              <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                GST Report &amp; Tax Filings
              </h2>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                GSTR-1 Outward, GSTR-3B Input Credit, Rate-Wise Tax Breakdown &amp; HSN Summary
              </p>
            </div>
          </div>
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
      </section>

      {/* Expanded Business & Inventory Reports Section */}
      <section className="p-4 sm:p-5 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Central Register &amp; Business Reports
            </h2>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Sales, Purchase, Returns, Stock Valuation, Expiry/Reorder &amp; Party Balances
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCurrentPDF}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={handleShareCurrentPDF}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
            <button
              type="button"
              onClick={handleExportCurrentExcel}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-primary-container text-light-on-primary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportCurrentCSV}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-medium hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={requestDriveUploadCurrentReport}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                cloud_upload
              </span>
              <span>Drive</span>
            </button>
          </div>
        </div>

        {/* Financial Year Selector Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-label-md font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                calendar_month
              </span>
              Financial Year:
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
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px] font-semibold"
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
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-dashed border-light-primary/60 text-label-md font-semibold text-light-primary dark:text-dark-primary"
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
                  className="w-36 min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
                />
                <button
                  type="button"
                  onClick={handleSaveManualFy}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => setShowManualFy(false)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant text-label-md text-light-on-surface-variant"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <span className="text-[12px] text-light-on-surface-variant">
            Active Period: <strong className="text-light-on-surface dark:text-dark-on-surface">{periodLabel}</strong>
          </span>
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
                onClick={() => setActiveReport(rt.id)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-label-md font-semibold whitespace-nowrap border transition-all inline-flex items-center gap-2 ${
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

        {/* Searchable Filter Bar for Sales Report */}
        {activeReport === 'sales' && (
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <span className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                search
              </span>
              <input
                type="text"
                value={salesQuery}
                onChange={(e) => setSalesQuery(e.target.value)}
                placeholder="Search Invoice No / Item..."
                className="w-full min-h-[48px] pl-10 pr-3 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
              />
            </div>
            <input
              type="text"
              value={salesDateFilter}
              onChange={(e) => setSalesDateFilter(e.target.value)}
              placeholder="Date (e.g. 05/12/2026)"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={salesCustomerFilter}
                onChange={(e) => setSalesCustomerFilter(e.target.value)}
                placeholder="Customer Name..."
                className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
              />
              {(salesQuery || salesDateFilter || salesCustomerFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSalesQuery('');
                    setSalesDateFilter('');
                    setSalesCustomerFilter('');
                  }}
                  className="min-h-[48px] px-3.5 rounded-xl border border-light-outline-variant text-label-md text-light-error font-semibold shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Searchable Filter Bar for Purchase Report */}
        {activeReport === 'purchase' && (
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <span className="material-symbols-outlined text-title-md text-light-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true">
                search
              </span>
              <input
                type="text"
                value={purchaseQuery}
                onChange={(e) => setPurchaseQuery(e.target.value)}
                placeholder="Search Purchase / Bill No..."
                className="w-full min-h-[48px] pl-10 pr-3 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
              />
            </div>
            <input
              type="text"
              value={purchaseDateFilter}
              onChange={(e) => setPurchaseDateFilter(e.target.value)}
              placeholder="Date (e.g. 05/12/2026)"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={purchaseSupplierFilter}
                onChange={(e) => setPurchaseSupplierFilter(e.target.value)}
                placeholder="Supplier / Party Name..."
                className="flex-1 min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px]"
              />
              {(purchaseQuery || purchaseDateFilter || purchaseSupplierFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setPurchaseQuery('');
                    setPurchaseDateFilter('');
                    setPurchaseSupplierFilter('');
                  }}
                  className="min-h-[48px] px-3.5 rounded-xl border border-light-outline-variant text-label-md text-light-error font-semibold shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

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
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCardClick();
                    }}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      picture_as_pdf
                    </span>
                    <span>Inspect &amp; Generate PDF</span>
                  </button>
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleDownloadInvoiceModalPDF(selectedInvoiceForModal)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-primary text-light-on-primary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  picture_as_pdf
                </span>
                <span>Download PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareInvoiceModalPDF(selectedInvoiceForModal)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  share
                </span>
                <span>Share PDF</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = selectedInvoiceForModal.id;
                  setSelectedInvoiceForModal(null);
                  navigate('invoice-print-preview', { invoiceId: id });
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  print
                </span>
                <span>Print Preview</span>
              </button>
            </div>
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
        onClose={() => setSelectedPurchaseForModal(null)}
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
                onClick={() => handleDownloadPurchaseModalPDF(selectedPurchaseForModal)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-primary text-light-on-primary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  picture_as_pdf
                </span>
                <span>Download Purchase PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleSharePurchaseModalPDF(selectedPurchaseForModal)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  share
                </span>
                <span>Share Purchase PDF</span>
              </button>
            </div>
          </div>
        )}
      </Modal>
    </LayoutShell>
  );
};
