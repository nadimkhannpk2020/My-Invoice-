import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { LayoutShell } from '../components/LayoutShell';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import {
  DriveUploadConfirmModal,
  PendingDriveUpload,
} from '../components/DriveUploadConfirmModal';
import { useApp } from '../context/AppContext';
import { downloadCSV, formatINR } from '../utils/formatters';
import {
  buildExcelWorkbookBlob,
  downloadExcelXLSX,
  SheetDefinition,
} from '../utils/exportUtils';
import {
  getCurrentDriveUser,
  getGoogleDriveAccessToken,
  googleDriveLogout,
  googleDriveSignIn,
  initGoogleDriveAuth,
  uploadFileToGoogleDrive,
} from '../services/googleDriveService';
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';
import { triggerActionFeedback } from '../utils/haptics';

type GstTab = 'summary' | 'gstr1' | 'gstr3b' | 'hsn';

export const GSTReportView: React.FC = () => {
  const {
    activeFirm,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    workspace,
    navigate,
    showToast,
    t,
  } = useApp();
  const [tab, setTab] = useState<GstTab>('summary');
  const [showManualFy, setShowManualFy] = useState(false);
  const [manualFyInput, setManualFyInput] = useState('');

  // Google Drive Auth & Upload Confirmation state
  const [driveUser, setDriveUser] = useState<User | null>(() =>
    getGoogleDriveAccessToken() ? getCurrentDriveUser() : null
  );
  const [driveConnected, setDriveConnected] = useState<boolean>(() =>
    Boolean(getGoogleDriveAccessToken())
  );
  const [signingIn, setSigningIn] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<PendingDriveUpload | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user) => {
        setDriveUser(user);
        setDriveConnected(true);
      },
      () => {
        setDriveUser(null);
        setDriveConnected(false);
      }
    );
    return () => unsub();
  }, []);

  const handleDriveSignIn = async () => {
    setSigningIn(true);
    try {
      const res = await googleDriveSignIn();
      setDriveUser(res.user);
      setDriveConnected(true);
      showToast(`Connected Google Drive (${res.user.email || 'Google Account'})`);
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

  // Compute exact GST summaries from firm-isolated workspace (FY-filtered)
  const gstData = useMemo(() => {
    let outwardTaxable = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalSalesGrand = 0;

    const rateMap = new Map<
      number,
      {
        rate: number;
        outwardTaxable: number;
        cgst: number;
        sgst: number;
        igst: number;
        inputTaxable: number;
        inputGst: number;
      }
    >();

    const hsnMap = new Map<
      string,
      {
        hsn: string;
        qty: number;
        taxable: number;
        cgst: number;
        sgst: number;
        igst: number;
      }
    >();

    const ensureRate = (r: number) => {
      if (!rateMap.has(r)) {
        rateMap.set(r, {
          rate: r,
          outwardTaxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          inputTaxable: 0,
          inputGst: 0,
        });
      }
      return rateMap.get(r)!;
    };

    for (const inv of filteredSales) {
      outwardTaxable += inv.taxableValue;
      totalCgst += inv.cgstAmt;
      totalSgst += inv.sgstAmt;
      totalIgst += inv.igstAmt;
      totalSalesGrand += inv.grandTotal;

      for (const item of inv.items) {
        const lineGross = item.qty * item.rate;
        const afterGen = lineGross * (1 - item.genDiscPercent / 100);
        const afterDisc = afterGen * (1 - item.splDiscPercent / 100);

        const lineTaxable =
          inv.taxMode === 'incl'
            ? afterDisc / (1 + item.gstPercent / 100)
            : afterDisc;
        const lineGst =
          inv.taxMode === 'incl'
            ? afterDisc - lineTaxable
            : afterDisc * (item.gstPercent / 100);

        const lCgst = inv.supplyType === 'intra' ? lineGst / 2 : 0;
        const lSgst = inv.supplyType === 'intra' ? lineGst / 2 : 0;
        const lIgst = inv.supplyType === 'inter' ? lineGst : 0;

        const bucket = ensureRate(item.gstPercent);
        bucket.outwardTaxable += lineTaxable;
        bucket.cgst += lCgst;
        bucket.sgst += lSgst;
        bucket.igst += lIgst;

        const hsnKey = item.hsn || '30049099';
        const existingHsn = hsnMap.get(hsnKey) || {
          hsn: hsnKey,
          qty: 0,
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
        };
        existingHsn.qty += item.qty;
        existingHsn.taxable += lineTaxable;
        existingHsn.cgst += lCgst;
        existingHsn.sgst += lSgst;
        existingHsn.igst += lIgst;
        hsnMap.set(hsnKey, existingHsn);
      }
    }

    let purchaseTaxable = 0;
    let inputCredit = 0;
    let totalPurchaseNet = 0;

    for (const pur of filteredPurchases) {
      const mode = pur.taxMode || 'excl';
      let purBase = 0;
      for (const item of pur.items) {
        const lineBase = item.qty * item.purRate;
        const taxable =
          mode === 'incl' ? lineBase / (1 + item.gstPercent / 100) : lineBase;
        const gst =
          mode === 'incl' ? lineBase - taxable : lineBase * (item.gstPercent / 100);
        purBase += taxable;

        const bucket = ensureRate(item.gstPercent);
        bucket.inputTaxable += taxable;
        bucket.inputGst += gst;
      }
      purchaseTaxable += pur.taxableValue ?? purBase;
      inputCredit += pur.gstInput;
      totalPurchaseNet += pur.netTotal;
    }

    const salesReturnAmt = filteredReturns
      .filter((r) => r.type === 'credit')
      .reduce((s, r) => s + r.amount, 0);
    const purchaseReturnAmt = filteredReturns
      .filter((r) => r.type === 'debit')
      .reduce((s, r) => s + r.amount, 0);

    const totalOutputGst = totalCgst + totalSgst + totalIgst;
    const netGstPayable = Math.max(0, totalOutputGst - inputCredit);
    const itcCarryForward = Math.max(0, inputCredit - totalOutputGst);

    const rateRows = Array.from(rateMap.values()).sort((a, b) => a.rate - b.rate);
    const hsnRows = Array.from(hsnMap.values()).sort((a, b) => b.taxable - a.taxable);

    return {
      outwardTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalOutputGst,
      totalSalesGrand,
      purchaseTaxable,
      inputCredit,
      totalPurchaseNet,
      salesReturnAmt,
      purchaseReturnAmt,
      netGstPayable,
      itcCarryForward,
      rateRows,
      hsnRows,
    };
  }, [filteredSales, filteredPurchases, filteredReturns]);

  const buildGstWorkbookSheets = (): SheetDefinition[] => [
    {
      name: 'GST Summary',
      headers: ['Metric', 'Amount (INR)'],
      rows: [
        ['Firm Name', activeFirm.name],
        ['GSTIN', activeFirm.gstin || 'Unregistered'],
        ['Financial Year', periodLabel],
        ['GSTR-1 Outward Taxable Value', Number(gstData.outwardTaxable.toFixed(2))],
        ['Output CGST', Number(gstData.totalCgst.toFixed(2))],
        ['Output SGST', Number(gstData.totalSgst.toFixed(2))],
        ['Output IGST', Number(gstData.totalIgst.toFixed(2))],
        ['Total Output GST', Number(gstData.totalOutputGst.toFixed(2))],
        ['GSTR-3B Purchase Taxable Value', Number(gstData.purchaseTaxable.toFixed(2))],
        ['Eligible Input Tax Credit (ITC)', Number(gstData.inputCredit.toFixed(2))],
        ['Sales Returns (Credit Notes)', Number(gstData.salesReturnAmt.toFixed(2))],
        ['Purchase Returns (Debit Notes)', Number(gstData.purchaseReturnAmt.toFixed(2))],
        ['Net GST Payable', Number(gstData.netGstPayable.toFixed(2))],
        ['ITC Credit Carry Forward', Number(gstData.itcCarryForward.toFixed(2))],
      ],
    },
    {
      name: 'Rate-Wise GST',
      headers: [
        'GST Slab %',
        'Outward Taxable',
        'CGST',
        'SGST',
        'IGST',
        'Total Output Tax',
        'Purchase Taxable',
        'Input Credit (ITC)',
        'Net Slab Tax',
      ],
      rows: gstData.rateRows.map((r) => {
        const outTax = r.cgst + r.sgst + r.igst;
        return [
          `${r.rate}%`,
          Number(r.outwardTaxable.toFixed(2)),
          Number(r.cgst.toFixed(2)),
          Number(r.sgst.toFixed(2)),
          Number(r.igst.toFixed(2)),
          Number(outTax.toFixed(2)),
          Number(r.inputTaxable.toFixed(2)),
          Number(r.inputGst.toFixed(2)),
          Number((outTax - r.inputGst).toFixed(2)),
        ];
      }),
    },
    {
      name: 'GSTR-1 Outward',
      headers: [
        'Invoice No',
        'Date',
        'Customer Name',
        'Customer GSTIN',
        'Supply Type',
        'Tax Mode',
        'Taxable Value',
        'CGST',
        'SGST',
        'IGST',
        'Grand Total',
      ],
      rows: filteredSales.map((inv) => [
        inv.invoiceNo,
        inv.date,
        inv.customerName,
        inv.customerGstin,
        inv.supplyType === 'inter' ? 'Inter-State' : 'Intra-State',
        inv.taxMode === 'incl' ? 'Inclusive' : 'Exclusive',
        Number(inv.taxableValue.toFixed(2)),
        Number(inv.cgstAmt.toFixed(2)),
        Number(inv.sgstAmt.toFixed(2)),
        Number(inv.igstAmt.toFixed(2)),
        Number(inv.grandTotal.toFixed(2)),
      ]),
    },
    {
      name: 'GSTR-3B ITC',
      headers: [
        'Purchase No',
        'Supplier Inv No',
        'Date',
        'Supplier Name',
        'Supplier GSTIN',
        'Taxable Value',
        'GST Input (ITC)',
        'Net Total',
      ],
      rows: filteredPurchases.map((pur) => {
        const mode = pur.taxMode || 'excl';
        const base =
          pur.taxableValue ??
          pur.items.reduce((s, it) => {
            const lb = it.qty * it.purRate;
            return s + (mode === 'incl' ? lb / (1 + it.gstPercent / 100) : lb);
          }, 0);
        return [
          pur.purchaseNo,
          pur.supplierInvNo,
          pur.date,
          pur.supplierName,
          pur.supplierGstin,
          Number(base.toFixed(2)),
          Number(pur.gstInput.toFixed(2)),
          Number(pur.netTotal.toFixed(2)),
        ];
      }),
    },
    {
      name: 'HSN Summary',
      headers: ['HSN Code', 'Total Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax'],
      rows: gstData.hsnRows.map((h) => [
        h.hsn,
        h.qty,
        Number(h.taxable.toFixed(2)),
        Number(h.cgst.toFixed(2)),
        Number(h.sgst.toFixed(2)),
        Number(h.igst.toFixed(2)),
        Number((h.cgst + h.sgst + h.igst).toFixed(2)),
      ]),
    },
  ];

  const getCurrentGstSheet = (): SheetDefinition => {
    const sheets = buildGstWorkbookSheets();
    const sheetIndex = tab === 'summary' ? 1 : tab === 'gstr1' ? 2 : tab === 'gstr3b' ? 3 : 4;
    return sheets[sheetIndex];
  };

  const buildCurrentGstPdfBlob = () => {
    const selected = getCurrentGstSheet();
    return {
      selected,
      blob: generateReportPDFBlob({
        title: `GST Report - ${selected.name}`,
        firm: activeFirm,
        periodLabel,
        summaryPairs: [
          { label: 'GSTR-1 Output Tax', value: formatINR(gstData.totalOutputGst) },
          { label: 'GSTR-3B Input ITC', value: formatINR(gstData.inputCredit) },
          {
            label: gstData.netGstPayable > 0 ? 'Net GST Payable' : 'ITC Credit Available',
            value: formatINR(
              gstData.netGstPayable > 0 ? gstData.netGstPayable : gstData.itcCarryForward
            ),
          },
          { label: 'Outward Taxable', value: formatINR(gstData.outwardTaxable) },
        ],
        headers: selected.headers,
        rows: selected.rows,
      }),
    };
  };

  const handleExportCurrentPDF = async () => {
    try {
      const { selected, blob } = buildCurrentGstPdfBlob();
      const fyTag = activeFy.replace(/\s+/g, '_');
      await downloadPDFBlob(`${activeFirm.initials}_GST_${selected.name.replace(/\s+/g, '_')}_${fyTag}.pdf`, blob);
      showToast(`Saved ${selected.name} PDF (${periodLabel})`);
    } catch {
      showToast('Unable to generate GST PDF');
    }
  };

  const handleShareCurrentPDF = async () => {
    try {
      const { selected, blob } = buildCurrentGstPdfBlob();
      const fyTag = activeFy.replace(/\s+/g, '_');
      const filename = `${activeFirm.initials}_GST_${selected.name.replace(/\s+/g, '_')}_${fyTag}.pdf`;
      const result = await shareFileNatively(
        filename,
        blob,
        `GST Report - ${selected.name} (${periodLabel})`,
        `${activeFirm.name} · ${selected.name} (${periodLabel}) · Output GST: ${formatINR(gstData.totalOutputGst)}, ITC: ${formatINR(gstData.inputCredit)}`
      );
      showToast(result === 'shared' ? 'Opened share sheet for GST PDF' : `Downloaded ${filename} for sharing`);
    } catch {
      showToast('Unable to share GST PDF');
    }
  };

  const handleExportCurrentCSV = () => {
    const selected = getCurrentGstSheet();
    downloadCSV(
      `${activeFirm.initials}_${selected.name.replace(/\s+/g, '_')}.csv`,
      selected.headers,
      selected.rows
    );
    showToast(`Exported ${selected.name} CSV`);
  };

  const handleExportFullExcel = () => {
    const fyTag = activeFy.replace(/\s+/g, '_');
    downloadExcelXLSX(
      `${activeFirm.initials}_GST_Report_${fyTag}.xlsx`,
      buildGstWorkbookSheets()
    );
    showToast(`Exported complete GST Report Excel (.xlsx) for ${activeFirm.name} (${periodLabel})`);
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

  const handleRequestDriveUpload = () => {
    if (!driveConnected) {
      showToast('Sign in with Google first to save to Google Drive');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    setPendingUpload({
      filename: `${activeFirm.initials}_GST_Report_${stamp}.xlsx`,
      description: `Multi-sheet GST Report workbook (Summary, Rate-Wise, GSTR-1, GSTR-3B ITC, HSN Summary) for ${activeFirm.name}.`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buildBlob: () => buildExcelWorkbookBlob(buildGstWorkbookSheets()),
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Drive upload failed';
      showToast(msg);
      if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('sign in')) {
        setDriveConnected(false);
        setDriveUser(null);
      }
    } finally {
      setUploadingDrive(false);
    }
  };

  return (
    <LayoutShell
      title={t('GST Report', 'जीएसटी रिपोर्ट')}
      subtitle={`${activeFirm.name} · GSTIN: ${activeFirm.gstin || 'Unregistered'} · ${periodLabel}`}
      backTo="more-reports"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleExportCurrentPDF();
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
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
      {/* Top GST Position KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-1 Output Tax
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-primary/10 text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                receipt_long
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-primary dark:text-dark-primary leading-tight">
            {formatINR(gstData.totalOutputGst)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant">
            Taxable: {formatINR(gstData.outwardTaxable, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTR-3B Input Credit
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-secondary/15 text-light-secondary dark:text-dark-secondary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                savings
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-secondary dark:text-dark-secondary leading-tight">
            {formatINR(gstData.inputCredit)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant">
            Purchases: {formatINR(gstData.purchaseTaxable, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-secondary-container/55 dark:bg-dark-secondary-container/35 border border-light-primary/25 dark:border-dark-primary/35 shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-secondary-container dark:text-dark-on-secondary-container">
              {gstData.netGstPayable > 0 ? 'Net GST Payable' : 'ITC Credit Available'}
            </span>
            <span className="w-8 h-8 rounded-xl bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                account_balance
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-on-secondary-container dark:text-dark-on-secondary-container leading-tight">
            {formatINR(gstData.netGstPayable > 0 ? gstData.netGstPayable : gstData.itcCarryForward)}
          </span>
          <span className="text-[11px] text-light-on-secondary-container/80">
            CGST {formatINR(gstData.totalCgst, false)} · SGST {formatINR(gstData.totalSgst, false)} · IGST {formatINR(gstData.totalIgst, false)}
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Returns Adjustment
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                assignment_return
              </span>
            </span>
          </div>
          <span className="font-headline text-title-lg sm:text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-tight">
            {formatINR(gstData.salesReturnAmt + gstData.purchaseReturnAmt, false)}
          </span>
          <span className="text-[11px] text-light-on-surface-variant">
            CN: {formatINR(gstData.salesReturnAmt, false)} · DN: {formatINR(gstData.purchaseReturnAmt, false)}
          </span>
        </div>
      </section>

      {/* Financial Year, Export, Share & Google Drive Toolbar */}
      <section className="no-print p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-label-md font-semibold text-light-primary dark:text-dark-primary flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                calendar_month
              </span>
              Financial Year:
            </span>
            <select
              aria-label="Filter GST Report by Financial Year"
              value={activeFy}
              onChange={(e) => {
                if (e.target.value === '__ADD_CUSTOM_FY__') {
                  setShowManualFy(true);
                  return;
                }
                setActiveFy(e.target.value);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px] font-semibold"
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
                  className="w-36 min-h-[44px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-transparent text-[14px]"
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
            Showing <strong>{filteredSales.length}</strong> sales &amp; <strong>{filteredPurchases.length}</strong> purchases ({periodLabel})
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleExportCurrentPDF();
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-semibold shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleShareCurrentPDF();
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleExportFullExcel();
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-primary-container text-light-on-primary text-label-md font-semibold"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleExportCurrentCSV();
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-medium hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>CSV</span>
            </button>
            {driveConnected ? (
              <button
                type="button"
                onClick={handleRequestDriveUpload}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  cloud_upload
                </span>
                <span>Save to Drive</span>
              </button>
            ) : (
              <GoogleSignInButton
                onClick={handleDriveSignIn}
                loading={signingIn}
                label="Sign in for Drive Save"
              />
            )}
          </div>
          <div className="flex items-center gap-3 text-body-sm">
            {driveConnected && driveUser && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-light-on-surface-variant truncate max-w-[180px]">
                  {driveUser.email}
                </span>
                <button
                  type="button"
                  onClick={handleDriveSignOut}
                  className="text-[11px] text-light-error underline"
                >
                  Sign out
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => navigate('more-reports')}
              className="text-label-md font-semibold text-light-primary dark:text-dark-primary underline"
            >
              All Business Reports
            </button>
          </div>
        </div>
      </section>

      {/* GST Report Sub-Tabs */}
      <div
        role="tablist"
        aria-label="GST Report Sections"
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        {(
          [
            { id: 'summary', label: 'Rate-Wise & Summary' },
            { id: 'gstr1', label: `GSTR-1 Outward (${filteredSales.length})` },
            { id: 'gstr3b', label: `GSTR-3B ITC (${filteredPurchases.length})` },
            { id: 'hsn', label: `HSN Summary (${gstData.hsnRows.length})` },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl border whitespace-nowrap text-label-md font-semibold transition-all ${
                active
                  ? 'bg-light-primary text-light-on-primary border-light-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/50'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Rate-Wise Breakdown & Tax Liability */}
      {tab === 'summary' && (
        <section className="print-only-sheet flex flex-col gap-3">
          {/* Mobile Rate-Wise Cards */}
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {gstData.rateRows.map((row) => {
              const outTax = row.cgst + row.sgst + row.igst;
              const netSlab = outTax - row.inputGst;
              return (
                <div
                  key={row.rate}
                  className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-light-primary/10 text-light-primary dark:text-dark-primary font-headline text-title-sm">
                      {row.rate}% GST Slab
                    </span>
                    <div className="text-right">
                      <span className="block text-[10px] uppercase text-light-on-surface-variant">Net Slab Tax</span>
                      <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {formatINR(netSlab)}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">Outward Taxable</span>
                      <span className="font-semibold">{formatINR(row.outwardTaxable)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">Output Tax</span>
                      <span className="font-semibold">{formatINR(outTax)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">CGST / SGST / IGST</span>
                      <span className="font-medium">
                        {formatINR(row.cgst, false)} / {formatINR(row.sgst, false)} / {formatINR(row.igst, false)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">Purchase ITC</span>
                      <span className="font-semibold text-light-secondary dark:text-dark-secondary">
                        {formatINR(row.inputGst)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {gstData.rateRows.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No taxable invoices or purchases recorded in {activeFirm.name} yet.
              </div>
            )}
          </div>

          <div className="hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">GST Slab</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Outward Taxable</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">CGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">SGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">IGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Output Tax</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Purchase ITC</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Net Slab Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {gstData.rateRows.map((row) => {
                  const outTax = row.cgst + row.sgst + row.igst;
                  const netSlab = outTax - row.inputGst;
                  return (
                    <tr key={row.rate}>
                      <td className="px-3.5 py-2.5 font-semibold">{row.rate}% GST</td>
                      <td className="px-3.5 py-2.5 text-right">{formatINR(row.outwardTaxable)}</td>
                      <td className="px-3.5 py-2.5 text-right">{formatINR(row.cgst)}</td>
                      <td className="px-3.5 py-2.5 text-right">{formatINR(row.sgst)}</td>
                      <td className="px-3.5 py-2.5 text-right">{formatINR(row.igst)}</td>
                      <td className="px-3.5 py-2.5 text-right font-medium">{formatINR(outTax)}</td>
                      <td className="px-3.5 py-2.5 text-right text-light-secondary dark:text-dark-secondary">
                        {formatINR(row.inputGst)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold">
                        {formatINR(netSlab)}
                      </td>
                    </tr>
                  );
                })}
                {gstData.rateRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-light-on-surface-variant">
                      No taxable invoices or purchases recorded in {activeFirm.name} yet.
                    </td>
                  </tr>
                )}
              </tbody>
              {gstData.rateRows.length > 0 && (
                <tfoot className="bg-light-surface-container-low dark:bg-dark-surface-container font-semibold">
                  <tr>
                    <td className="px-3.5 py-3">Total</td>
                    <td className="px-3.5 py-3 text-right">{formatINR(gstData.outwardTaxable)}</td>
                    <td className="px-3.5 py-3 text-right">{formatINR(gstData.totalCgst)}</td>
                    <td className="px-3.5 py-3 text-right">{formatINR(gstData.totalSgst)}</td>
                    <td className="px-3.5 py-3 text-right">{formatINR(gstData.totalIgst)}</td>
                    <td className="px-3.5 py-3 text-right">{formatINR(gstData.totalOutputGst)}</td>
                    <td className="px-3.5 py-3 text-right text-light-secondary dark:text-dark-secondary">
                      {formatINR(gstData.inputCredit)}
                    </td>
                    <td className="px-3.5 py-3 text-right text-light-primary dark:text-dark-primary">
                      {formatINR(gstData.totalOutputGst - gstData.inputCredit)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* TAB 2: GSTR-1 Outward Supplies */}
      {tab === 'gstr1' && (
        <section className="print-only-sheet flex flex-col gap-3">
          {/* Mobile GSTR-1 Cards */}
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {filteredSales.map((inv) => (
              <div
                key={inv.id}
                className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[13px] font-bold text-light-primary dark:text-dark-primary">
                      {inv.invoiceNo}
                    </p>
                    <p className="font-semibold text-[14px] truncate">{inv.customerName}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {inv.date} · GSTIN: {inv.customerGstin || 'URP'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block text-[10px] uppercase text-light-on-surface-variant">Invoice Total</span>
                    <span className="font-headline text-title-md">{formatINR(inv.grandTotal)}</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Taxable Value</span>
                    <span className="font-semibold">{formatINR(inv.taxableValue)}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Tax Mode</span>
                    <span>
                      {inv.supplyType === 'inter' ? 'Inter-State' : 'Intra-State'} ·{' '}
                      {inv.taxMode === 'incl' ? 'Incl' : 'Excl'}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[10px] text-light-on-surface-variant">CGST / SGST / IGST</span>
                    <span className="font-medium">
                      {formatINR(inv.cgstAmt)} / {formatINR(inv.sgstAmt)} / {formatINR(inv.igstAmt)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {filteredSales.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No sales invoices recorded in {activeFirm.name} for {periodLabel}.
              </div>
            )}
          </div>

          <div className="hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Invoice No</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Date</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Customer / GSTIN</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Mode</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Taxable</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">CGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">SGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">IGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredSales.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-3.5 py-2.5 whitespace-nowrap font-mono text-[12px] text-light-primary dark:text-dark-primary font-semibold">
                      {inv.invoiceNo}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">{inv.date}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span className="font-medium block">{inv.customerName}</span>
                      <span className="font-mono text-[10px] text-light-on-surface-variant">
                        {inv.customerGstin || 'URP'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap text-[12px]">
                      {inv.supplyType === 'inter' ? 'Inter' : 'Intra'} ·{' '}
                      {inv.taxMode === 'incl' ? 'Incl' : 'Excl'}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(inv.taxableValue)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(inv.cgstAmt)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(inv.sgstAmt)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(inv.igstAmt)}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">
                      {formatINR(inv.grandTotal)}
                    </td>
                  </tr>
                ))}
                {filteredSales.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-light-on-surface-variant">
                      No sales invoices recorded in {activeFirm.name} for {periodLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: GSTR-3B Input Tax Credit */}
      {tab === 'gstr3b' && (
        <section className="print-only-sheet flex flex-col gap-3">
          {/* Mobile GSTR-3B Cards */}
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {filteredPurchases.map((pur) => {
              const mode = pur.taxMode || 'excl';
              const base =
                pur.taxableValue ??
                pur.items.reduce((s, it) => {
                  const lb = it.qty * it.purRate;
                  return s + (mode === 'incl' ? lb / (1 + it.gstPercent / 100) : lb);
                }, 0);
              return (
                <div
                  key={pur.id}
                  className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-[13px] font-bold text-light-primary dark:text-dark-primary">
                        {pur.purchaseNo} · {pur.supplierInvNo}
                      </p>
                      <p className="font-semibold text-[14px] truncate">{pur.supplierName}</p>
                      <p className="font-mono text-[11px] text-light-on-surface-variant">
                        {pur.date} · GSTIN: {pur.supplierGstin || 'URP'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block text-[10px] uppercase text-light-on-surface-variant">Net Total</span>
                      <span className="font-headline text-title-md">{formatINR(pur.netTotal)}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">Taxable Value</span>
                      <span className="font-semibold">{formatINR(base)}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-light-on-surface-variant">Input GST (ITC)</span>
                      <span className="font-semibold text-light-secondary dark:text-dark-secondary">
                        {formatINR(pur.gstInput)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredPurchases.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No purchase bills recorded in {activeFirm.name} for {periodLabel}.
              </div>
            )}
          </div>

          <div className="hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">Purchase / Inv No</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Date</th>
                  <th className="px-3.5 py-3 whitespace-nowrap">Supplier / GSTIN</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Taxable Value</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Input GST (ITC)</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Net Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {filteredPurchases.map((pur) => {
                  const mode = pur.taxMode || 'excl';
                  const base =
                    pur.taxableValue ??
                    pur.items.reduce((s, it) => {
                      const lb = it.qty * it.purRate;
                      return s + (mode === 'incl' ? lb / (1 + it.gstPercent / 100) : lb);
                    }, 0);
                  return (
                    <tr key={pur.id}>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span className="font-mono text-[12px] font-semibold block">{pur.purchaseNo}</span>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {pur.supplierInvNo}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">{pur.date}</td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span className="font-medium block">{pur.supplierName}</span>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {pur.supplierGstin || 'URP'}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">{formatINR(base)}</td>
                      <td className="px-3.5 py-2.5 text-right font-medium text-light-secondary dark:text-dark-secondary">
                        {formatINR(pur.gstInput)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold">
                        {formatINR(pur.netTotal)}
                      </td>
                    </tr>
                  );
                })}
                {filteredPurchases.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-light-on-surface-variant">
                      No purchase bills recorded in {activeFirm.name} for {periodLabel}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 4: HSN-Wise Summary */}
      {tab === 'hsn' && (
        <section className="print-only-sheet flex flex-col gap-3">
          {/* Mobile HSN Cards */}
          <div className="md:hidden print:hidden flex flex-col gap-2.5 tabular-nums">
            {gstData.hsnRows.map((h) => (
              <div
                key={h.hsn}
                className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[14px] font-bold text-light-primary dark:text-dark-primary">
                    HSN {h.hsn}
                  </span>
                  <div className="text-right">
                    <span className="block text-[10px] uppercase text-light-on-surface-variant">Total Tax</span>
                    <span className="font-headline text-title-md">
                      {formatINR(h.cgst + h.sgst + h.igst)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-light-outline-variant/60 text-[12px]">
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Total Qty</span>
                    <span className="font-semibold">{h.qty}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-light-on-surface-variant">Taxable Value</span>
                    <span className="font-semibold">{formatINR(h.taxable)}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="block text-[10px] text-light-on-surface-variant">CGST / SGST / IGST</span>
                    <span>
                      {formatINR(h.cgst)} / {formatINR(h.sgst)} / {formatINR(h.igst)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
            {gstData.hsnRows.length === 0 && (
              <div className="p-6 rounded-2xl border border-dashed border-light-outline-variant text-center text-body-sm text-light-on-surface-variant">
                No HSN entries recorded yet.
              </div>
            )}
          </div>

          <div className="hidden md:block print:block w-full overflow-x-auto rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3.5 py-3 whitespace-nowrap">HSN / SAC</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Total Qty</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Taxable Value</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">CGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">SGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">IGST</th>
                  <th className="px-3.5 py-3 whitespace-nowrap text-right">Total Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {gstData.hsnRows.map((h) => (
                  <tr key={h.hsn}>
                    <td className="px-3.5 py-2.5 font-mono font-semibold">{h.hsn}</td>
                    <td className="px-3.5 py-2.5 text-right">{h.qty}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(h.taxable)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(h.cgst)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(h.sgst)}</td>
                    <td className="px-3.5 py-2.5 text-right">{formatINR(h.igst)}</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold">
                      {formatINR(h.cgst + h.sgst + h.igst)}
                    </td>
                  </tr>
                ))}
                {gstData.hsnRows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-light-on-surface-variant">
                      No HSN entries recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <DriveUploadConfirmModal
        pending={pendingUpload}
        uploading={uploadingDrive}
        onCancel={() => setPendingUpload(null)}
        onConfirm={handleConfirmDriveUpload}
      />
    </LayoutShell>
  );
};
