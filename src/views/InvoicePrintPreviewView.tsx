import React, { useEffect, useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import {
  getInvoiceAccentById,
  getInvoiceTemplateById,
  INVOICE_ACCENT_PALETTES,
  INVOICE_TEMPLATES,
  InvoiceAccentPalette,
  InvoiceTemplateSpec,
} from '../data/invoiceTemplates';
import { formatBankDetailsParts, hasAnyBankDetails, shouldPrintBankDetails } from '../types';
import { formatINR, numberToIndianWords } from '../utils/formatters';
import {
  downloadPDFBlob,
  generateChallanPDFBlob,
  generateInvoicePDFBlob,
  generateQuotationPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';
import { triggerActionFeedback, triggerHaptic } from '../utils/haptics';
import { buildDigitalInvoiceUrl, generateQrDataUrl } from '../utils/qrCodeUtils';

const TEMPLATE_CATEGORIES: Array<'All' | InvoiceTemplateSpec['category']> = [
  'All',
  'Pharmacy & Wholesale',
  'Tally / ERP Classic',
  'Modern Executive',
  'Compact / A5 & Retail',
];

const TemplateMiniThumb: React.FC<{
  template: InvoiceTemplateSpec;
  accent: InvoiceAccentPalette;
}> = ({ template, accent }) => {
  const frameClass =
    template.frameStyle === 'double-frame'
      ? 'border-[3px] border-double rounded-none'
      : template.frameStyle === 'rounded-card'
        ? 'border rounded-lg'
        : template.frameStyle === 'top-bar-only'
          ? 'border border-black/15 border-t-[4px] rounded-none'
          : template.frameStyle === 'left-accent-bar'
            ? 'border border-black/15 border-l-[4px] rounded-r-md'
            : template.frameStyle === 'borderless-clean'
              ? 'border border-black/10 rounded-none'
              : 'border-2 rounded-none';

  return (
    <div
      className={`h-14 w-full overflow-hidden flex flex-col justify-between p-1.5 mb-1.5 ${frameClass}`}
      style={{
        backgroundColor: template.paperTint,
        borderColor:
          template.frameStyle === 'borderless-clean' ? '#CBD5E1' : accent.primary,
      }}
    >
      {/* Mini Header Schematic */}
      {template.headerLayout === 'banner-solid' ? (
        <div
          className="h-3.5 -mx-1.5 -mt-1.5 px-1.5 flex items-center justify-between"
          style={{ backgroundColor: accent.primary }}
        >
          <span className="w-8 h-1 rounded-sm bg-white/90" />
          <span className="w-4 h-1 rounded-sm bg-white/60" />
        </div>
      ) : template.headerLayout === 'centered-crest' ? (
        <div className="flex flex-col items-center gap-0.5 pb-1 border-b" style={{ borderColor: accent.primary }}>
          <span className="w-10 h-1.5 rounded-sm" style={{ backgroundColor: accent.primary }} />
          <span className="w-6 h-0.5 bg-slate-400" />
        </div>
      ) : template.headerLayout === 'double-border' ? (
        <div
          className="flex items-center justify-between pb-1 border-b-2 border-double"
          style={{ borderColor: accent.primary }}
        >
          <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: accent.primary }} />
          <span className="px-1 py-0.5 text-[6px] font-bold text-white" style={{ backgroundColor: accent.primary }}>
            GST
          </span>
        </div>
      ) : template.headerLayout === 'corner-badge' ? (
        <div className="flex items-start justify-between">
          <span className="w-8 h-1.5 rounded-sm mt-0.5" style={{ backgroundColor: accent.primary }} />
          <span
            className="w-5 h-2.5 rounded-full"
            style={{ backgroundColor: accent.primary }}
          />
        </div>
      ) : template.headerLayout === 'boxed-grid' ? (
        <div className="grid grid-cols-2 border" style={{ borderColor: accent.primary }}>
          <div className="p-0.5 border-r" style={{ borderColor: accent.primary }}>
            <span className="block w-6 h-1" style={{ backgroundColor: accent.primary }} />
          </div>
          <div className="p-0.5 flex justify-end">
            <span className="block w-4 h-1 bg-slate-400" />
          </div>
        </div>
      ) : template.headerLayout === 'thermal-compact' ? (
        <div className="flex flex-col items-center gap-0.5 pb-0.5 border-b border-dashed border-slate-500">
          <span className="w-10 h-1 bg-slate-800" />
          <span className="w-7 h-0.5 bg-slate-400" />
        </div>
      ) : (
        <div className="flex items-center justify-between pb-1 border-b border-slate-300">
          <span className="w-8 h-1.5 rounded-sm" style={{ backgroundColor: accent.primary }} />
          <span className="w-4 h-1 bg-slate-400" />
        </div>
      )}

      {/* Mini Table Schematic */}
      <div className="flex flex-col gap-0.5 mt-1">
        <div
          className="h-1.5 w-full rounded-[1px]"
          style={{
            backgroundColor:
              template.tableStyle === 'solid-header'
                ? accent.primary
                : template.tableStyle === 'minimal-lines'
                  ? 'transparent'
                  : accent.softBg,
            borderBottom:
              template.tableStyle === 'minimal-lines' || template.tableStyle === 'ruled-ledger'
                ? `1px solid ${accent.primary}`
                : undefined,
            border:
              template.tableStyle === 'grid-bordered' ? `1px solid ${accent.primary}` : undefined,
          }}
        />
        <div
          className="h-1 w-full"
          style={{
            backgroundColor: template.tableStyle === 'striped-zebra' ? accent.softBg : '#E2E8F0',
          }}
        />
        <div className="h-1 w-3/4 bg-slate-200" />
      </div>
    </div>
  );
};

export const InvoicePrintPreviewView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemNameLabel,
    workspace,
    selectedInvoiceId,
    setSelectedInvoiceId,
    previewInvoiceDraft,
    setPreviewInvoiceDraft,
    editingInvoiceId,
    setEditingInvoiceId,
    saveSalesInvoice,
    openChallanPreviewFromInvoice,
    printThemeId,
    setPrintThemeId,
    printColorId,
    setPrintColorId,
    createChallanFromInvoice,
    saveStateNow,
    triggerSaveSuccess,
    navigate,
    showToast,
    t,
  } = useApp();

  const [paperSize, setPaperSize] = useState<'A4' | 'A5'>('A4');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [docType, setDocType] = useState<'invoice' | 'quotation' | 'challan'>('invoice');
  const [showAllThemes, setShowAllThemes] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<'All' | InvoiceTemplateSpec['category']>('All');
  const [challanModalOpen, setChallanModalOpen] = useState(false);
  const [challanForm, setChallanForm] = useState({
    challanNo: '',
    date: new Date().toLocaleDateString('en-GB'),
    vehicleNo: '',
    receiverName: '',
  });

  const [showLogo, setShowLogo] = useState(true);
  const [showBank, setShowBank] = useState(activeFirm.printBankDetails !== false);
  const [showSignatory, setShowSignatory] = useState(true);
  const [showDrugLicence, setShowDrugLicence] = useState(isPharmacy);
  const [showPaymentQr, setShowPaymentQr] = useState<boolean>(
    Boolean(activeFirm.defaultShowPaymentQr)
  );
  const [showDigitalInvoiceQr, setShowDigitalInvoiceQr] = useState<boolean>(
    Boolean(activeFirm.defaultShowDigitalInvoiceQr)
  );
  const [showTerms, setShowTerms] = useState<boolean>(
    Boolean(activeFirm.defaultShowTermsOnInvoice)
  );
  const [digitalInvoiceQrDataUrl, setDigitalInvoiceQrDataUrl] = useState<string>('');

  useEffect(() => {
    setShowDrugLicence(isPharmacy);
  }, [isPharmacy]);

  useEffect(() => {
    setShowBank(activeFirm.printBankDetails !== false);
  }, [activeFirm.id, activeFirm.printBankDetails]);

  const firmHasLogo = Boolean(activeFirm.logoDataUrl?.trim());
  const firmHasPaymentQr = Boolean(activeFirm.paymentQrDataUrl?.trim());
  const firmHasTerms = Boolean(activeFirm.termsAndConditions?.trim());
  const canShowLogo = showLogo && firmHasLogo;
  const firmHasBank = hasAnyBankDetails(activeFirm);
  const canShowBank = shouldPrintBankDetails(activeFirm, showBank);
  const bankParts = formatBankDetailsParts(activeFirm);
  const filledFirmCustomFields = useMemo(
    () =>
      (activeFirm.customFields || []).filter(
        (cf) => Boolean(cf.label?.trim()) && Boolean(cf.value?.trim())
      ),
    [activeFirm.customFields]
  );

  const activeTemplate = useMemo(() => getInvoiceTemplateById(printThemeId), [printThemeId]);
  const activeAccent = useMemo(() => getInvoiceAccentById(printColorId), [printColorId]);

  const filteredTemplates = useMemo(
    () =>
      selectedCategory === 'All'
        ? INVOICE_TEMPLATES
        : INVOICE_TEMPLATES.filter((tpl) => tpl.category === selectedCategory),
    [selectedCategory]
  );

  const isUnsavedPreview = Boolean(previewInvoiceDraft && docType === 'invoice');

  const invoice = useMemo(
    () =>
      (docType === 'invoice' && previewInvoiceDraft) ||
      workspace.salesInvoices.find((i) => i.id === selectedInvoiceId) ||
      workspace.salesInvoices[0],
    [docType, previewInvoiceDraft, workspace.salesInvoices, selectedInvoiceId]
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

  // Sync QR & Terms toggles when switching document / invoice / firm
  useEffect(() => {
    if (docType === 'invoice') {
      setShowPaymentQr(invoice?.showPaymentQr ?? Boolean(activeFirm.defaultShowPaymentQr));
      setShowDigitalInvoiceQr(
        invoice?.showDigitalInvoiceQr ?? Boolean(activeFirm.defaultShowDigitalInvoiceQr)
      );
      setShowTerms(invoice?.showTermsAndConditions ?? Boolean(activeFirm.defaultShowTermsOnInvoice));
    } else if (docType === 'quotation') {
      setShowTerms(
        activeQuote?.showTermsAndConditions ?? Boolean(activeFirm.defaultShowTermsOnQuotation)
      );
    }
  }, [
    docType,
    invoice?.id,
    invoice?.showPaymentQr,
    invoice?.showDigitalInvoiceQr,
    invoice?.showTermsAndConditions,
    activeQuote?.id,
    activeQuote?.showTermsAndConditions,
    activeFirm.id,
    activeFirm.defaultShowPaymentQr,
    activeFirm.defaultShowDigitalInvoiceQr,
    activeFirm.defaultShowTermsOnInvoice,
    activeFirm.defaultShowTermsOnQuotation,
  ]);

  // Auto-generate client-side Digital Invoice QR code when enabled
  useEffect(() => {
    let cancelled = false;
    if (docType !== 'invoice' || !showDigitalInvoiceQr || !invoice) {
      setDigitalInvoiceQrDataUrl('');
      return;
    }
    const url = buildDigitalInvoiceUrl(activeFirm, invoice);
    generateQrDataUrl(url, 180)
      .then((dataUrl) => {
        if (!cancelled) setDigitalInvoiceQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setDigitalInvoiceQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [docType, showDigitalInvoiceQr, activeFirm, invoice]);

  const canShowPaymentQr = docType === 'invoice' && showPaymentQr && firmHasPaymentQr;
  const canShowDigitalQr =
    docType === 'invoice' && showDigitalInvoiceQr && Boolean(digitalInvoiceQrDataUrl);
  const canShowTerms = (docType === 'invoice' || docType === 'quotation') && showTerms && firmHasTerms;

  const buildCurrentDocPDF = (): { filename: string; blob: Blob; title: string } | null => {
    if (docType === 'quotation' && activeQuote) {
      return {
        filename: `${activeQuote.quoteNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateQuotationPDFBlob(activeFirm, activeQuote, {
          showLogo: canShowLogo,
          showDrugLicence,
          showTermsAndConditions: canShowTerms,
          accentRgb: activeAccent.rgb,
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
          accentRgb: activeAccent.rgb,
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
          showPaymentQr: canShowPaymentQr,
          showDigitalInvoiceQr: canShowDigitalQr,
          digitalInvoiceQrDataUrl: canShowDigitalQr ? digitalInvoiceQrDataUrl : undefined,
          showTermsAndConditions: canShowTerms,
          accentRgb: activeAccent.rgb,
          tableStyle: activeTemplate.tableStyle,
          headerLayout: activeTemplate.headerLayout,
          frameStyle: activeTemplate.frameStyle,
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
      date: invoice.date || new Date().toLocaleDateString('en-GB'),
      vehicleNo: '',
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

  const handlePreviewChallanFromPreview = () => {
    if (!invoice) return;
    openChallanPreviewFromInvoice(invoice, challanForm);
    setChallanModalOpen(false);
  };

  const handleSaveFromPreview = () => {
    if (isUnsavedPreview && previewInvoiceDraft) {
      const { id: _draftId, ...payload } = previewInvoiceDraft;
      const saved = saveSalesInvoice(
        {
          ...payload,
          showPaymentQr,
          showDigitalInvoiceQr,
          showTermsAndConditions: showTerms,
        },
        editingInvoiceId
      );
      if (!saved) return;
      setPreviewInvoiceDraft(null);
      setEditingInvoiceId(saved.id);
      return;
    }
    saveStateNow();
    triggerSaveSuccess('Document Saved!', docNoText);
  };

  const toggleItems = [
    { label: firmHasLogo ? 'Firm Logo' : 'Firm Logo (Not Uploaded)', val: showLogo, set: setShowLogo },
    { label: firmHasBank ? 'Bank Details' : 'Bank Details (Not Set)', val: showBank, set: setShowBank },
    { label: 'Signatory', val: showSignatory, set: setShowSignatory },
    ...(isPharmacy ? [{ label: 'Drug Licence', val: showDrugLicence, set: setShowDrugLicence }] : []),
    ...(docType === 'invoice'
      ? [
          {
            label: firmHasPaymentQr
              ? 'Show Payment QR Code on Invoice'
              : 'Payment QR (Not Uploaded)',
            val: showPaymentQr,
            set: setShowPaymentQr,
          },
          {
            label: 'Show Digital Invoice QR Code',
            val: showDigitalInvoiceQr,
            set: setShowDigitalInvoiceQr,
          },
          {
            label: firmHasTerms ? 'Show Terms & Conditions' : 'Terms & Conditions (Not Set)',
            val: showTerms,
            set: setShowTerms,
          },
        ]
      : docType === 'quotation'
        ? [
            {
              label: firmHasTerms ? 'Show Terms & Conditions' : 'Terms & Conditions (Not Set)',
              val: showTerms,
              set: setShowTerms,
            },
          ]
        : []),
  ];
  const visibleCountSummary = toggleItems.filter((el) => el.val).length;

  const docTitleText =
    docType === 'quotation'
      ? 'QUOTATION / ESTIMATE'
      : docType === 'challan'
        ? 'DELIVERY CHALLAN'
        : 'TAX INVOICE';

  const docNoText =
    docType === 'quotation'
      ? activeQuote?.quoteNo || 'No Quotation'
      : docType === 'challan'
        ? activeChallan?.challanNo || 'No Challan'
        : invoice?.invoiceNo || `${activeFirm.invoicePrefix}0001`;

  const docDateText = docType === 'challan' ? activeChallan?.date : invoice?.date || '05/12/2026';

  // Structural styling computed from the chosen InvoiceTemplateSpec + InvoiceAccentPalette
  const fontClass =
    activeTemplate.fontFamily === 'serif'
      ? 'font-serif'
      : activeTemplate.fontFamily === 'mono'
        ? 'font-mono'
        : 'font-body';

  const frameClass =
    activeTemplate.frameStyle === 'double-frame'
      ? 'rounded-none border-[4px] border-double'
      : activeTemplate.frameStyle === 'rounded-card'
        ? 'rounded-2xl border shadow-md'
        : activeTemplate.frameStyle === 'top-bar-only'
          ? 'rounded-none border border-slate-200 border-t-[6px]'
          : activeTemplate.frameStyle === 'left-accent-bar'
            ? 'rounded-r-xl border border-slate-200 border-l-[6px]'
            : activeTemplate.frameStyle === 'borderless-clean'
              ? 'rounded-none border border-slate-200 shadow-none'
              : 'rounded-none border-2';

  const cellPad = activeTemplate.compact ? 'py-1 px-1' : 'py-1.5 px-1.5';
  const isGridTable = activeTemplate.tableStyle === 'grid-bordered';
  const isZebraTable = activeTemplate.tableStyle === 'striped-zebra';

  const theadRowStyle: React.CSSProperties =
    activeTemplate.tableStyle === 'solid-header'
      ? { backgroundColor: activeAccent.primary, color: '#FFFFFF' }
      : activeTemplate.tableStyle === 'tinted-header' || activeTemplate.tableStyle === 'striped-zebra'
        ? { backgroundColor: activeAccent.softBg, color: activeAccent.primary }
        : activeTemplate.tableStyle === 'ruled-ledger'
          ? {
              backgroundColor: 'transparent',
              color: activeAccent.primary,
              borderTop: `2px solid ${activeAccent.primary}`,
              borderBottom: `2px solid ${activeAccent.primary}`,
            }
          : activeTemplate.tableStyle === 'minimal-lines'
            ? {
                backgroundColor: 'transparent',
                color: activeAccent.primary,
                borderBottom: `2px solid ${activeAccent.primary}`,
              }
            : {
                backgroundColor: activeAccent.softBg,
                color: activeAccent.primary,
                borderBottom: `1.5px solid ${activeAccent.border}`,
              };

  const thCellClass = `${cellPad} font-bold ${isGridTable ? 'border border-slate-300' : ''}`;
  const tdCellClass = `${cellPad} ${isGridTable ? 'border border-slate-300' : ''}`;

  const renderFirmHeader = () => {
    const logoImg =
      canShowLogo && activeFirm.logoDataUrl ? (
        <img
          src={activeFirm.logoDataUrl}
          alt={`${activeFirm.name} logo`}
          className="w-11 h-11 rounded-sm object-contain bg-white border border-black/10 p-0.5 shrink-0"
        />
      ) : null;

    const digitalQrBlock = canShowDigitalQr ? (
      <div className="flex flex-col items-center bg-white border border-slate-300 rounded-md p-1 shadow-xs shrink-0 text-slate-900">
        <img
          src={digitalInvoiceQrDataUrl}
          alt="Digital Invoice QR"
          className="w-14 h-14 object-contain"
        />
        <span className="text-[7px] font-bold leading-tight mt-0.5 whitespace-nowrap text-slate-800">
          Digital Invoice QR
        </span>
      </div>
    ) : null;

    const customFieldsLine = filledFirmCustomFields
      .map((cf) => `${cf.label.trim()}: ${cf.value.trim()}`)
      .join(' · ');

    if (activeTemplate.headerLayout === 'banner-solid') {
      return (
        <div
          className="-mx-4 -mt-4 px-4 py-3.5 text-white flex items-start justify-between gap-3"
          style={{ backgroundColor: activeAccent.primary }}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {logoImg}
            <div className="min-w-0">
              <h3 className="text-title-md font-bold uppercase leading-tight tracking-wide">
                {activeFirm.name}
              </h3>
              <p className="text-[11px] text-white/85">{activeFirm.address}</p>
              <p className="font-mono text-[10px] text-white/80">
                GSTIN: {activeFirm.gstin || 'URP'}
                {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
              </p>
              {customFieldsLine && (
                <p className="font-mono text-[9.5px] text-white/90 mt-0.5">{customFieldsLine}</p>
              )}
              {(activeFirm.phone || activeFirm.email) && (
                <p className="text-[10px] text-white/80">
                  {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2 shrink-0">
            <div className="text-right">
              <span className="px-2 py-0.5 rounded-sm text-[10px] font-bold bg-white/15 border border-white/25 inline-block">
                {docTitleText}
              </span>
              <p className="font-mono text-[11px] font-semibold mt-1">{docNoText}</p>
              <p className="text-[10px] text-white/80">
                {docDateText} · {paperSize}
              </p>
            </div>
            {digitalQrBlock}
          </div>
        </div>
      );
    }

    if (activeTemplate.headerLayout === 'centered-crest') {
      return (
        <div
          className="relative flex flex-col items-center text-center gap-1 pb-2.5 border-b-2"
          style={{ borderColor: activeAccent.primary }}
        >
          {digitalQrBlock && <div className="self-end sm:absolute sm:top-0 sm:right-0">{digitalQrBlock}</div>}
          <span
            className="text-[10px] font-bold tracking-[0.2em] uppercase px-2.5 py-0.5 rounded-sm"
            style={{ backgroundColor: activeAccent.softBg, color: activeAccent.primary }}
          >
            {docTitleText}
          </span>
          <div className="flex items-center justify-center gap-2 mt-0.5">
            {logoImg}
            <h3 className="text-title-lg font-bold uppercase tracking-wide" style={{ color: activeAccent.primary }}>
              {activeFirm.name}
            </h3>
          </div>
          <p className="text-[11px] text-slate-600">{activeFirm.address}</p>
          <p className="font-mono text-[10px] text-slate-600">
            GSTIN: {activeFirm.gstin || 'URP'}
            {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
            {activeFirm.phone ? ` · ${activeFirm.phone}` : ''}
          </p>
          {customFieldsLine && (
            <p className="font-mono text-[9.5px] text-slate-700">{customFieldsLine}</p>
          )}
          <div className="w-full flex items-center justify-between text-[10px] pt-1.5 mt-1 border-t border-slate-200 font-mono">
            <span>
              <strong>Ref:</strong> {docNoText}
            </span>
            <span>
              <strong>Date:</strong> {docDateText} ({paperSize})
            </span>
          </div>
        </div>
      );
    }

    if (activeTemplate.headerLayout === 'boxed-grid') {
      return (
        <div
          className="grid grid-cols-12 border text-[11px]"
          style={{ borderColor: activeAccent.border }}
        >
          <div
            className="col-span-7 p-2.5 border-r flex items-start gap-2"
            style={{ borderColor: activeAccent.border }}
          >
            {logoImg}
            <div className="min-w-0">
              <h3 className="font-bold text-title-sm uppercase leading-tight" style={{ color: activeAccent.primary }}>
                {activeFirm.name}
              </h3>
              <p className="text-[10px] text-slate-600">{activeFirm.address}</p>
              <p className="font-mono text-[10px] text-slate-700">
                GSTIN: {activeFirm.gstin || 'URP'}
                {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
              </p>
              {customFieldsLine && (
                <p className="font-mono text-[9.5px] text-slate-700 mt-0.5">{customFieldsLine}</p>
              )}
            </div>
          </div>
          <div className="col-span-5 flex flex-col justify-between" style={{ backgroundColor: activeAccent.softBg }}>
            <div
              className="px-2 py-1 text-center font-bold text-[10px] text-white"
              style={{ backgroundColor: activeAccent.primary }}
            >
              {docTitleText}
            </div>
            <div className="p-2 flex items-start justify-between gap-1.5">
              <div className="font-mono text-[10px] flex flex-col gap-0.5 min-w-0">
                <span>No: <strong>{docNoText}</strong></span>
                <span>Date: {docDateText}</span>
                <span>Size: {paperSize}</span>
              </div>
              {digitalQrBlock}
            </div>
          </div>
        </div>
      );
    }

    if (activeTemplate.headerLayout === 'double-border') {
      return (
        <div className="flex flex-col gap-1.5">
          <div
            className="text-center py-1 border-y-2 border-double font-bold text-[11px] tracking-[0.18em] uppercase"
            style={{ borderColor: activeAccent.primary, color: activeAccent.primary, backgroundColor: activeAccent.softBg }}
          >
            {docTitleText}
          </div>
          <div className="flex items-start justify-between gap-3 pb-2 border-b border-slate-300">
            <div className="flex items-start gap-2 min-w-0">
              {logoImg}
              <div>
                <h3 className="text-title-md font-bold uppercase" style={{ color: activeAccent.primary }}>
                  {activeFirm.name}
                </h3>
                <p className="text-[10px] text-slate-600">{activeFirm.address}</p>
                <p className="font-mono text-[10px] text-slate-700">
                  GSTIN: {activeFirm.gstin || 'URP'}
                  {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
                </p>
                {customFieldsLine && (
                  <p className="font-mono text-[9.5px] text-slate-700 mt-0.5">{customFieldsLine}</p>
                )}
              </div>
            </div>
            <div className="flex items-start gap-2 shrink-0">
              <div className="text-right font-mono text-[10px]">
                <p className="font-bold text-[11px]">{docNoText}</p>
                <p className="text-slate-600">Dt: {docDateText}</p>
                {activeFirm.phone && <p className="text-slate-600">{activeFirm.phone}</p>}
              </div>
              {digitalQrBlock}
            </div>
          </div>
        </div>
      );
    }

    if (activeTemplate.headerLayout === 'thermal-compact') {
      return (
        <div className="relative text-center pb-2 border-b border-dashed border-slate-500 flex flex-col items-center gap-0.5">
          {digitalQrBlock && <div className="self-end sm:absolute sm:top-0 sm:right-0">{digitalQrBlock}</div>}
          <h3 className="text-title-sm font-bold uppercase tracking-wider text-slate-900">
            {activeFirm.name}
          </h3>
          <p className="text-[10px] text-slate-600">{activeFirm.address}</p>
          <p className="text-[10px] text-slate-700">
            GST: {activeFirm.gstin || 'URP'}
            {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` | DL: ${activeFirm.drugLicence}` : ''}
          </p>
          {customFieldsLine && (
            <p className="font-mono text-[9px] text-slate-700">{customFieldsLine}</p>
          )}
          <div className="w-full border-t border-dashed border-slate-400 mt-1 pt-1 flex justify-between text-[10px] font-bold">
            <span>{docTitleText}</span>
            <span>{docNoText} · {docDateText}</span>
          </div>
        </div>
      );
    }

    if (activeTemplate.headerLayout === 'corner-badge') {
      return (
        <div
          className="flex items-start justify-between gap-3 pb-2.5 border-b"
          style={{ borderColor: activeAccent.border }}
        >
          <div className="flex items-start gap-2.5">
            {logoImg}
            <div>
              <h3 className="text-title-md font-bold uppercase leading-tight" style={{ color: activeAccent.primary }}>
                {activeFirm.name}
              </h3>
              <p className="text-[11px] text-slate-600">{activeFirm.address}</p>
              <p className="font-mono text-[10px] text-slate-600">
                GSTIN: {activeFirm.gstin || 'URP'}
                {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
              </p>
              {customFieldsLine && (
                <p className="font-mono text-[9.5px] text-slate-700 mt-0.5">{customFieldsLine}</p>
              )}
            </div>
          </div>
          <div className="flex items-start gap-2 shrink-0">
            <div className="text-right">
              <span
                className="px-3 py-1 rounded-full text-[10px] font-bold inline-block text-white shadow-sm"
                style={{ backgroundColor: activeAccent.primary }}
              >
                {docTitleText}
              </span>
              <p className="font-mono text-[11px] font-bold mt-1">{docNoText}</p>
              <p className="text-[10px] text-slate-500">
                {docDateText} · {paperSize}
              </p>
            </div>
            {digitalQrBlock}
          </div>
        </div>
      );
    }

    // Default: 'left-stripe' & 'split-minimal'
    return (
      <div
        className={`flex items-start justify-between gap-3 pb-2.5 ${
          activeTemplate.headerLayout === 'left-stripe'
            ? 'pl-2.5 border-l-4 border-b border-b-slate-200'
            : 'border-b border-slate-300'
        }`}
        style={{
          borderLeftColor: activeTemplate.headerLayout === 'left-stripe' ? activeAccent.primary : undefined,
        }}
      >
        <div className="flex items-start gap-2.5">
          {logoImg}
          <div>
            <h3 className="text-title-md font-bold uppercase leading-tight" style={{ color: activeAccent.primary }}>
              {activeFirm.name}
            </h3>
            <p className="text-[11px] text-slate-600">{activeFirm.address}</p>
            <p className="font-mono text-[10px] text-slate-600">
              GSTIN: {activeFirm.gstin || 'URP'}
              {isPharmacy && showDrugLicence && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
            </p>
            {customFieldsLine && (
              <p className="font-mono text-[9.5px] text-slate-700 mt-0.5">{customFieldsLine}</p>
            )}
            {(activeFirm.phone || activeFirm.email) && (
              <p className="text-[10px] text-slate-500">
                {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-start gap-2 shrink-0">
          <div className="text-right">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: activeAccent.primary }}
            >
              {docTitleText}
            </span>
            <p className="font-mono text-[10px] font-semibold mt-0.5 text-slate-800">{docNoText}</p>
            <p className="text-[10px] text-slate-500">
              {docDateText} · {paperSize}
            </p>
          </div>
          {digitalQrBlock}
        </div>
      </div>
    );
  };

  return (
    <LayoutShell
      title={t('Print Preview & Layouts', 'प्रिंट प्रीव्यू और लेआउट्स')}
      subtitle={`${invoice?.invoiceNo || activeFirm.invoicePrefix} · ${INVOICE_TEMPLATES.length} Layouts`}
      backTo="sales-invoice"
      headerRight={
        <div className="flex items-center gap-1.5">
          {docType === 'invoice' && invoice && (
            <button
              type="button"
              onClick={openChallanFromPreview}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl bg-[#0F766E] text-white text-[13px] font-bold shadow-sm hover:opacity-95 border border-white/25"
            >
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                local_shipping
              </span>
              <span>Challan</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('column-manager')}
            className="inline-flex items-center justify-center gap-1 min-h-[42px] px-2.5 py-2 rounded-xl bg-light-primary-container text-light-on-primary text-[12.5px] font-semibold hover:opacity-95"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              view_column
            </span>
            <span className="hidden sm:inline">Cols</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleSaveFromPreview();
            }}
            className="inline-flex items-center justify-center gap-1 min-h-[46px] px-2 rounded-xl bg-emerald-600 text-white text-[12.5px] font-bold shadow-sm hover:bg-emerald-700"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              save
            </span>
            <span>{isUnsavedPreview ? 'Save Bill' : 'Save'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadPDF();
            }}
            className="inline-flex items-center justify-center gap-1 min-h-[46px] px-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[12.5px] font-bold"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handlePrint();
            }}
            className="inline-flex items-center justify-center gap-1 min-h-[46px] px-2 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[12.5px] font-bold shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              print
            </span>
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleShare();
            }}
            className="inline-flex items-center justify-center gap-1 min-h-[46px] px-2 rounded-xl bg-[#16A34A] text-white text-[12.5px] font-bold shadow-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              share
            </span>
            <span>Share</span>
          </button>
        </div>
      }
    >
      {/* Read-Only Unsaved Preview Banner */}
      {isUnsavedPreview && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              visibility
            </span>
            <span>
              Read-Only Preview · <strong>Not Saved Yet</strong> (Stock &amp; Register unchanged until you tap Save Bill)
            </span>
          </div>
        </div>
      )}

      {/* Unified Billing & Dispatch Docs Quick Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Tax, Quote, Challan, CN/DN &amp; Letter Pad
        </span>
        <div className="flex items-center gap-2">
          {!isUnsavedPreview && workspace.salesInvoices.length > 1 && docType === 'invoice' && (
            <select
              value={invoice?.id ?? ''}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-[12px]"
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
        <div className="inline-flex p-0.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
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
              className={`px-3 py-1.5 rounded-lg text-label-sm font-semibold transition-colors ${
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
          <div className="inline-flex p-0.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(['A4', 'A5'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={`px-3 py-1.5 rounded-lg text-label-sm font-semibold transition-colors ${
                  paperSize === sz
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
          <div className="inline-flex p-0.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            {(['portrait', 'landscape'] as const).map((or) => (
              <button
                key={or}
                type="button"
                onClick={() => setOrientation(or)}
                className={`px-2.5 py-1.5 rounded-lg text-label-sm capitalize transition-colors ${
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

      {/* 32 Distinct Structural Invoice Layouts + 3 Curated Color Options */}
      <section className="no-print p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-body text-title-sm font-bold text-light-on-surface dark:text-dark-on-surface">
              Invoice Layout Gallery ({INVOICE_TEMPLATES.length} Distinct Styles)
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Active: <strong className="text-light-primary dark:text-dark-primary">{activeTemplate.name}</strong> · {activeTemplate.description}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAllThemes(true)}
            className="px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-sm font-semibold shrink-0"
          >
            Browse All {INVOICE_TEMPLATES.length} Layouts
          </button>
        </div>

        {/* 7 High-Contrast Print Accent Colors */}
        <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Print Accent Color ({INVOICE_ACCENT_PALETTES.length} High-Contrast Colors):
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {INVOICE_ACCENT_PALETTES.map((pal) => {
              const selected = pal.id === activeAccent.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setPrintColorId(pal.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border transition-all ${
                    selected
                      ? 'border-light-primary bg-light-primary/10 text-light-primary dark:border-dark-primary dark:text-dark-primary shadow-sm'
                      : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: pal.primary }}
                  />
                  <span>{pal.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Visual Mini-Layout Thumbnail Strip */}
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {INVOICE_TEMPLATES.slice(0, 12).map((tpl) => {
            const selected = tpl.id === activeTemplate.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setPrintThemeId(tpl.id);
                }}
                className={`shrink-0 w-32 p-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container text-left transition-all ${
                  selected
                    ? 'border-2 border-light-primary dark:border-dark-primary shadow-sm'
                    : 'border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60'
                }`}
              >
                <TemplateMiniThumb template={tpl} accent={activeAccent} />
                <span
                  className={`block text-[11px] truncate ${
                    selected
                      ? 'text-light-primary dark:text-dark-primary font-bold'
                      : 'text-light-on-surface dark:text-dark-on-surface font-medium'
                  }`}
                >
                  {tpl.name}
                </span>
                <span className="block text-[10px] text-light-on-surface-variant truncate">
                  {tpl.badge}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Auto-Fit Dynamic Column Notice */}
      {columnAnalysis.hiddenNotices.length > 0 && (
        <div className="no-print px-3.5 py-2.5 rounded-xl bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-center gap-2">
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
          key={`${activeTemplate.id}-${activeAccent.id}-${docType}`}
          className={`print-only-sheet animate-paper-zoom relative w-full text-slate-900 flex flex-col gap-2.5 transition-all overflow-hidden ${fontClass} ${frameClass} ${
            paperSize === 'A5'
              ? 'max-w-[360px] md:max-w-[540px] p-3'
              : orientation === 'landscape'
                ? 'max-w-full p-5'
                : 'max-w-[440px] md:max-w-[740px] p-4'
          }`}
          style={{
            backgroundColor: activeTemplate.paperTint,
            borderColor:
              activeTemplate.frameStyle === 'borderless-clean' ? '#CBD5E1' : activeAccent.border,
          }}
        >
          {/* On-screen PDF Ready / Verified Stamp Badge (auto-hidden when printing) */}
          {!canShowDigitalQr && (
            <div
              aria-hidden="true"
              className="no-print animate-stamp-pop pointer-events-none absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border-2 border-emerald-600/80 bg-emerald-50/95 text-emerald-800 shadow-sm"
            >
              <span className="material-symbols-outlined text-[15px] text-emerald-600">verified</span>
              <span className="text-[10px] font-extrabold tracking-wider uppercase">PDF Ready</span>
            </div>
          )}

          {/* Distinct Structural Header */}
          {renderFirmHeader()}

          {docType === 'quotation' && activeQuote && (
            <div
              className="px-2.5 py-1 rounded-sm text-[10px] text-slate-700"
              style={{ backgroundColor: activeAccent.softBg }}
            >
              Estimate Valid Till: {activeQuote.validTill} · Non-Tax Proforma Quote (No Stock Deduction)
            </div>
          )}
          {docType === 'challan' && activeChallan && (
            <div
              className="px-2.5 py-1 rounded-sm text-[10px] text-slate-700"
              style={{ backgroundColor: activeAccent.softBg }}
            >
              Transport: {activeChallan.vehicleNo} · Receiver: {activeChallan.receiverName} ({activeChallan.status})
            </div>
          )}

          {/* Buyer Details */}
          <div
            className={`flex justify-between gap-2 text-[11px] pb-2 ${
              activeTemplate.headerLayout === 'boxed-grid'
                ? 'p-2 border border-slate-300'
                : 'border-b border-slate-200'
            }`}
          >
            <div>
              <span className="font-bold" style={{ color: activeAccent.primary }}>
                Billed To:{' '}
              </span>
              <span className="font-semibold">
                {docType === 'quotation'
                  ? activeQuote?.customerName || 'No Quotation Party'
                  : invoice?.customerName || 'Walk-in / No Invoice Yet'}
              </span>
              <p className="font-mono text-[10px] text-slate-600">
                GSTIN: {invoice?.customerGstin || 'URP'}
                {isPharmacy && showDrugLicence && invoice?.customerDl ? ` · DL: ${invoice.customerDl}` : ''}
              </p>
              {(invoice?.customerPhone || invoice?.customerEmail) && (
                <p className="text-[10px] text-slate-600">
                  {[invoice.customerPhone, invoice.customerEmail].filter(Boolean).join(' · ')}
                </p>
              )}
              {docType === 'invoice' && Boolean(invoice?.prescriber?.trim()) && (
                <p className="text-[10px] text-slate-800">
                  <strong className="text-slate-600">Prescribed By:</strong>{' '}
                  {invoice!.prescriber!.trim()}
                </p>
              )}
            </div>
            <div className="text-right">
              <span className="font-bold">{invoice?.paymentMode || 'Credit'}</span>
              <p className="text-[10px] text-slate-600">
                {invoice?.supplyType === 'inter' ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}
              </p>
              <p className="text-[9px] text-slate-500">
                {invoice?.taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}
              </p>
            </div>
          </div>

          {/* Optional Remarks / Order Reference Row (only rendered when filled) */}
          {docType === 'invoice' &&
            invoice &&
            Boolean(invoice.orderNo?.trim() || invoice.orderDate?.trim() || invoice.remarks?.trim()) && (
              <div
                className="px-2.5 py-1.5 rounded-sm border border-slate-200 text-[10px] text-slate-800 flex flex-wrap items-center gap-x-3 gap-y-0.5"
                style={{ backgroundColor: activeAccent.softBg }}
              >
                {invoice.orderNo?.trim() && (
                  <span>
                    <strong className="text-slate-600">Order No:</strong>{' '}
                    <span className="font-mono">{invoice.orderNo.trim()}</span>
                  </span>
                )}
                {invoice.orderDate?.trim() && (
                  <span>
                    <strong className="text-slate-600">Order Date:</strong>{' '}
                    <span className="font-mono">{invoice.orderDate.trim()}</span>
                  </span>
                )}
                {invoice.remarks?.trim() && (
                  <span>
                    <strong className="text-slate-600">Remarks:</strong>{' '}
                    {invoice.remarks.trim()}
                  </span>
                )}
              </div>
            )}

          {/* Dynamic Auto-Fitted Print Table (NOTE: Rack Location is NEVER printed; 'None' schedule is omitted) */}
          <div className="overflow-x-auto">
            {docType === 'invoice' && invoice && (
              <table className="w-full text-left border-collapse text-[10px] md:text-[11px] tabular-nums">
                <thead>
                  <tr style={theadRowStyle}>
                    <th className={thCellClass}>{itemNameLabel}</th>
                    {columnAnalysis.visibleIds.has('mfg') && <th className={thCellClass}>Mfg</th>}
                    {columnAnalysis.visibleIds.has('pack') && <th className={thCellClass}>Pack</th>}
                    {columnAnalysis.visibleIds.has('batchExpiry') && (
                      <>
                        <th className={thCellClass}>Batch</th>
                        <th className={thCellClass}>Exp</th>
                      </>
                    )}
                    {columnAnalysis.visibleIds.has('hsn') && <th className={thCellClass}>HSN</th>}
                    <th className={`${thCellClass} text-right`}>Qty</th>
                    {columnAnalysis.visibleIds.has('mrp') && <th className={`${thCellClass} text-right`}>MRP</th>}
                    <th className={`${thCellClass} text-right`}>Rate</th>
                    {columnAnalysis.visibleIds.has('genDisc') && <th className={`${thCellClass} text-right`}>Disc%</th>}
                    {columnAnalysis.visibleIds.has('splDisc') && <th className={`${thCellClass} text-right`}>Spl%</th>}
                    {columnAnalysis.visibleIds.has('gst') && <th className={`${thCellClass} text-right`}>GST%</th>}
                    <th className={`${thCellClass} text-right`}>GST Amt</th>
                    <th className={`${thCellClass} text-right`}>Gross Amt</th>
                    {columnAnalysis.visibleCustomCols.map((cc) => (
                      <th key={cc.id} className={thCellClass}>
                        {cc.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.items.map((item, rowIdx) => {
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
                    const showItemSchedule =
                      isPharmacy && Boolean(item.schedule) && item.schedule !== 'None';
                    return (
                      <tr
                        key={item.id}
                        style={
                          isZebraTable && rowIdx % 2 === 1
                            ? { backgroundColor: activeAccent.softBg }
                            : undefined
                        }
                      >
                        <td className={`${tdCellClass} font-medium`}>
                          {item.medicineName}
                          {showItemSchedule && (
                            <span
                              className="ml-1 px-1 py-0.25 rounded text-[8.5px] font-bold"
                              style={{ backgroundColor: activeAccent.softBg, color: activeAccent.primary }}
                            >
                              {item.schedule === 'OTC' ? 'OTC' : `Sch ${item.schedule}`}
                            </span>
                          )}
                        </td>
                        {columnAnalysis.visibleIds.has('mfg') && (
                          <td className={`${tdCellClass} text-slate-600`}>{item.mfg}</td>
                        )}
                        {columnAnalysis.visibleIds.has('pack') && <td className={tdCellClass}>{item.pack}</td>}
                        {columnAnalysis.visibleIds.has('batchExpiry') && (
                          <>
                            <td className={`${tdCellClass} font-mono`}>{item.batchNo || '-'}</td>
                            <td className={tdCellClass}>{item.expiry || '-'}</td>
                          </>
                        )}
                        {columnAnalysis.visibleIds.has('hsn') && (
                          <td className={`${tdCellClass} font-mono`}>{item.hsn}</td>
                        )}
                        <td className={`${tdCellClass} text-right`}>
                          {item.qty}
                          {item.freeQty > 0 ? `+${item.freeQty}` : ''}
                        </td>
                        {columnAnalysis.visibleIds.has('mrp') && (
                          <td className={`${tdCellClass} text-right`}>{item.mrp.toFixed(2)}</td>
                        )}
                        <td className={`${tdCellClass} text-right`}>{item.rate.toFixed(2)}</td>
                        {columnAnalysis.visibleIds.has('genDisc') && (
                          <td className={`${tdCellClass} text-right`}>{item.genDiscPercent}%</td>
                        )}
                        {columnAnalysis.visibleIds.has('splDisc') && (
                          <td className={`${tdCellClass} text-right`}>{item.splDiscPercent}%</td>
                        )}
                        {columnAnalysis.visibleIds.has('gst') && (
                          <td className={`${tdCellClass} text-right`}>{item.gstPercent}%</td>
                        )}
                        <td className={`${tdCellClass} text-right`} style={{ color: activeAccent.primary }}>
                          {gstAmt.toFixed(2)}
                        </td>
                        <td className={`${tdCellClass} text-right font-bold`}>{grossAmt.toFixed(2)}</td>
                        {columnAnalysis.visibleCustomCols.map((cc) => (
                          <td key={cc.id} className={tdCellClass}>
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
                  <tr style={theadRowStyle}>
                    <th className={thCellClass}>Item</th>
                    <th className={thCellClass}>Pack</th>
                    <th className={`${thCellClass} text-right`}>Qty</th>
                    <th className={`${thCellClass} text-right`}>Rate</th>
                    <th className={`${thCellClass} text-right`}>Disc%</th>
                    <th className={`${thCellClass} text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeQuote.items.map((qi, rIdx) => (
                    <tr
                      key={qi.id}
                      style={isZebraTable && rIdx % 2 === 1 ? { backgroundColor: activeAccent.softBg } : undefined}
                    >
                      <td className={`${tdCellClass} font-medium`}>{qi.name}</td>
                      <td className={tdCellClass}>{qi.pack}</td>
                      <td className={`${tdCellClass} text-right`}>{qi.qty}</td>
                      <td className={`${tdCellClass} text-right`}>{qi.rate.toFixed(2)}</td>
                      <td className={`${tdCellClass} text-right`}>{qi.discPercent}%</td>
                      <td className={`${tdCellClass} text-right font-bold`}>{qi.total.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {docType === 'challan' && activeChallan && (
              <table className="w-full text-left border-collapse text-[10px] md:text-[11px] tabular-nums">
                <thead>
                  <tr style={theadRowStyle}>
                    <th className={thCellClass}>Item</th>
                    <th className={thCellClass}>Batch</th>
                    <th className={thCellClass}>Pack</th>
                    <th className={`${thCellClass} text-right`}>Dispatch Qty</th>
                    <th className={thCellClass}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activeChallan.items.map((ci, rIdx) => (
                    <tr
                      key={ci.id}
                      style={isZebraTable && rIdx % 2 === 1 ? { backgroundColor: activeAccent.softBg } : undefined}
                    >
                      <td className={`${tdCellClass} font-medium`}>{ci.name}</td>
                      <td className={`${tdCellClass} font-mono`}>{ci.batchNo}</td>
                      <td className={tdCellClass}>{ci.pack}</td>
                      <td className={`${tdCellClass} text-right font-bold`}>{ci.qty}</td>
                      <td className={tdCellClass}>{ci.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Amount in Words */}
          {docType === 'invoice' && invoice && (
            <p
              className="text-[10px] text-slate-700 px-2.5 py-1.5 rounded-sm"
              style={{ backgroundColor: activeAccent.softBg }}
            >
              <strong>Rupees:</strong> {numberToIndianWords(invoice.grandTotal)}
            </p>
          )}

          {/* Footer Totals & Signatory (Structurally Adapted per Template Layout) */}
          <div
            className={`pt-2.5 flex items-end justify-between gap-2 text-[10px] ${
              activeTemplate.headerLayout === 'thermal-compact'
                ? 'border-t border-dashed border-slate-500'
                : activeTemplate.headerLayout === 'boxed-grid' || activeTemplate.frameStyle === 'double-frame'
                  ? 'border p-2'
                  : 'border-t'
            }`}
            style={{ borderColor: activeAccent.border }}
          >
            <div>
              {canShowBank && bankParts.length > 0 && (
                <p className="font-bold" style={{ color: activeAccent.primary }}>
                  {bankParts.join(' · ')}
                </p>
              )}
              {Boolean(activeFirm.jurisdiction?.trim()) && (
                <p className="text-slate-600">{activeFirm.jurisdiction.trim()}</p>
              )}
              {/* Optional Payment QR Code in Invoice Footer (100% Independent of Bank Details) */}
              {canShowPaymentQr && activeFirm.paymentQrDataUrl && (
                <div className="mt-2 inline-flex flex-col items-start gap-1">
                  <span className="text-[9.5px] font-bold text-slate-900">
                    Scan &amp; Pay using this QR Code here
                  </span>
                  <div className="p-1 bg-white border border-slate-300 rounded-md inline-block">
                    <img
                      src={activeFirm.paymentQrDataUrl}
                      alt="Payment QR Code"
                      className="w-20 h-20 object-contain"
                    />
                  </div>
                </div>
              )}
            </div>
            <div className="text-right">
              {docType === 'invoice' && invoice && (
                <>
                  {((invoice.genDiscountAmt || 0) > 0 || (invoice.splDiscountAmt || 0) > 0) && (
                    <p className="text-emerald-700 tabular-nums font-medium">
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
                  <p className="text-slate-600 tabular-nums">
                    {invoice.supplyType === 'inter'
                      ? `IGST ${formatINR(invoice.igstAmt)}`
                      : `CGST ${formatINR(invoice.cgstAmt)} · SGST ${formatINR(invoice.sgstAmt)}`}
                  </p>
                  {(invoice.freightCharges || 0) > 0 && (
                    <p className="text-slate-700 tabular-nums font-medium">
                      Freight / Transport: {formatINR(invoice.freightCharges || 0)}
                      {invoice.freightGstEnabled && (invoice.freightGstAmt || 0) > 0
                        ? ` (+ ${invoice.freightGstPercent || 0}% GST: ${formatINR(invoice.freightGstAmt || 0)})`
                        : ''}
                    </p>
                  )}
                </>
              )}
              <p
                className={`text-title-md font-bold tabular-nums mt-1 ${
                  activeTemplate.headerLayout === 'banner-solid' || activeTemplate.frameStyle === 'rounded-card'
                    ? 'inline-block px-2.5 py-0.5 rounded text-white'
                    : ''
                }`}
                style={
                  activeTemplate.headerLayout === 'banner-solid' || activeTemplate.frameStyle === 'rounded-card'
                    ? { backgroundColor: activeAccent.primary, color: '#FFFFFF' }
                    : { color: activeAccent.primary }
                }
              >
                Total:{' '}
                {docType === 'quotation'
                  ? formatINR(activeQuote?.totalAmount ?? 0)
                  : docType === 'challan'
                    ? `${activeChallan?.items.reduce((s, i) => s + i.qty, 0) ?? 0} Units`
                    : formatINR(invoice?.grandTotal ?? 0)}
              </p>
              {showSignatory && (
                <p className="text-[9px] text-slate-500 mt-1">
                  For {activeFirm.name} · Authorized Signatory
                </p>
              )}
            </div>
          </div>

          {/* Optional Terms & Conditions Footer (Invoice & Quotation) */}
          {canShowTerms && activeFirm.termsAndConditions?.trim() && (
            <div className="pt-2 mt-0.5 border-t border-slate-200 text-[9.5px] text-slate-700">
              <p className="font-bold text-slate-900 mb-0.5">Terms &amp; Conditions:</p>
              <p className="whitespace-pre-line leading-relaxed">
                {activeFirm.termsAndConditions.trim()}
              </p>
            </div>
          )}
        </article>
      </div>

      {/* Show / Hide Print Elements */}
      <section className="no-print p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="font-body text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface">
            Print Elements · QR Codes · Terms
          </span>
          <span className="font-body text-label-sm text-light-secondary dark:text-dark-secondary font-semibold">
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
              className={`px-3 py-1.5 rounded-lg text-label-sm border transition-colors inline-flex items-center gap-1 ${
                el.val
                  ? 'bg-light-secondary-container text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-semibold'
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
        {(!firmHasBank || !firmHasLogo || !firmHasPaymentQr || !firmHasTerms) && (
          <div className="flex flex-col gap-1 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {!firmHasLogo && (
              <p>
                No business logo uploaded for this firm. Upload a logo in Edit Business Profile to print it in the document header.
              </p>
            )}
            {!firmHasBank && (
              <p>
                No bank details saved for this business. Add Bank Name, Account No, IFSC, or Branch in Edit Business Profile to print them on invoices.
              </p>
            )}
            {docType === 'invoice' && !firmHasPaymentQr && (
              <p>
                No Payment QR uploaded yet. Upload your optional UPI/Payment QR in Edit Business Profile to show it in the invoice footer.
              </p>
            )}
            {(docType === 'invoice' || docType === 'quotation') && !firmHasTerms && (
              <p>
                No Terms &amp; Conditions saved yet. Add optional Terms &amp; Conditions in Edit Business Profile to print them on invoices or quotations.
              </p>
            )}
          </div>
        )}
      </section>

      {/* All 32 Distinct Structural Invoice Layouts Modal */}
      <Modal
        open={showAllThemes}
        title={`${INVOICE_TEMPLATES.length} Distinct Invoice Layouts`}
        subtitle={`Choose from ${INVOICE_TEMPLATES.length} structural layouts + ${INVOICE_ACCENT_PALETTES.length} high-contrast print colors`}
        onClose={() => setShowAllThemes(false)}
        fullScreenMobile
        maxWidthClass="max-w-3xl"
      >
        <div className="flex flex-col gap-3.5">
          {/* Accent Colors Row inside Modal */}
          <div className="flex flex-wrap items-center gap-2">
            {INVOICE_ACCENT_PALETTES.map((pal) => {
              const selected = pal.id === activeAccent.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setPrintColorId(pal.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold border ${
                    selected
                      ? 'border-light-primary bg-light-primary/10 text-light-primary dark:border-dark-primary dark:text-dark-primary'
                      : 'border-light-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15"
                    style={{ backgroundColor: pal.primary }}
                  />
                  <span>{pal.name}</span>
                </button>
              );
            })}
          </div>

          {/* Category Filter Chips */}
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors ${
                  selectedCategory === cat
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant'
                }`}
              >
                {cat === 'All' ? `All (${INVOICE_TEMPLATES.length})` : cat}
              </button>
            ))}
          </div>

          {/* Visual Layout Cards Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {filteredTemplates.map((tpl) => {
              const selected = tpl.id === activeTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setPrintThemeId(tpl.id);
                    setShowAllThemes(false);
                  }}
                  className={`p-3 rounded-xl text-left transition-all flex flex-col ${
                    selected
                      ? 'border-2 border-light-primary dark:border-dark-primary bg-light-surface-container-low dark:bg-dark-surface-container shadow-sm'
                      : 'border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60'
                  }`}
                >
                  <TemplateMiniThumb template={tpl} accent={activeAccent} />
                  <p className="text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface leading-snug">
                    {tpl.name}
                  </p>
                  <p className="text-[10.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 mt-0.5">
                    {tpl.description}
                  </p>
                  <span className="mt-1.5 inline-block self-start px-2 py-0.5 rounded bg-light-surface-container dark:bg-dark-surface-container-high text-[10px] font-semibold text-light-secondary dark:text-dark-secondary">
                    {tpl.badge}
                  </span>
                </button>
              );
            })}
          </div>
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
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handlePreviewChallanFromPreview();
              }}
              className="w-full min-h-[50px] rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[14px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                visibility
              </span>
              <span>Preview Only</span>
            </button>
            <button
              type="submit"
              form="preview-challan-form"
              className="w-full min-h-[50px] rounded-xl bg-light-secondary text-light-on-secondary text-[14px] font-bold shadow-sm inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                save
              </span>
              <span>Save Challan</span>
            </button>
          </div>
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
