import React, { useEffect, useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { formatBankDetailsParts, hasAnyBankDetails, shouldPrintBankDetails } from '../types';
import { formatINR, numberToIndianWords } from '../utils/formatters';
import {
  downloadPDFBlob,
  generateChallanPDFBlob,
  generateInvoicePDFBlob,
  generateQuotationPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';

interface InvoiceTheme {
  id: string;
  name: string;
  category: string;
  swatchColor: string;
  accentColor: string;
  tableHeadBg: string;
  tableHeadText: string;
  badgeBg: string;
  badgeText: string;
  paperBg: string;
  borderColor: string;
}

const INVOICE_THEMES: InvoiceTheme[] = [
  {
    id: 'classic-pharma',
    name: 'Classic Pharma',
    category: 'Pharma',
    swatchColor: '#001539',
    accentColor: '#006A69',
    tableHeadBg: '#EAEFF7',
    tableHeadText: '#001539',
    badgeBg: '#001539',
    badgeText: '#FFFFFF',
    paperBg: '#FFFFFF',
    borderColor: '#001539',
  },
  {
    id: 'modern-pro',
    name: 'Modern Pro',
    category: 'Pharma',
    swatchColor: '#006A69',
    accentColor: '#001539',
    tableHeadBg: '#E0F4F3',
    tableHeadText: '#004746',
    badgeBg: '#006A69',
    badgeText: '#FFFFFF',
    paperBg: '#FFFFFF',
    borderColor: '#006A69',
  },
  {
    id: 'minimal-white',
    name: 'Minimal White',
    category: 'Clean',
    swatchColor: '#44474F',
    accentColor: '#1B1B1F',
    tableHeadBg: '#F1F4FA',
    tableHeadText: '#1B1B1F',
    badgeBg: '#E2E8F2',
    badgeText: '#1B1B1F',
    paperBg: '#FFFFFF',
    borderColor: '#C4C6D0',
  },
  {
    id: 'gst-pro',
    name: 'GST Pro',
    category: 'Tax',
    swatchColor: '#102A56',
    accentColor: '#137333',
    tableHeadBg: '#D8E2FF',
    tableHeadText: '#001539',
    badgeBg: '#102A56',
    badgeText: '#FFFFFF',
    paperBg: '#FFFFFF',
    borderColor: '#102A56',
  },
  {
    id: 'elegant-bw',
    name: 'Elegant B&W',
    category: 'Laser',
    swatchColor: '#1B1B1F',
    accentColor: '#44474F',
    tableHeadBg: '#E1E2EC',
    tableHeadText: '#1B1B1F',
    badgeBg: '#1B1B1F',
    badgeText: '#FFFFFF',
    paperBg: '#FFFFFF',
    borderColor: '#1B1B1F',
  },
  { id: 'teal-medico', name: 'Teal Medico', category: 'Pharma', swatchColor: '#0F766E', accentColor: '#134E4A', tableHeadBg: '#CCFBF1', tableHeadText: '#134E4A', badgeBg: '#0F766E', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#0F766E' },
  { id: 'indigo-wholesale', name: 'Indigo Stockist', category: 'Wholesale', swatchColor: '#1E3A8A', accentColor: '#1D4ED8', tableHeadBg: '#DBEAFE', tableHeadText: '#1E3A8A', badgeBg: '#1E3A8A', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#1E3A8A' },
  { id: 'emerald-rx', name: 'Emerald Rx', category: 'Retail', swatchColor: '#047857', accentColor: '#065F46', tableHeadBg: '#D1FAE5', tableHeadText: '#065F46', badgeBg: '#047857', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#047857' },
  { id: 'surgical-slate', name: 'Surgical Slate', category: 'Surgical', swatchColor: '#334155', accentColor: '#0F172A', tableHeadBg: '#E2E8F0', tableHeadText: '#0F172A', badgeBg: '#334155', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#334155' },
  { id: 'amber-hsn', name: 'Amber HSN', category: 'Tax', swatchColor: '#92400E', accentColor: '#B45309', tableHeadBg: '#FEF3C7', tableHeadText: '#78350F', badgeBg: '#92400E', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#92400E' },
  { id: 'cobalt-dispatch', name: 'Cobalt Dispatch', category: 'Wholesale', swatchColor: '#1D4ED8', accentColor: '#1E40AF', tableHeadBg: '#EFF6FF', tableHeadText: '#1E3A8A', badgeBg: '#1D4ED8', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#1D4ED8' },
  { id: 'maroon-ledger', name: 'Maroon Ledger', category: 'Classic', swatchColor: '#881337', accentColor: '#9F1239', tableHeadBg: '#FFE4E6', tableHeadText: '#881337', badgeBg: '#881337', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#881337' },
  { id: 'cyan-clinical', name: 'Cyan Clinical', category: 'Hospital', swatchColor: '#0E7490', accentColor: '#155E75', tableHeadBg: '#CFFAFE', tableHeadText: '#164E63', badgeBg: '#0E7490', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#0E7490' },
  { id: 'charcoal-a5', name: 'Charcoal A5', category: 'Compact', swatchColor: '#27272A', accentColor: '#18181B', tableHeadBg: '#F4F4F5', tableHeadText: '#18181B', badgeBg: '#27272A', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#27272A' },
  { id: 'sage-ayurveda', name: 'Sage Care', category: 'Retail', swatchColor: '#3F6212', accentColor: '#365314', tableHeadBg: '#ECFCCB', tableHeadText: '#365314', badgeBg: '#3F6212', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#3F6212' },
  { id: 'navy-gold', name: 'Navy & Ochre', category: 'Premium', swatchColor: '#0F172A', accentColor: '#B45309', tableHeadBg: '#F8FAFC', tableHeadText: '#0F172A', badgeBg: '#0F172A', badgeText: '#FDE68A', paperBg: '#FFFFFF', borderColor: '#0F172A' },
  { id: 'steel-grid', name: 'Steel Grid', category: 'Wholesale', swatchColor: '#475569', accentColor: '#334155', tableHeadBg: '#F1F5F9', tableHeadText: '#1E293B', badgeBg: '#475569', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#475569' },
  { id: 'violet-depot', name: 'Violet Depot', category: 'Wholesale', swatchColor: '#4C1D95', accentColor: '#5B21B6', tableHeadBg: '#EDE9FE', tableHeadText: '#4C1D95', badgeBg: '#4C1D95', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#4C1D95' },
  { id: 'hospital-blue', name: 'Hospital Care', category: 'Hospital', swatchColor: '#0369A1', accentColor: '#075985', tableHeadBg: '#E0F2FE', tableHeadText: '#0C4A6E', badgeBg: '#0369A1', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#0369A1' },
  { id: 'olive-trade', name: 'Olive Trade', category: 'General', swatchColor: '#4D7C0F', accentColor: '#3F6212', tableHeadBg: '#F7FEE7', tableHeadText: '#365314', badgeBg: '#4D7C0F', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#4D7C0F' },
  { id: 'crimson-h1', name: 'Crimson H1 Alert', category: 'Compliance', swatchColor: '#991B1B', accentColor: '#7F1D1D', tableHeadBg: '#FEE2E2', tableHeadText: '#7F1D1D', badgeBg: '#991B1B', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#991B1B' },
  { id: 'ocean-b2b', name: 'Ocean B2B', category: 'Wholesale', swatchColor: '#0284C7', accentColor: '#0369A1', tableHeadBg: '#F0F9FF', tableHeadText: '#075985', badgeBg: '#0284C7', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#0284C7' },
  { id: 'bronze-classic', name: 'Bronze Classic', category: 'Classic', swatchColor: '#78350F', accentColor: '#92400E', tableHeadBg: '#FEF3C7', tableHeadText: '#78350F', badgeBg: '#78350F', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#78350F' },
  { id: 'graphite-mono', name: 'Graphite Mono', category: 'Laser', swatchColor: '#374151', accentColor: '#111827', tableHeadBg: '#F3F4F6', tableHeadText: '#111827', badgeBg: '#374151', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#374151' },
  { id: 'mint-pharmacy', name: 'Mint Pharmacy', category: 'Retail', swatchColor: '#059669', accentColor: '#047857', tableHeadBg: '#ECFDF5', tableHeadText: '#065F46', badgeBg: '#059669', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#059669' },
  { id: 'sapphire-gst', name: 'Sapphire GST', category: 'Tax', swatchColor: '#1E40AF', accentColor: '#1D4ED8', tableHeadBg: '#E0E7FF', tableHeadText: '#1E3A8A', badgeBg: '#1E40AF', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#1E40AF' },
  { id: 'warm-ivory', name: 'Warm Ivory', category: 'Classic', swatchColor: '#482000', accentColor: '#7A4100', tableHeadBg: '#FEF7E0', tableHeadText: '#482000', badgeBg: '#482000', badgeText: '#FFFFFF', paperBg: '#FFFDF7', borderColor: '#7A4100' },
  { id: 'metro-compact', name: 'Metro Compact', category: 'Compact', swatchColor: '#0F766E', accentColor: '#001539', tableHeadBg: '#F1F4FA', tableHeadText: '#001539', badgeBg: '#001539', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#0F766E' },
  { id: 'dotmatrix-80', name: 'Dot-Matrix 80Col', category: 'Thermal', swatchColor: '#111827', accentColor: '#374151', tableHeadBg: '#E5E7EB', tableHeadText: '#111827', badgeBg: '#111827', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#111827' },
  { id: 'tally-standard', name: 'Tally Standard', category: 'Accounting', swatchColor: '#166534', accentColor: '#14532D', tableHeadBg: '#DCFCE7', tableHeadText: '#14532D', badgeBg: '#166534', badgeText: '#FFFFFF', paperBg: '#FFFFFF', borderColor: '#166534' },
];

export const InvoicePrintPreviewView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemNameLabel,
    workspace,
    selectedInvoiceId,
    setSelectedInvoiceId,
    printThemeId,
    setPrintThemeId,
    createChallanFromInvoice,
    navigate,
    showToast,
    t,
  } = useApp();

  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [docType, setDocType] = useState<'invoice' | 'quotation' | 'challan'>('invoice');
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [challanModalOpen, setChallanModalOpen] = useState(false);
  const [challanForm, setChallanForm] = useState({
    challanNo: '',
    date: '05/12/2026',
    vehicleNo: 'MH-04-DK-4412',
    receiverName: '',
  });

  const [showLogo, setShowLogo] = useState(true);
  const [showBank, setShowBank] = useState(activeFirm.printBankDetails !== false);
  const [showSignatory, setShowSignatory] = useState(true);
  const [showDrugLicence, setShowDrugLicence] = useState(isPharmacy);

  useEffect(() => {
    setShowDrugLicence(isPharmacy);
  }, [isPharmacy]);

  useEffect(() => {
    setShowBank(activeFirm.printBankDetails !== false);
  }, [activeFirm.id, activeFirm.printBankDetails]);

  const firmHasLogo = Boolean(activeFirm.logoDataUrl?.trim());
  const canShowLogo = showLogo && firmHasLogo;
  const firmHasBank = hasAnyBankDetails(activeFirm);
  const canShowBank = shouldPrintBankDetails(activeFirm, showBank);
  const bankParts = formatBankDetailsParts(activeFirm);

  const activeTheme = useMemo(
    () => INVOICE_THEMES.find((th) => th.id === printThemeId) || INVOICE_THEMES[0],
    [printThemeId]
  );

  const invoice = useMemo(
    () =>
      workspace.salesInvoices.find((i) => i.id === selectedInvoiceId) ||
      workspace.salesInvoices[0],
    [workspace.salesInvoices, selectedInvoiceId]
  );

  // Determine active columns + auto-hidden empty columns + enabled custom columns
  const columnAnalysis = useMemo(() => {
    if (!invoice) {
      return {
        profile: workspace.columnProfiles.pharma || [],
        visibleCustomCols: [] as typeof workspace.columnProfiles.pharma,
        visibleIds: new Set<string>(['medicineName', 'batchExpiry', 'mrp', 'gst']),
        hiddenNotices: [] as string[],
      };
    }
    const profile = workspace.columnProfiles[invoice.formMode] || workspace.columnProfiles.pharma;
    const enabled = new Set(profile.filter((c) => c.visible).map((c) => c.id));
    const hiddenNotices: string[] = [];

    const hasOldMrp = enabled.has('oldMrp') && invoice.items.some((i) => i.oldMrp > 0);
    if (!hasOldMrp) hiddenNotices.push('Old MRP');

    const hasSplDisc = invoice.items.some((i) => (i.splDiscPercent || 0) > 0);
    if (!hasSplDisc) hiddenNotices.push('Special Disc%');

    const hasGenDisc = enabled.has('genDisc') && invoice.items.some((i) => (i.genDiscPercent || 0) > 0);
    if (!enabled.has('genDisc') || !hasGenDisc) {
      if (!hasGenDisc) hiddenNotices.push('Gen Disc%');
    }

    const visibleIds = new Set<string>();
    profile.forEach((c) => {
      if (c.id === 'splDisc') {
        if (hasSplDisc) visibleIds.add('splDisc');
        return;
      }
      if (!c.visible) return;
      if (c.id === 'oldMrp' && !hasOldMrp) return;
      if (c.id === 'genDisc' && !hasGenDisc) return;
      visibleIds.add(c.id);
    });
    if (hasSplDisc) visibleIds.add('splDisc');

    const visibleCustomCols = profile.filter((c) => c.visible && c.isCustom);

    return { profile, visibleCustomCols, visibleIds, hiddenNotices };
  }, [invoice, workspace.columnProfiles]);

  const activeQuote = workspace.quotations[0];
  const activeChallan = workspace.challans[0];

  const buildCurrentDocPDF = (): { filename: string; blob: Blob; title: string } | null => {
    if (docType === 'quotation' && activeQuote) {
      return {
        filename: `${activeQuote.quoteNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateQuotationPDFBlob(activeFirm, activeQuote, {
          showLogo: canShowLogo,
          showDrugLicence,
        }),
        title: `Quotation ${activeQuote.quoteNo}`,
      };
    }
    if (docType === 'challan' && activeChallan) {
      return {
        filename: `${activeChallan.challanNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateChallanPDFBlob(activeFirm, activeChallan, {
          showLogo: canShowLogo,
          showDrugLicence,
        }),
        title: `Delivery Challan ${activeChallan.challanNo}`,
      };
    }
    if (invoice) {
      return {
        filename: `${invoice.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateInvoicePDFBlob(activeFirm, invoice, columnAnalysis.profile, {
          showBank: canShowBank,
          showSignatory,
          showDrugLicence,
          showLogo: canShowLogo,
        }),
        title: `Tax Invoice ${invoice.invoiceNo}`,
      };
    }
    return null;
  };

  const handleDownloadPDF = async () => {
    try {
      const built = buildCurrentDocPDF();
      if (!built) {
        showToast('No document available to export as PDF');
        return;
      }
      await downloadPDFBlob(built.filename, built.blob);
      showToast(`Downloaded ${built.filename}`);
    } catch {
      showToast('Unable to generate PDF');
    }
  };

  const handleShare = async () => {
    try {
      const built = buildCurrentDocPDF();
      if (!built) {
        showToast('No document available to share');
        return;
      }
      const result = await shareFileNatively(
        built.filename,
        built.blob,
        built.title,
        `${activeFirm.name} · ${built.title}`
      );
      showToast(result === 'shared' ? `Shared ${built.title}` : `Downloaded ${built.filename} to share`);
    } catch {
      showToast('Unable to share PDF');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const openChallanFromPreview = () => {
    if (!invoice) return;
    setChallanForm({
      challanNo: `DC-2026-${String(88 + workspace.challans.length + 1).padStart(3, '0')}`,
      date: invoice.date || '05/12/2026',
      vehicleNo: 'MH-04-DK-4412',
      receiverName: invoice.customerName,
    });
    setChallanModalOpen(true);
  };

  const handleConfirmChallanFromPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    createChallanFromInvoice(invoice, challanForm);
    setChallanModalOpen(false);
  };

  const toggleItems = [
    { label: firmHasLogo ? 'Firm Logo' : 'Firm Logo (Not Uploaded)', val: showLogo, set: setShowLogo },
    { label: firmHasBank ? 'Bank Details' : 'Bank Details (Not Set)', val: showBank, set: setShowBank },
    { label: 'Signatory', val: showSignatory, set: setShowSignatory },
    ...(isPharmacy ? [{ label: 'Drug Licence', val: showDrugLicence, set: setShowDrugLicence }] : []),
  ];
  const visibleCountSummary = toggleItems.filter((el) => el.val).length;

  return (
    <LayoutShell
      title={t('Print Preview & Themes', 'प्रिंट प्रीव्यू और थीम्स')}
      subtitle={`${invoice?.invoiceNo || activeFirm.invoicePrefix} · ${INVOICE_THEMES.length} Templates`}
      backTo="sales-invoice"
      headerRight={
        <div className="flex items-center gap-1.5">
          {docType === 'invoice' && invoice && (
            <button
              type="button"
              onClick={openChallanFromPreview}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                local_shipping
              </span>
              <span className="hidden sm:inline">Generate Challan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('column-manager')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              tune
            </span>
            <span>Layout</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center justify-center gap-1 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-label-md"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              share
            </span>
            <span>Share PDF</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center justify-center gap-1 py-2.5 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-md"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Save PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center justify-center gap-1 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-md"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              print
            </span>
            <span>Print</span>
          </button>
        </div>
      }
    >
      {/* Unified Billing & Dispatch Docs Quick Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Tax, Quote, Challan, CN/DN &amp; Letter Pad
        </span>
        <div className="flex items-center gap-2">
          {workspace.salesInvoices.length > 1 && docType === 'invoice' && (
            <select
              value={invoice?.id ?? ''}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className="px-2 py-1 rounded-sm border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-[11px]"
            >
              {workspace.salesInvoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNo} ({inv.customerName})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => navigate('billing-docs')}
            className="text-label-sm text-light-primary dark:text-dark-primary font-semibold underline shrink-0"
          >
            Open Hub
          </button>
        </div>
      </div>

      {/* Document Type Switcher + Paper & Orientation Controls */}
      <section className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          {(
            [
              { id: 'invoice', label: 'Tax Invoice' },
              { id: 'quotation', label: 'Quotation' },
              { id: 'challan', label: 'Challan' },
            ] as const
          ).map((dt) => (
            <button
              key={dt.id}
              type="button"
              onClick={() => setDocType(dt.id)}
              className={`px-2.5 py-1 rounded-sm text-label-sm transition-colors ${
                docType === dt.id
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {dt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(['A4', 'A5'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={`px-3 py-1 rounded-sm text-label-sm transition-colors ${
                  paperSize === sz
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
          <div className="inline-flex p-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(['portrait', 'landscape'] as const).map((or) => (
              <button
                key={or}
                type="button"
                onClick={() => setOrientation(or)}
                className={`px-2.5 py-1 rounded-sm text-label-sm capitalize transition-colors ${
                  orientation === or
                    ? 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-semibold'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {or}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Theme Gallery Strip (30 Templates) */}
      <section className="no-print flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <h2 className="font-body text-label-md text-light-on-surface dark:text-dark-on-surface">
            Invoice Theme Gallery ({INVOICE_THEMES.length} Templates)
          </h2>
          <div className="flex items-center gap-3">
            <span className="text-label-sm text-light-secondary dark:text-dark-secondary font-semibold">
              {activeTheme.name}
            </span>
            <button
              type="button"
              onClick={() => setShowAllThemes(true)}
              className="text-label-sm text-light-primary dark:text-dark-primary underline"
            >
              All 30 Themes
            </button>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          {INVOICE_THEMES.slice(0, 8).map((th) => {
            const selected = th.id === activeTheme.id;
            return (
              <button
                key={th.id}
                type="button"
                onClick={() => setPrintThemeId(th.id)}
                className={`shrink-0 w-24 p-2 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-left transition-all ${
                  selected
                    ? 'border-2 border-light-primary dark:border-dark-primary shadow-sm'
                    : 'border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60'
                }`}
              >
                <div
                  className="h-10 rounded-sm mb-1.5 flex items-end p-1 border border-black/10"
                  style={{ backgroundColor: th.swatchColor }}
                >
                  <div
                    className="w-full h-1.5 rounded-sm"
                    style={{ backgroundColor: th.tableHeadBg }}
                  />
                </div>
                <span
                  className={`block text-label-sm truncate ${
                    selected
                      ? 'text-light-primary dark:text-dark-primary font-bold'
                      : 'text-light-on-surface dark:text-dark-on-surface'
                  }`}
                >
                  {th.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Auto-Fit Dynamic Column Notice */}
      {columnAnalysis.hiddenNotices.length > 0 && (
        <div className="no-print px-3 py-2 rounded-md bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-center gap-2">
          <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
            auto_awesome
          </span>
          <p className="font-body text-body-sm">
            {columnAnalysis.hiddenNotices.length} empty/optional column
            {columnAnalysis.hiddenNotices.length > 1 ? 's' : ''} ({columnAnalysis.hiddenNotices.join(', ')}) auto-hidden from print.
          </p>
        </div>
      )}

      {/* Live Printable Invoice / Document Paper Preview */}
      <div className="flex justify-center">
        <article
          className={`print-only-sheet w-full rounded-md border shadow-sm text-light-on-surface flex flex-col gap-2.5 transition-all ${
            paperSize === 'A5' ? 'max-w-[340px] md:max-w-[520px] p-3' : orientation === 'landscape' ? 'max-w-full p-5' : 'max-w-[420px] md:max-w-[720px] p-4'
          }`}
          style={{
            backgroundColor: activeTheme.paperBg,
            borderColor: activeTheme.borderColor,
          }}
        >
          {/* Firm Header */}
          <div
            className="flex items-start justify-between gap-3 pb-2.5 border-b-2"
            style={{ borderColor: activeTheme.borderColor }}
          >
            <div className="flex items-start gap-2.5">
              {canShowLogo && activeFirm.logoDataUrl && (
                <img
                  src={activeFirm.logoDataUrl}
                  alt={`${activeFirm.name} logo`}
                  className="w-11 h-11 rounded-sm object-contain bg-white border border-black/10 p-0.5 shrink-0"
                />
              )}
              <div>
                <h3
                  className="font-headline text-title-md uppercase leading-tight"
                  style={{ color: activeTheme.swatchColor }}
                >
                  {activeFirm.name}
                </h3>
                <p className="text-[11px] text-light-on-surface-variant">{activeFirm.address}</p>
                <p className="font-mono text-[10px] text-light-on-surface-variant">
                  GSTIN: {activeFirm.gstin || 'URP'}
                  {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
                </p>
                {(activeFirm.phone || activeFirm.email) && (
                  <p className="text-[10px] text-light-on-surface-variant">
                    {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span
                className="px-2 py-0.5 rounded-sm text-[10px] font-semibold inline-block"
                style={{ backgroundColor: activeTheme.badgeBg, color: activeTheme.badgeText }}
              >
                {docType === 'quotation'
                  ? 'QUOTATION / ESTIMATE'
                  : docType === 'challan'
                  ? 'DELIVERY CHALLAN'
                  : 'TAX INVOICE'}
              </span>
              <p className="font-mono text-[10px] mt-1 text-light-on-surface">
                {docType === 'quotation'
                  ? activeQuote?.quoteNo || 'No Quotation'
                  : docType === 'challan'
                  ? activeChallan?.challanNo || 'No Challan'
                  : invoice?.invoiceNo || `${activeFirm.invoicePrefix}0001`}
              </p>
              <p className="text-[10px] text-light-on-surface-variant">
                {docType === 'challan' ? activeChallan?.date : invoice?.date || '05/12/2026'} · {paperSize}
              </p>
            </div>
          </div>

          {docType === 'quotation' && activeQuote && (
            <div className="px-2 py-1 rounded-sm bg-light-surface-container-low text-[10px] text-light-on-surface-variant">
              Estimate Valid Till: {activeQuote.validTill} · Non-Tax Proforma Quote (No Stock Deduction)
            </div>
          )}
          {docType === 'challan' && activeChallan && (
            <div className="px-2 py-1 rounded-sm bg-light-surface-container-low text-[10px] text-light-on-surface-variant">
              Transport: {activeChallan.vehicleNo} · Receiver: {activeChallan.receiverName} ({activeChallan.status})
            </div>
          )}

          {/* Buyer Details */}
          <div className="flex justify-between text-[11px] pb-2 border-b border-light-outline-variant">
            <div>
              <span className="font-semibold" style={{ color: activeTheme.swatchColor }}>
                Billed To:{' '}
              </span>
              {docType === 'quotation'
                ? activeQuote?.customerName || 'No Quotation Party'
                : invoice?.customerName || 'Walk-in / No Invoice Yet'}
              <p className="font-mono text-[10px] text-light-on-surface-variant">
                GSTIN: {invoice?.customerGstin || 'URP'}
                {isPharmacy && showDrugLicence && invoice?.customerDl ? ` · DL: ${invoice.customerDl}` : ''}
              </p>
              {(invoice?.customerPhone || invoice?.customerEmail) && (
                <p className="text-[10px] text-light-on-surface-variant">
                  {[invoice.customerPhone, invoice.customerEmail].filter(Boolean).join(' · ')}
                </p>
              )}
              {docType === 'invoice' && Boolean(invoice?.prescriber?.trim()) && (
                <p className="text-[10px] text-light-on-surface">
                  <strong className="text-light-on-surface-variant">Prescribed By:</strong>{' '}
                  {invoice!.prescriber!.trim()}
                </p>
              )}
            </div>
            <div className="text-right">
              <span className="font-semibold">{invoice?.paymentMode || 'Credit'}</span>
              <p className="text-[10px] text-light-on-surface-variant">
                {invoice?.supplyType === 'inter' ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
              </p>
              <p className="text-[9px] text-light-on-surface-variant">
                {invoice?.taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}
              </p>
            </div>
          </div>

          {/* Optional Remarks / Order Reference Row (only rendered when filled) */}
          {docType === 'invoice' &&
            invoice &&
            Boolean(invoice.orderNo?.trim() || invoice.orderDate?.trim() || invoice.remarks?.trim()) && (
              <div className="px-2 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant/60 text-[10px] text-light-on-surface flex flex-wrap items-center gap-x-3 gap-y-0.5">
                {invoice.orderNo?.trim() && (
                  <span>
                    <strong className="text-light-on-surface-variant">Order No:</strong>{' '}
                    <span className="font-mono">{invoice.orderNo.trim()}</span>
                  </span>
                )}
                {invoice.orderDate?.trim() && (
                  <span>
                    <strong className="text-light-on-surface-variant">Order Date:</strong>{' '}
                    <span className="font-mono">{invoice.orderDate.trim()}</span>
                  </span>
                )}
                {invoice.remarks?.trim() && (
                  <span>
                    <strong className="text-light-on-surface-variant">Remarks:</strong>{' '}
                    {invoice.remarks.trim()}
                  </span>
                )}
              </div>
            )}

          {/* Dynamic Auto-Fitted Print Table */}
          <div className="overflow-x-auto">
            {docType === 'invoice' && invoice && (
              <table className="w-full text-left border-collapse text-[10px] md:text-[11px] tabular-nums">
                <thead>
                  <tr
                    className="border-b border-light-outline-variant"
                    style={{ backgroundColor: activeTheme.tableHeadBg, color: activeTheme.tableHeadText }}
                  >
                    <th className="py-1.5 px-1.5">{itemNameLabel}</th>
                    {columnAnalysis.visibleIds.has('mfg') && <th className="py-1.5 px-1.5">Mfg</th>}
                    {columnAnalysis.visibleIds.has('pack') && <th className="py-1.5 px-1.5">Pack</th>}
                    {columnAnalysis.visibleIds.has('batchExpiry') && (
                      <>
                        <th className="py-1.5 px-1.5">Batch</th>
                        <th className="py-1.5 px-1.5">Exp</th>
                      </>
                    )}
                    {columnAnalysis.visibleIds.has('hsn') && <th className="py-1.5 px-1.5">HSN</th>}
                    <th className="py-1.5 px-1.5 text-right">Qty</th>
                    {columnAnalysis.visibleIds.has('mrp') && <th className="py-1.5 px-1.5 text-right">MRP</th>}
                    <th className="py-1.5 px-1.5 text-right">Rate</th>
                    {columnAnalysis.visibleIds.has('genDisc') && <th className="py-1.5 px-1.5 text-right">Disc%</th>}
                    {columnAnalysis.visibleIds.has('splDisc') && <th className="py-1.5 px-1.5 text-right">Spl%</th>}
                    {columnAnalysis.visibleIds.has('gst') && <th className="py-1.5 px-1.5 text-right">GST%</th>}
                    <th className="py-1.5 px-1.5 text-right">GST Amt</th>
                    <th className="py-1.5 px-1.5 text-right">Gross Amt</th>
                    {columnAnalysis.visibleCustomCols.map((cc) => (
                      <th key={cc.id} className="py-1.5 px-1.5">
                        {cc.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/50">
                  {invoice.items.map((item) => {
                    const base = item.qty * item.rate;
                    const afterGen = base * (1 - (item.genDiscPercent || 0) / 100);
                    const splPct = Math.max(0, item.splDiscPercent || 0);
                    const afterDisc = splPct > 0 ? afterGen * (1 - splPct / 100) : afterGen;
                    const taxable =
                      invoice.taxMode === 'incl'
                        ? afterDisc / (1 + item.gstPercent / 100)
                        : afterDisc;
                    const gstAmt =
                      invoice.taxMode === 'incl'
                        ? afterDisc - taxable
                        : afterDisc * (item.gstPercent / 100);
                    const grossAmt = invoice.taxMode === 'incl' ? afterDisc : afterDisc + gstAmt;
                    return (
                      <tr key={item.id}>
                        <td className="py-1.5 px-1.5 font-medium">{item.medicineName}</td>
                        {columnAnalysis.visibleIds.has('mfg') && (
                          <td className="py-1.5 px-1.5 text-light-on-surface-variant">{item.mfg}</td>
                        )}
                        {columnAnalysis.visibleIds.has('pack') && <td className="py-1.5 px-1.5">{item.pack}</td>}
                        {columnAnalysis.visibleIds.has('batchExpiry') && (
                          <>
                            <td className="py-1.5 px-1.5 font-mono">{item.batchNo || '-'}</td>
                            <td className="py-1.5 px-1.5">{item.expiry || '-'}</td>
                          </>
                        )}
                        {columnAnalysis.visibleIds.has('hsn') && (
                          <td className="py-1.5 px-1.5 font-mono">{item.hsn}</td>
                        )}
                        <td className="py-1.5 px-1.5 text-right">
                          {item.qty}
                          {item.freeQty > 0 ? `+${item.freeQty}` : ''}
                        </td>
                        {columnAnalysis.visibleIds.has('mrp') && (
                          <td className="py-1.5 px-1.5 text-right">{item.mrp.toFixed(2)}</td>
                        )}
                        <td className="py-1.5 px-1.5 text-right">{item.rate.toFixed(2)}</td>
                        {columnAnalysis.visibleIds.has('genDisc') && (
                          <td className="py-1.5 px-1.5 text-right">{item.genDiscPercent}%</td>
                        )}
                        {columnAnalysis.visibleIds.has('splDisc') && (
                          <td className="py-1.5 px-1.5 text-right">{item.splDiscPercent}%</td>
                        )}
                        {columnAnalysis.visibleIds.has('gst') && (
                          <td className="py-1.5 px-1.5 text-right">{item.gstPercent}%</td>
                        )}
                        <td className="py-1.5 px-1.5 text-right text-light-secondary">{gstAmt.toFixed(2)}</td>
                        <td className="py-1.5 px-1.5 text-right font-semibold">{grossAmt.toFixed(2)}</td>
                        {columnAnalysis.visibleCustomCols.map((cc) => (
                          <td key={cc.id} className="py-1.5 px-1.5">
                            {item.customValues?.[cc.id] || '-'}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {docType === 'quotation' && activeQuote && (
              <table className="w-full text-left border-collapse text-[10px] md:text-[11px] tabular-nums">
                <thead>
                  <tr
                    className="border-b border-light-outline-variant"
                    style={{ backgroundColor: activeTheme.tableHeadBg, color: activeTheme.tableHeadText }}
                  >
                    <th className="py-1.5 px-1.5">Item</th>
                    <th className="py-1.5 px-1.5">Pack</th>
                    <th className="py-1.5 px-1.5 text-right">Qty</th>
                    <th className="py-1.5 px-1.5 text-right">Rate</th>
                    <th className="py-1.5 px-1.5 text-right">Disc%</th>
                    <th className="py-1.5 px-1.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/50">
                  {activeQuote.items.map((qi) => (
                    <tr key={qi.id}>
                      <td className="py-1.5 px-1.5 font-medium">{qi.name}</td>
                      <td className="py-1.5 px-1.5">{qi.pack}</td>
                      <td className="py-1.5 px-1.5 text-right">{qi.qty}</td>
                      <td className="py-1.5 px-1.5 text-right">{qi.rate.toFixed(2)}</td>
                      <td className="py-1.5 px-1.5 text-right">{qi.discPercent}%</td>
                      <td className="py-1.5 px-1.5 text-right font-semibold">{qi.total.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {docType === 'challan' && activeChallan && (
              <table className="w-full text-left border-collapse text-[10px] md:text-[11px] tabular-nums">
                <thead>
                  <tr
                    className="border-b border-light-outline-variant"
                    style={{ backgroundColor: activeTheme.tableHeadBg, color: activeTheme.tableHeadText }}
                  >
                    <th className="py-1.5 px-1.5">Item</th>
                    <th className="py-1.5 px-1.5">Batch</th>
                    <th className="py-1.5 px-1.5">Pack</th>
                    <th className="py-1.5 px-1.5 text-right">Dispatch Qty</th>
                    <th className="py-1.5 px-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant/50">
                  {activeChallan.items.map((ci) => (
                    <tr key={ci.id}>
                      <td className="py-1.5 px-1.5 font-medium">{ci.name}</td>
                      <td className="py-1.5 px-1.5 font-mono">{ci.batchNo}</td>
                      <td className="py-1.5 px-1.5">{ci.pack}</td>
                      <td className="py-1.5 px-1.5 text-right font-semibold">{ci.qty}</td>
                      <td className="py-1.5 px-1.5">{ci.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Amount in Words */}
          {docType === 'invoice' && invoice && (
            <p className="text-[10px] text-light-on-surface-variant bg-light-surface-container-low px-2 py-1 rounded-sm">
              <strong>Rupees:</strong> {numberToIndianWords(invoice.grandTotal)}
            </p>
          )}

          {/* Footer Totals & Signatory */}
          <div className="pt-2 border-t border-light-outline-variant flex items-end justify-between gap-2 text-[10px]">
            <div>
              {canShowBank && bankParts.length > 0 && (
                <p className="font-semibold" style={{ color: activeTheme.swatchColor }}>
                  {bankParts.join(' · ')}
                </p>
              )}
              <p className="text-light-on-surface-variant">{activeFirm.jurisdiction}</p>
            </div>
            <div className="text-right">
              {docType === 'invoice' && invoice && (
                <>
                  {((invoice.genDiscountAmt || 0) > 0 || (invoice.splDiscountAmt || 0) > 0) && (
                    <p className="text-light-secondary tabular-nums">
                      {[
                        (invoice.genDiscountAmt || 0) > 0
                          ? `Gen Disc -${formatINR(invoice.genDiscountAmt)}`
                          : null,
                        (invoice.splDiscountAmt || 0) > 0
                          ? `Special Disc -${formatINR(invoice.splDiscountAmt)}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <p className="text-light-on-surface-variant tabular-nums">
                    {invoice.supplyType === 'inter'
                      ? `IGST ${formatINR(invoice.igstAmt)}`
                      : `CGST ${formatINR(invoice.cgstAmt)} · SGST ${formatINR(invoice.sgstAmt)}`}
                  </p>
                </>
              )}
              <p
                className="font-headline text-title-md tabular-nums"
                style={{ color: activeTheme.swatchColor }}
              >
                Total:{' '}
                {docType === 'quotation'
                  ? formatINR(activeQuote?.totalAmount ?? 0)
                  : docType === 'challan'
                  ? `${activeChallan?.items.reduce((s, i) => s + i.qty, 0) ?? 0} Units`
                  : formatINR(invoice?.grandTotal ?? 0)}
              </p>
              {showSignatory && (
                <p className="text-[9px] text-light-on-surface-variant mt-1">
                  For {activeFirm.name} · Authorized Signatory
                </p>
              )}
            </div>
          </div>
        </article>
      </div>

      {/* Show / Hide Print Elements */}
      <section className="no-print p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-body text-label-md text-light-on-surface dark:text-dark-on-surface">
            {isPharmacy ? 'Header Logo · Bank · Signature · DL' : 'Header Logo · Bank · Signature'}
          </span>
          <span className="font-body text-label-sm text-light-secondary dark:text-dark-secondary">
            {visibleCountSummary === toggleItems.length
              ? 'All Visible'
              : `${visibleCountSummary}/${toggleItems.length} Visible`}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {toggleItems.map((el) => (
            <button
              key={el.label}
              type="button"
              onClick={() => el.set(!el.val)}
              className={`px-2.5 py-1 rounded-md text-label-sm border transition-colors inline-flex items-center gap-1 ${
                el.val
                  ? 'bg-light-secondary-container text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
                  : 'bg-light-surface-container text-light-on-surface-variant border-light-outline-variant dark:bg-dark-surface-container'
              }`}
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                {el.val ? 'check_box' : 'check_box_outline_blank'}
              </span>
              <span>{el.label}</span>
            </button>
          ))}
        </div>
        {(!firmHasBank || !firmHasLogo) && (
          <div className="flex flex-col gap-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {!firmHasLogo && (
              <p>
                No business logo uploaded for this firm. Upload a logo in Edit Business Profile to print it in the document header (hidden cleanly when blank).
              </p>
            )}
            {!firmHasBank && (
              <p>
                No bank details saved for this business. Add Bank Name, Account No, IFSC, or Branch in Edit Business Profile to print them on invoices.
              </p>
            )}
          </div>
        )}
      </section>

      {/* All 30 Themes Modal */}
      <Modal
        open={showAllThemes}
        title="30 Professional Invoice Templates"
        onClose={() => setShowAllThemes(false)}
        maxWidthClass="max-w-2xl"
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {INVOICE_THEMES.map((th, idx) => {
            const selected = th.id === activeTheme.id;
            return (
              <button
                key={th.id}
                type="button"
                onClick={() => {
                  setPrintThemeId(th.id);
                  setShowAllThemes(false);
                }}
                className={`p-2.5 rounded-md text-left transition-all ${
                  selected
                    ? 'border-2 border-light-primary dark:border-dark-primary bg-light-surface-container-low dark:bg-dark-surface-container'
                    : 'border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60'
                }`}
              >
                <div
                  className="h-9 rounded-sm mb-1.5 flex items-end justify-between p-1.5"
                  style={{ backgroundColor: th.swatchColor }}
                >
                  <span className="text-[9px] text-white font-mono">#{idx + 1}</span>
                  <span
                    className="px-1 rounded-sm text-[8px] font-semibold"
                    style={{ backgroundColor: th.tableHeadBg, color: th.tableHeadText }}
                  >
                    {th.category}
                  </span>
                </div>
                <p className="text-label-sm font-semibold truncate">{th.name}</p>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Generate Delivery Challan Directly from Tax Invoice */}
      <Modal
        open={challanModalOpen}
        title="Generate Delivery Challan"
        subtitle={invoice ? `Linked to ${invoice.invoiceNo} · ${invoice.items.length} item(s)` : undefined}
        onClose={() => setChallanModalOpen(false)}
        fullScreenMobile
        stickyFooter={
          <button
            type="submit"
            form="preview-challan-form"
            className="w-full min-h-[50px] rounded-xl bg-light-secondary text-light-on-secondary text-title-sm font-bold shadow-sm"
          >
            Create Delivery Challan
          </button>
        }
      >
        <form id="preview-challan-form" onSubmit={handleConfirmChallanFromPreview} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Challan No
              </span>
              <input
                required
                type="text"
                value={challanForm.challanNo}
                onChange={(e) => setChallanForm((f) => ({ ...f, challanNo: e.target.value }))}
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Dispatch Date
              </span>
              <input
                required
                type="text"
                value={challanForm.date}
                onChange={(e) => setChallanForm((f) => ({ ...f, date: e.target.value }))}
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Vehicle / Transport Number *
            </span>
            <input
              required
              type="text"
              value={challanForm.vehicleNo}
              onChange={(e) => setChallanForm((f) => ({ ...f, vehicleNo: e.target.value }))}
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px]"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Receiver Name *
            </span>
            <input
              required
              type="text"
              value={challanForm.receiverName}
              onChange={(e) => setChallanForm((f) => ({ ...f, receiverName: e.target.value }))}
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
            />
          </label>
        </form>
      </Modal>
    </LayoutShell>
  );
};
