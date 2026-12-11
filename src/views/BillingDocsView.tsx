import React, { useEffect, useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { DocHubTab, useApp } from '../context/AppContext';
import { DeliveryChallanRecord, QuotationRecord } from '../types';
import { formatINR, formatLakhs } from '../utils/formatters';
import { matchesFyFilter } from '../utils/dateFyUtils';
import {
  downloadPDFBlob,
  generateChallanPDFBlob,
  generateInvoicePDFBlob,
  generateLetterPadPDFBlob,
  generateQuotationPDFBlob,
  generateReportPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';
import { triggerActionFeedback } from '../utils/haptics';
import { DigitalVisitingCardMaker } from '../components/DigitalVisitingCardMaker';
import { buildDigitalInvoiceUrl, generateQrDataUrl } from '../utils/qrCodeUtils';

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

type QuotationLineItem = QuotationRecord['items'][number];
type ChallanLineItem = DeliveryChallanRecord['items'][number];

export const BillingDocsView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    workspace,
    docHubTab,
    setDocHubTab,
    pendingDocPreview,
    clearPendingDocPreview,
    previewChallanDraft,
    setPreviewChallanDraft,
    openChallanPreviewFromInvoice,
    saveLetterPad,
    saveQuotation,
    saveChallan,
    createChallanFromInvoice,
    convertQuotationToInvoice,
    addReturnNote,
    saveStateNow,
    triggerSaveSuccess,
    canCreateOrEdit,
    navigate,
    showToast,
    t,
  } = useApp();

  const fyInvoices = useMemo(
    () => workspace.salesInvoices.filter((inv) => matchesFyFilter(inv.fy, inv.date, activeFy)),
    [workspace.salesInvoices, activeFy]
  );

  const [selectedInvId, setSelectedInvId] = useState<string>(fyInvoices[0]?.id ?? '');
  const activeInvoice = useMemo(
    () => fyInvoices.find((i) => i.id === selectedInvId) || fyInvoices[0],
    [fyInvoices, selectedInvId]
  );

  // Editable Quotation state
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>(workspace.quotations[0]?.id ?? '');
  const activeQuoteRecord = useMemo(
    () => workspace.quotations.find((q) => q.id === selectedQuoteId) || workspace.quotations[0],
    [workspace.quotations, selectedQuoteId]
  );
  const [quoteDraft, setQuoteDraft] = useState<QuotationRecord | null>(
    activeQuoteRecord ? structuredClone(activeQuoteRecord) : null
  );

  // Editable Challan state
  const [selectedChallanId, setSelectedChallanId] = useState<string>(workspace.challans[0]?.id ?? '');
  const activeChallanRecord = useMemo(
    () => workspace.challans.find((c) => c.id === selectedChallanId) || workspace.challans[0],
    [workspace.challans, selectedChallanId]
  );
  const [challanDraft, setChallanDraft] = useState<DeliveryChallanRecord | null>(
    activeChallanRecord ? structuredClone(activeChallanRecord) : null
  );

  // Generate Challan from Tax Invoice modal state
  const [genChallanOpen, setGenChallanOpen] = useState(false);
  const [genChallanForm, setGenChallanForm] = useState({
    challanNo: '',
    date: new Date().toLocaleDateString('en-GB'),
    vehicleNo: '',
    receiverName: '',
  });

  // Spacious Add / Edit Quotation Item Modal state
  const [quoteItemModalOpen, setQuoteItemModalOpen] = useState(false);
  const [editingQuoteItemId, setEditingQuoteItemId] = useState<string | null>(null);
  const [quoteItemDraft, setQuoteItemDraft] = useState<QuotationLineItem | null>(null);

  // Spacious Add / Edit Delivery Challan Item Modal state
  const [challanItemModalOpen, setChallanItemModalOpen] = useState(false);
  const [editingChallanItemId, setEditingChallanItemId] = useState<string | null>(null);
  const [challanItemDraft, setChallanItemDraft] = useState<ChallanLineItem | null>(null);

  const [letterTo, setLetterTo] = useState(workspace.letterPad.toSubject);
  const [letterBody, setLetterBody] = useState(workspace.letterPad.body);
  const [docPreviewOpen, setDocPreviewOpen] = useState(false);

  useEffect(() => {
    setSelectedInvId(fyInvoices[0]?.id ?? '');
  }, [activeFirm.id, activeFy, fyInvoices.length]);

  useEffect(() => {
    if (activeQuoteRecord) {
      setQuoteDraft(structuredClone(activeQuoteRecord));
    } else {
      setQuoteDraft(null);
    }
  }, [activeQuoteRecord?.id, activeFirm.id]);

  useEffect(() => {
    if (activeChallanRecord) {
      setChallanDraft(structuredClone(activeChallanRecord));
    } else {
      setChallanDraft(null);
    }
  }, [activeChallanRecord?.id, activeFirm.id]);

  useEffect(() => {
    setLetterTo(workspace.letterPad.toSubject);
    setLetterBody(workspace.letterPad.body);
  }, [workspace.letterPad, activeFirm.id]);

  // Auto-open full Delivery Challan Preview when generated or previewed from a Sales Invoice
  useEffect(() => {
    if (pendingDocPreview) {
      if (docHubTab === 'challan' && previewChallanDraft) {
        setChallanDraft(structuredClone(previewChallanDraft));
      } else if (docHubTab === 'challan' && workspace.challans[0]) {
        setSelectedChallanId(workspace.challans[0].id);
        setChallanDraft(structuredClone(workspace.challans[0]));
      }
      setDocPreviewOpen(true);
      clearPendingDocPreview();
    }
  }, [pendingDocPreview, docHubTab, previewChallanDraft, workspace.challans, clearPendingDocPreview]);

  // Return Note Modal state (Credit or Debit) — strictly blank on open
  const [noteModalType, setNoteModalType] = useState<'credit' | 'debit' | null>(null);
  const [noteForm, setNoteForm] = useState({
    partyName: '',
    medicineName: '',
    batchNo: '',
    qty: '',
    reason: 'Near Expiry',
    amount: '',
  });

  const openNoteModal = (type: 'credit' | 'debit') => {
    setNoteForm({
      partyName: '',
      medicineName: '',
      batchNo: '',
      qty: '',
      reason: 'Near Expiry',
      amount: '',
    });
    setNoteModalType(type);
  };

  const handleSaveReturnNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModalType) return;
    const prefix = noteModalType === 'credit' ? 'CN' : 'DN';
    const count = workspace.returnNotes.filter((n) => n.type === noteModalType).length + 105;
    addReturnNote({
      noteNo: `${prefix}-0${count}`,
      type: noteModalType,
      partyName: noteForm.partyName.trim() || 'Trade Party',
      medicineName: noteForm.medicineName.trim() || 'Medicine Item',
      batchNo: noteForm.batchNo.trim().toUpperCase() || 'BATCH01',
      qty: Math.max(1, parseInt(noteForm.qty, 10) || 1),
      reason: noteForm.reason,
      amount: Math.max(0, parseFloat(noteForm.amount) || 0),
      date: '05/12/26',
    });
    setNoteModalType(null);
  };

  const totalSalesVal = useMemo(
    () => fyInvoices.reduce((s, i) => s + i.grandTotal, 0),
    [fyInvoices]
  );

  const creditNotes = useMemo(
    () =>
      workspace.returnNotes.filter(
        (n) => n.type === 'credit' && matchesFyFilter(n.fy, n.date, activeFy)
      ),
    [workspace.returnNotes, activeFy]
  );
  const debitNotes = useMemo(
    () =>
      workspace.returnNotes.filter(
        (n) => n.type === 'debit' && matchesFyFilter(n.fy, n.date, activeFy)
      ),
    [workspace.returnNotes, activeFy]
  );

  const hubTabs: Array<{ id: DocHubTab; title: string; sub: string; icon: string }> = [
    {
      id: 'invoice',
      title: 'Tax Invoice',
      sub: `${fyInvoices.length} Bills · ${formatLakhs(totalSalesVal)}`,
      icon: 'receipt_long',
    },
    {
      id: 'quotation',
      title: 'Quotation',
      sub: `${workspace.quotations.length} Quotes · Editable`,
      icon: 'request_quote',
    },
    {
      id: 'challan',
      title: 'Delivery Challan',
      sub: `${workspace.challans.length} Dispatches · ${challanDraft?.status || 'Ready'}`,
      icon: 'local_shipping',
    },
    {
      id: 'credit',
      title: 'Credit Note',
      sub: `${creditNotes.length} Sales Returns`,
      icon: 'assignment_return',
    },
    {
      id: 'debit',
      title: 'Debit Note',
      sub: `${debitNotes.length} Purchase Returns`,
      icon: 'remove_shopping_cart',
    },
    {
      id: 'letterpad',
      title: 'Letter Pad',
      sub: 'Official Letterhead',
      icon: 'description',
    },
    {
      id: 'visiting-card',
      title: 'Digital Visiting Card',
      sub: `${(workspace.visitingCards || []).length} Saved · Dual Optional QR`,
      icon: 'badge',
    },
  ];

  // Quotation Row & Save Helpers — starts cleanly blank (no dummy rows)
  const createNewQuotationDraft = () => {
    const num = 104 + workspace.quotations.length + 1;
    const validDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB');
    const fresh: QuotationRecord = {
      id: `qt-${Date.now()}`,
      quoteNo: `QTN-${num}`,
      customerName: '',
      validTill: validDate,
      fy: activeFy === 'ALL' ? 'FY 2026-27' : activeFy,
      items: [],
      totalAmount: 0,
      showTermsAndConditions: Boolean(activeFirm.defaultShowTermsOnQuotation),
    };
    setQuoteDraft(fresh);
  };

  const recalcQuote = (draft: QuotationRecord): QuotationRecord => {
    const items = draft.items.map((it) => {
      const total = Math.round(it.qty * it.rate * (1 - it.discPercent / 100) * 100) / 100;
      return { ...it, total };
    });
    const totalAmount = Math.round(items.reduce((s, it) => s + it.total, 0) * 100) / 100;
    return { ...draft, items, totalAmount };
  };

  const openAddQuoteItemModal = () => {
    setEditingQuoteItemId(null);
    setQuoteItemDraft({
      id: `qi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      pack: '',
      qty: 0,
      rate: 0,
      discPercent: 0,
      total: 0,
    });
    setQuoteItemModalOpen(true);
  };

  const openEditQuoteItemModal = (item: QuotationLineItem) => {
    setEditingQuoteItemId(item.id);
    setQuoteItemDraft({ ...item });
    setQuoteItemModalOpen(true);
  };

  const handleQuoteDraftNameChange = (rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    setQuoteItemDraft((prev) => {
      if (!prev) return prev;
      if (matched) {
        return {
          ...prev,
          name: matched.name,
          pack: matched.pack,
          rate: matched.saleRate,
        };
      }
      return { ...prev, name: rawName };
    });
  };

  const handleSaveQuoteItemDraft = () => {
    if (!quoteItemDraft) return;
    if (!quoteItemDraft.name.trim()) {
      showToast(`Please enter ${itemLabel.toLowerCase()} name`);
      return;
    }
    const cleaned: QuotationLineItem = {
      ...quoteItemDraft,
      name: quoteItemDraft.name.trim(),
      pack: quoteItemDraft.pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
      qty: Math.max(0, quoteItemDraft.qty),
      rate: Math.max(0, quoteItemDraft.rate),
      discPercent: Math.min(100, Math.max(0, quoteItemDraft.discPercent)),
      total:
        Math.round(
          Math.max(0, quoteItemDraft.qty) *
            Math.max(0, quoteItemDraft.rate) *
            (1 - Math.min(100, Math.max(0, quoteItemDraft.discPercent)) / 100) *
            100
        ) / 100,
    };

    setQuoteDraft((prev) => {
      const base: QuotationRecord = prev || {
        id: `qt-${Date.now()}`,
        quoteNo: `QTN-${105 + workspace.quotations.length}`,
        customerName: '',
        validTill: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB'),
        items: [],
        totalAmount: 0,
        showTermsAndConditions: Boolean(activeFirm.defaultShowTermsOnQuotation),
      };
      const nextItems = editingQuoteItemId
        ? base.items.map((x) => (x.id === editingQuoteItemId ? cleaned : x))
        : [...base.items, cleaned];
      return recalcQuote({ ...base, items: nextItems });
    });

    setQuoteItemModalOpen(false);
    setEditingQuoteItemId(null);
    setQuoteItemDraft(null);
  };

  const handleSaveQuoteDraft = () => {
    if (!quoteDraft) return;
    const saved = saveQuotation(recalcQuote(quoteDraft));
    setSelectedQuoteId(saved.id);
    setQuoteDraft(structuredClone(saved));
  };

  // Challan Row & Save Helpers — starts cleanly blank (no dummy rows)
  const createNewChallanDraft = () => {
    const num = 88 + workspace.challans.length + 1;
    const fresh: DeliveryChallanRecord = {
      id: `dc-${Date.now()}`,
      challanNo: `DC-2026-${String(num).padStart(3, '0')}`,
      date: new Date().toLocaleDateString('en-GB'),
      vehicleNo: '',
      receiverName: '',
      status: 'In Transit',
      fy: activeFy === 'ALL' ? 'FY 2026-27' : activeFy,
      items: [],
    };
    setChallanDraft(fresh);
  };

  const openAddChallanItemModal = () => {
    setEditingChallanItemId(null);
    setChallanItemDraft({
      id: `dci-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: '',
      batchNo: '',
      pack: '',
      qty: 0,
      status: 'Packed',
    });
    setChallanItemModalOpen(true);
  };

  const openEditChallanItemModal = (item: ChallanLineItem) => {
    setEditingChallanItemId(item.id);
    setChallanItemDraft({ ...item });
    setChallanItemModalOpen(true);
  };

  const handleChallanDraftNameChange = (rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    setChallanItemDraft((prev) => {
      if (!prev) return prev;
      if (matched) {
        const batch = workspace.batches.find((b) => b.medicineId === matched.id);
        return {
          ...prev,
          name: matched.name,
          pack: matched.pack,
          batchNo: batch?.batchNo || prev.batchNo || (isPharmacy ? 'STD' : ''),
        };
      }
      return { ...prev, name: rawName };
    });
  };

  const handleSaveChallanItemDraft = () => {
    if (!challanItemDraft) return;
    if (!challanItemDraft.name.trim()) {
      showToast(`Please enter ${itemLabel.toLowerCase()} name`);
      return;
    }
    const cleaned: ChallanLineItem = {
      ...challanItemDraft,
      name: challanItemDraft.name.trim(),
      batchNo: challanItemDraft.batchNo.trim(),
      pack: challanItemDraft.pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
      qty: Math.max(0, challanItemDraft.qty),
      status: challanItemDraft.status.trim() || 'Packed',
    };

    setChallanDraft((prev) => {
      const base: DeliveryChallanRecord = prev || {
        id: `dc-${Date.now()}`,
        challanNo: `DC-2026-${String(89 + workspace.challans.length).padStart(3, '0')}`,
        date: new Date().toLocaleDateString('en-GB'),
        vehicleNo: '',
        receiverName: '',
        status: 'In Transit',
        items: [],
      };
      const nextItems = editingChallanItemId
        ? base.items.map((x) => (x.id === editingChallanItemId ? cleaned : x))
        : [...base.items, cleaned];
      return { ...base, items: nextItems };
    });

    setChallanItemModalOpen(false);
    setEditingChallanItemId(null);
    setChallanItemDraft(null);
  };

  const isUnsavedChallanPreview = Boolean(challanDraft?.id?.startsWith('__preview_'));

  const handleSaveChallanDraft = () => {
    if (!challanDraft) return;
    const saved = saveChallan({
      ...challanDraft,
      id: challanDraft.id.startsWith('__preview_') ? '' : challanDraft.id,
      vehicleNo: challanDraft.vehicleNo.trim() || 'Transport',
      receiverName: challanDraft.receiverName.trim() || 'Receiver',
    });
    setPreviewChallanDraft(null);
    setSelectedChallanId(saved.id);
    setChallanDraft(structuredClone(saved));
  };

  // Generate Active Tab PDF Blob
  const buildCurrentTabPDF = async (): Promise<{ filename: string; blob: Blob; title: string } | null> => {
    if (docHubTab === 'invoice' && activeInvoice) {
      const colProfile =
        workspace.columnProfiles[activeInvoice.formMode] || workspace.columnProfiles.pharma;
      let digitalInvoiceQrDataUrl: string | undefined;
      const shouldIncludeDigitalQr =
        activeInvoice.showDigitalInvoiceQr ?? Boolean(activeFirm.defaultShowDigitalInvoiceQr);
      if (shouldIncludeDigitalQr) {
        try {
          digitalInvoiceQrDataUrl = await generateQrDataUrl(
            buildDigitalInvoiceUrl(activeFirm, activeInvoice),
            180
          );
        } catch {
          digitalInvoiceQrDataUrl = undefined;
        }
      }
      return {
        filename: `${activeInvoice.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateInvoicePDFBlob(activeFirm, activeInvoice, colProfile, {
          digitalInvoiceQrDataUrl,
        }),
        title: `Tax Invoice ${activeInvoice.invoiceNo}`,
      };
    }
    if (docHubTab === 'quotation' && quoteDraft) {
      return {
        filename: `${quoteDraft.quoteNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateQuotationPDFBlob(activeFirm, recalcQuote(quoteDraft), {
          showTermsAndConditions: quoteDraft.showTermsAndConditions,
        }),
        title: `Quotation ${quoteDraft.quoteNo}`,
      };
    }
    if (docHubTab === 'challan' && challanDraft) {
      return {
        filename: `${challanDraft.challanNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateChallanPDFBlob(activeFirm, challanDraft),
        title: `Delivery Challan ${challanDraft.challanNo}`,
      };
    }
    if (docHubTab === 'letterpad') {
      const updated = { ...workspace.letterPad, toSubject: letterTo, body: letterBody };
      return {
        filename: `${activeFirm.initials}_Letterhead.pdf`,
        blob: generateLetterPadPDFBlob(activeFirm, updated),
        title: `${activeFirm.name} Letterhead`,
      };
    }
    if (docHubTab === 'credit' || docHubTab === 'debit') {
      const list = docHubTab === 'credit' ? creditNotes : debitNotes;
      const label = docHubTab === 'credit' ? 'Credit Notes (Sales Return)' : 'Debit Notes (Purchase Return)';
      return {
        filename: `${activeFirm.initials}_${docHubTab === 'credit' ? 'Credit_Notes' : 'Debit_Notes'}.pdf`,
        blob: generateReportPDFBlob({
          title: label,
          firm: activeFirm,
          periodLabel: activeFy === 'ALL' ? 'All Financial Years' : activeFy,
          headers: ['Note No', 'Date', 'Party Name', itemLabel, 'Batch', 'Qty', 'Reason', 'Amount'],
          rows: list.map((n) => [
            n.noteNo,
            n.date,
            n.partyName,
            n.medicineName,
            n.batchNo || '-',
            n.qty,
            n.reason,
            n.amount.toFixed(2),
          ]),
        }),
        title: label,
      };
    }
    return null;
  };

  const handleDownloadPDF = async () => {
    try {
      const built = await buildCurrentTabPDF();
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
      const built = await buildCurrentTabPDF();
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

  const openGenChallanModal = () => {
    if (!activeInvoice) return;
    setGenChallanForm({
      challanNo: `DC-2026-${String(88 + workspace.challans.length + 1).padStart(3, '0')}`,
      date: activeInvoice.date || new Date().toLocaleDateString('en-GB'),
      vehicleNo: '',
      receiverName: activeInvoice.customerName,
    });
    setGenChallanOpen(true);
  };

  const handlePreviewGenChallan = () => {
    if (!activeInvoice) return;
    openChallanPreviewFromInvoice(activeInvoice, genChallanForm);
    setGenChallanOpen(false);
  };

  const handleConfirmGenChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;
    const created = createChallanFromInvoice(activeInvoice, genChallanForm);
    setPreviewChallanDraft(null);
    setSelectedChallanId(created.id);
    setChallanDraft(structuredClone(created));
    setGenChallanOpen(false);
  };

  const handleSaveActiveDoc = () => {
    if (docHubTab === 'quotation' && quoteDraft) {
      handleSaveQuoteDraft();
      return;
    }
    if (docHubTab === 'challan' && challanDraft) {
      handleSaveChallanDraft();
      return;
    }
    if (docHubTab === 'letterpad') {
      saveLetterPad({
        ...workspace.letterPad,
        toSubject: letterTo,
        body: letterBody,
      });
      return;
    }
    saveStateNow();
    triggerSaveSuccess(
      docHubTab === 'credit'
        ? 'Credit Notes Saved!'
        : docHubTab === 'debit'
          ? 'Debit Notes Saved!'
          : 'Document Saved!',
      activeFirm.name
    );
  };

  const handleOpenDocumentPreview = () => {
    if (docHubTab === 'invoice' && activeInvoice) {
      navigate('invoice-print-preview', { invoiceId: activeInvoice.id });
      return;
    }
    setDocPreviewOpen(true);
  };

  const previewDocTitle =
    docHubTab === 'quotation'
      ? `Quotation Preview · ${quoteDraft?.quoteNo || 'Estimate'}`
      : docHubTab === 'challan'
        ? `Delivery Challan Preview · ${challanDraft?.challanNo || 'Dispatch'}`
        : docHubTab === 'credit'
          ? 'Credit Note Register Preview'
          : docHubTab === 'debit'
            ? 'Debit Note Register Preview'
            : docHubTab === 'letterpad'
              ? 'Official Letter Pad Preview'
              : `Tax Invoice Preview · ${activeInvoice?.invoiceNo || ''}`;

  return (
    <LayoutShell
      title={t('Billing & Dispatch Docs', 'बिलिंग और डिस्पैच दस्तावेज़')}
      subtitle={`${activeFirm.name} · ${activeFy === 'ALL' ? 'All FYs' : activeFy}`}
      backTo="dashboard"
      headerRight={
        docHubTab === 'visiting-card' ? undefined : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleOpenDocumentPreview();
              }}
              className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-white text-light-primary text-[12.5px] font-bold shadow-sm hover:bg-white/95"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                visibility
              </span>
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() =>
                navigate('invoice-print-preview', {
                  invoiceId: activeInvoice?.id,
                })
              }
              className="inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg bg-light-primary-container text-light-on-primary text-[12px] font-semibold border border-white/15"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                palette
              </span>
              <span className="hidden sm:inline">Themes</span>
            </button>
          </div>
        )
      }
      stickyFooter={
        docHubTab === 'visiting-card' ? undefined : (
          <div className="grid grid-cols-3 gap-2 w-full">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleDownloadPDF();
              }}
              className="w-full min-w-0 inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[13px] font-bold"
            >
              <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
                picture_as_pdf
              </span>
              <span className="truncate">PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                if (docHubTab === 'invoice' && activeInvoice) {
                  navigate('invoice-print-preview', { invoiceId: activeInvoice.id });
                } else {
                  setDocPreviewOpen(true);
                  window.setTimeout(() => window.print(), 180);
                }
              }}
              className="w-full min-w-0 inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[13px] font-bold"
            >
              <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
                print
              </span>
              <span className="truncate">Print</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleShare();
              }}
              className="w-full min-w-0 inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3 rounded-xl bg-[#16A34A] text-white text-[13px] font-bold shadow-sm"
            >
              <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
                share
              </span>
              <span className="truncate">Share</span>
            </button>
          </div>
        )
      }
    >
      {/* Shared Datalists for Auto-Suggest + Manual Entry across Quotations, Challans & Returns */}
      <datalist id="docs-med-suggestions">
        {workspace.medicines.map((m) => (
          <option key={m.id} value={m.name}>
            {m.pack} · ₹{m.saleRate}
          </option>
        ))}
      </datalist>
      <datalist id="docs-party-suggestions">
        {workspace.customers.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
        {workspace.suppliers.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
      <datalist id="docs-batch-suggestions">
        {workspace.batches.map((b) => (
          <option key={b.id} value={b.batchNo}>
            {b.medicineName}
          </option>
        ))}
      </datalist>
      {/* Large 2-Column (3-col on desktop) Document Head Selector */}
      <section aria-label="Document Types" className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
        {hubTabs.map((tab) => {
          const active = docHubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDocHubTab(tab.id)}
              className={`p-3 rounded-lg text-left flex items-start gap-2.5 transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary'
              }`}
            >
              <span
                className={`material-symbols-outlined text-title-lg shrink-0 mt-0.5 ${
                  active ? '' : 'text-light-primary dark:text-dark-primary'
                }`}
                aria-hidden="true"
              >
                {tab.icon}
              </span>
              <span className="min-w-0">
                <span className="block font-headline text-label-md leading-tight">{tab.title}</span>
                <span
                  className={`block text-[11px] mt-0.5 truncate ${
                    active ? 'opacity-85' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {tab.sub}
                </span>
              </span>
            </button>
          );
        })}
      </section>

      {/* PANEL 1: Tax Invoice */}
      {docHubTab === 'invoice' && (
        <section className="flex flex-col gap-3">
          {activeInvoice ? (
            <>
              <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  {activeFirm.logoDataUrl?.trim() && (
                    <img
                      src={activeFirm.logoDataUrl}
                      alt={`${activeFirm.name} logo`}
                      className="h-12 max-h-[52px] w-12 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                    />
                  )}
                  <div>
                    <span className="px-2 py-0.5 rounded-sm bg-light-primary text-light-on-primary text-[10px] font-semibold">
                      TAX INVOICE
                    </span>
                    <p className="font-body text-title-md mt-1">{activeInvoice.customerName}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {activeInvoice.invoiceNo} · {activeInvoice.date}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {fyInvoices.length > 1 && (
                    <select
                      value={activeInvoice.id}
                      onChange={(e) => setSelectedInvId(e.target.value)}
                      className="px-2 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm"
                    >
                      {fyInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNo}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={openGenChallanModal}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0F766E] text-white text-[13px] font-bold shadow-sm hover:opacity-95 shrink-0"
                  >
                    <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                      local_shipping
                    </span>
                    <span>Delivery Challan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('sales-invoice', { invoiceId: activeInvoice.id })}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-[13px] font-bold shrink-0"
                  >
                    New / Edit Bill
                  </button>
                </div>
              </div>

              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">#</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">{itemNameLabel}</th>
                      {isPharmacy && (
                        <>
                          <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Batch</th>
                          <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Exp</th>
                        </>
                      )}
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Qty</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Rate</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">GST%</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">GST Amt</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Gross Amt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {activeInvoice.items.map((item, idx) => {
                      const base = item.qty * item.rate;
                      const afterGen = base * (1 - (item.genDiscPercent || 0) / 100);
                      const splPct = Math.max(0, item.splDiscPercent || 0);
                      const afterDisc = splPct > 0 ? afterGen * (1 - splPct / 100) : afterGen;
                      const taxable =
                        activeInvoice.taxMode === 'incl'
                          ? afterDisc / (1 + item.gstPercent / 100)
                          : afterDisc;
                      const gstAmt =
                        activeInvoice.taxMode === 'incl'
                          ? afterDisc - taxable
                          : afterDisc * (item.gstPercent / 100);
                      const grossAmt = activeInvoice.taxMode === 'incl' ? afterDisc : afterDisc + gstAmt;
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">{idx + 1}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-medium">{item.medicineName}</td>
                          {isPharmacy && (
                            <>
                              <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{item.batchNo || '-'}</td>
                              <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{item.expiry || '-'}</td>
                            </>
                          )}
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">
                            {item.qty}
                            {item.freeQty > 0 ? ` + ${item.freeQty}` : ''}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">{formatINR(item.rate)}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">{item.gstPercent}%</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right text-light-secondary dark:text-dark-secondary">
                            {formatINR(gstAmt)}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                            {formatINR(grossAmt)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-light-surface-container-low dark:bg-dark-surface-container font-semibold">
                    <tr>
                      <td colSpan={isPharmacy ? 4 : 2} className="px-3 py-2.5 text-label-sm">
                        Grand Total (Incl. {formatINR(activeInvoice.cgstAmt + activeInvoice.sgstAmt + activeInvoice.igstAmt)} GST)
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {activeInvoice.items.reduce((s, i) => s + i.qty, 0)} +{' '}
                        {activeInvoice.items.reduce((s, i) => s + i.freeQty, 0)}
                      </td>
                      <td colSpan={3}></td>
                      <td className="px-3 py-2.5 text-right text-light-primary dark:text-dark-primary font-bold">
                        {formatINR(activeInvoice.grandTotal)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          ) : (
            <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center">
              No Tax Invoices created yet in this firm.
            </div>
          )}
        </section>
      )}

      {/* PANEL 2: Quotation / Estimate (Editable + Add/Remove Rows + Convert to Tax Invoice) */}
      {docHubTab === 'quotation' && (
        <section className="flex flex-col gap-3">
          <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {activeFirm.logoDataUrl?.trim() && (
                  <img
                    src={activeFirm.logoDataUrl}
                    alt={`${activeFirm.name} logo`}
                    className="h-11 max-h-[48px] w-11 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-sm bg-light-secondary text-light-on-secondary text-[10px] font-semibold">
                    QUOTATION / ESTIMATE
                  </span>
                  {workspace.quotations.length > 0 && (
                    <select
                      value={quoteDraft?.id ?? ''}
                      onChange={(e) => setSelectedQuoteId(e.target.value)}
                      className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent font-mono text-[11px]"
                    >
                      {workspace.quotations.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.quoteNo} ({q.customerName})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canCreateOrEdit && (
                  <button
                    type="button"
                    onClick={createNewQuotationDraft}
                    className="px-2.5 py-1.5 rounded-md border border-light-outline-variant text-label-sm"
                  >
                    + New Quote
                  </button>
                )}
                {quoteDraft && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        triggerActionFeedback(e);
                        setDocPreviewOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-bold"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        visibility
                      </span>
                      <span>Preview</span>
                    </button>
                    {canCreateOrEdit && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            triggerActionFeedback(e);
                            handleSaveQuoteDraft();
                          }}
                          className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm font-medium"
                        >
                          Save Quote
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            triggerActionFeedback(e);
                            const saved = saveQuotation(recalcQuote(quoteDraft));
                            convertQuotationToInvoice(saved.id);
                          }}
                          className="px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-sm font-medium"
                        >
                          Convert to Invoice
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {quoteDraft && (
              <div className="flex flex-col gap-3.5 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Customer / Party</span>
                  <input
                    type="text"
                    list="docs-party-suggestions"
                    value={quoteDraft.customerName}
                    onChange={(e) => setQuoteDraft({ ...quoteDraft, customerName: e.target.value })}
                    className={`${INPUT_CLS} font-semibold`}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3.5">
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Quote No</span>
                    <input
                      type="text"
                      value={quoteDraft.quoteNo}
                      onChange={(e) => setQuoteDraft({ ...quoteDraft, quoteNo: e.target.value })}
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Valid Till</span>
                    <input
                      type="text"
                      value={quoteDraft.validTill}
                      onChange={(e) => setQuoteDraft({ ...quoteDraft, validTill: e.target.value })}
                      className={INPUT_CLS}
                    />
                  </label>
                </div>
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(quoteDraft.showTermsAndConditions)}
                    onChange={(e) =>
                      setQuoteDraft({ ...quoteDraft, showTermsAndConditions: e.target.checked })
                    }
                    className="mt-0.5 w-4 h-4 accent-light-primary rounded"
                  />
                  <span className="text-[12.5px] leading-snug">
                    <strong className="block text-light-on-surface dark:text-dark-on-surface">
                      Show Terms &amp; Conditions
                    </strong>
                    <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {activeFirm.termsAndConditions?.trim()
                        ? 'Prints your Business Profile Terms & Conditions in the quotation footer.'
                        : 'Add Terms & Conditions in Edit Business Profile to print them here.'}
                    </span>
                  </span>
                </label>
              </div>
            )}
          </div>

          {quoteDraft ? (
            <>
              {/* Clean Readable Quotation Line Item Summary Cards (Tap to Edit in Modal) */}
              <div className="flex flex-col gap-3">
                {quoteDraft.items.map((item, idx) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary/60 transition-colors"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => openEditQuoteItemModal(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditQuoteItemModal(item);
                        }
                      }}
                      className="p-4 flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-light-primary/10 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-mono text-label-sm font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <h3 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                            {item.name || `Tap to enter ${itemLabel.toLowerCase()}...`}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body-sm text-light-on-surface-variant tabular-nums">
                          <span>
                            Qty: <strong className="text-light-on-surface dark:text-dark-on-surface">{item.qty}</strong>
                          </span>
                          <span>·</span>
                          <span>
                            Rate:{' '}
                            <strong className="text-light-on-surface dark:text-dark-on-surface">
                              {formatINR(item.rate)}
                            </strong>
                          </span>
                          {item.pack && (
                            <>
                              <span>·</span>
                              <span>Pack: {item.pack}</span>
                            </>
                          )}
                          {item.discPercent > 0 && (
                            <>
                              <span>·</span>
                              <span className="text-light-secondary font-medium">
                                Disc {item.discPercent}%
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0 tabular-nums">
                        <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                          {formatINR(item.total)}
                        </span>
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openEditQuoteItemModal(item)}
                            className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary text-label-sm font-semibold"
                          >
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                              edit
                            </span>
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setQuoteDraft((prev) =>
                                prev
                                  ? recalcQuote({
                                      ...prev,
                                      items: prev.items.filter((x) => x.id !== item.id),
                                    })
                                  : prev
                              )
                            }
                            aria-label="Delete quote item"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-error hover:bg-light-error-container/30"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 tabular-nums">
                <div>
                  <span className="block text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Proforma Estimate (No Stock Deduction)
                  </span>
                  <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Total Qty: {quoteDraft.items.reduce((s, i) => s + i.qty, 0)}
                  </span>
                </div>
                <span className="font-headline text-title-lg text-light-primary dark:text-dark-primary">
                  {formatINR(quoteDraft.totalAmount)}
                </span>
              </div>

              <button
                type="button"
                onClick={openAddQuoteItemModal}
                className="w-full min-h-[52px] py-3 px-4 rounded-xl border-2 border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-lg font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-secondary-container/30 transition-colors"
              >
                <span className="material-symbols-outlined text-title-lg text-light-secondary" aria-hidden="true">
                  add_circle
                </span>
                <span>+ Add Quotation Item</span>
              </button>
            </>
          ) : (
            <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center flex flex-col items-center gap-3">
              <p>No quotations created yet in this workspace.</p>
              <button
                type="button"
                onClick={createNewQuotationDraft}
                className="px-4 py-2 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                + Create First Quotation
              </button>
            </div>
          )}
        </section>
      )}

      {/* PANEL 3: Delivery Challan (Editable + Add/Remove Rows + Linked Invoice Badge) */}
      {docHubTab === 'challan' && (
        <section className="flex flex-col gap-3">
          <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {activeFirm.logoDataUrl?.trim() && (
                  <img
                    src={activeFirm.logoDataUrl}
                    alt={`${activeFirm.name} logo`}
                    className="h-11 max-h-[48px] w-11 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-sm bg-light-tertiary text-light-on-tertiary text-[10px] font-semibold">
                    DELIVERY CHALLAN
                  </span>
                  {workspace.challans.length > 0 && (
                    <select
                      value={challanDraft?.id ?? ''}
                      onChange={(e) => setSelectedChallanId(e.target.value)}
                      className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-transparent font-mono text-[11px]"
                    >
                      {workspace.challans.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.challanNo} ({c.receiverName})
                        </option>
                      ))}
                    </select>
                  )}
                  {challanDraft?.sourceInvoiceNo && (
                    <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container text-[10px] font-mono">
                      From Invoice: {challanDraft.sourceInvoiceNo}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {canCreateOrEdit && (
                  <button
                    type="button"
                    onClick={createNewChallanDraft}
                    className="px-2.5 py-1 rounded-md border border-light-outline-variant text-label-sm"
                  >
                    + New Challan
                  </button>
                )}
                {challanDraft && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        triggerActionFeedback(e);
                        setDocPreviewOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-bold"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        visibility
                      </span>
                      <span>Preview</span>
                    </button>
                    {canCreateOrEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setChallanDraft({
                              ...challanDraft,
                              status: challanDraft.status === 'In Transit' ? 'Delivered' : 'In Transit',
                            })
                          }
                          className={`px-2.5 py-1 rounded-full text-label-sm ${
                            challanDraft.status === 'Delivered'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-secondary-container text-light-on-secondary-container'
                          }`}
                        >
                          {challanDraft.status}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            triggerActionFeedback(e);
                            handleSaveChallanDraft();
                          }}
                          className="px-3 py-1 rounded-md bg-light-primary text-light-on-primary text-label-sm font-medium"
                        >
                          Save Challan
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {challanDraft && (
              <div className="flex flex-col gap-3.5 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Receiver / Consignee Name</span>
                  <input
                    type="text"
                    list="docs-party-suggestions"
                    value={challanDraft.receiverName}
                    onChange={(e) => setChallanDraft({ ...challanDraft, receiverName: e.target.value })}
                    className={`${INPUT_CLS} font-semibold`}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3.5">
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Challan No</span>
                    <input
                      type="text"
                      value={challanDraft.challanNo}
                      onChange={(e) => setChallanDraft({ ...challanDraft, challanNo: e.target.value })}
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Dispatch Date</span>
                    <input
                      type="text"
                      value={challanDraft.date}
                      onChange={(e) => setChallanDraft({ ...challanDraft, date: e.target.value })}
                      className={INPUT_CLS}
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Transport / Vehicle No</span>
                  <input
                    type="text"
                    value={challanDraft.vehicleNo}
                    onChange={(e) => setChallanDraft({ ...challanDraft, vehicleNo: e.target.value })}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </label>
              </div>
            )}
          </div>

          {challanDraft ? (
            <>
              {/* Clean Readable Delivery Challan Item Summary Cards */}
              <div className="flex flex-col gap-3">
                {challanDraft.items.map((item, idx) => (
                  <article
                    key={item.id}
                    className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary/60 transition-colors"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => openEditChallanItemModal(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openEditChallanItemModal(item);
                        }
                      }}
                      className="p-4 flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-light-primary/10 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-mono text-label-sm font-bold shrink-0">
                            {idx + 1}
                          </span>
                          <h3 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                            {item.name || `Tap to enter ${itemLabel.toLowerCase()}...`}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body-sm text-light-on-surface-variant tabular-nums">
                          {item.batchNo && <span className="font-mono">Batch: {item.batchNo}</span>}
                          {item.batchNo && item.pack && <span>·</span>}
                          {item.pack && <span>Pack: {item.pack}</span>}
                          <span>·</span>
                          <span>
                            Status: <strong>{challanDraft.status === 'Delivered' ? 'Delivered' : item.status}</strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0 tabular-nums">
                        <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                          {item.qty} Qty
                        </span>
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => openEditChallanItemModal(item)}
                            className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary text-label-sm font-semibold"
                          >
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                              edit
                            </span>
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setChallanDraft((prev) =>
                                prev
                                  ? { ...prev, items: prev.items.filter((x) => x.id !== item.id) }
                                  : prev
                              )
                            }
                            aria-label="Delete challan item"
                            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-error hover:bg-light-error-container/30"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
              </div>

              <button
                type="button"
                onClick={openAddChallanItemModal}
                className="w-full min-h-[52px] py-3 px-4 rounded-xl border-2 border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-lg font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-secondary-container/30 transition-colors"
              >
                <span className="material-symbols-outlined text-title-lg text-light-secondary" aria-hidden="true">
                  add_circle
                </span>
                <span>+ Add Dispatch Item</span>
              </button>
            </>
          ) : (
            <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center flex flex-col items-center gap-3">
              <p>No delivery challans created yet.</p>
              <button
                type="button"
                onClick={createNewChallanDraft}
                className="px-4 py-2 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold"
              >
                + Create First Delivery Challan
              </button>
            </div>
          )}
        </section>
      )}

      {/* PANEL 4: Credit Note */}
      {docHubTab === 'credit' && (
        <section className="flex flex-col gap-3">
          <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              {activeFirm.logoDataUrl?.trim() && (
                <img
                  src={activeFirm.logoDataUrl}
                  alt={`${activeFirm.name} logo`}
                  className="h-11 max-h-[48px] w-11 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                />
              )}
              <div>
                <span className="px-2 py-0.5 rounded-sm bg-success-container text-on-success-container text-[10px] font-semibold">
                  CREDIT NOTE (SALES RETURN)
                </span>
                <p className="font-body text-title-md mt-1">
                  {creditNotes[0]?.partyName || workspace.customers[0]?.name || 'No Sales Returns Yet'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  setDocPreviewOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-bold"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  visibility
                </span>
                <span>Preview</span>
              </button>
              {canCreateOrEdit && (
                <button
                  type="button"
                  onClick={() => openNoteModal('credit')}
                  className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
                >
                  + New CN
                </button>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">CN No</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Medicine</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Batch</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Ret Qty</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Reason</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Credit Amt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {creditNotes.map((cn) => (
                  <tr key={cn.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-light-primary dark:text-dark-primary">
                      {cn.noteNo}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium">{cn.medicineName}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{cn.batchNo}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">+{cn.qty}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{cn.reason}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                      {formatINR(cn.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-2.5 rounded-md bg-light-secondary-container/50 dark:bg-dark-secondary-container/30 text-light-on-secondary-container dark:text-dark-on-secondary-container text-body-sm">
            <strong>Stock &amp; Ledger:</strong> Adds returned strips back to inventory and reduces customer balance automatically.
          </div>
        </section>
      )}

      {/* PANEL 5: Debit Note */}
      {docHubTab === 'debit' && (
        <section className="flex flex-col gap-3">
          <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              {activeFirm.logoDataUrl?.trim() && (
                <img
                  src={activeFirm.logoDataUrl}
                  alt={`${activeFirm.name} logo`}
                  className="h-11 max-h-[48px] w-11 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                />
              )}
              <div>
                <span className="px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container text-[10px] font-semibold">
                  DEBIT NOTE (PURCHASE RETURN)
                </span>
                <p className="font-body text-title-md mt-1">
                  {debitNotes[0]?.partyName || workspace.suppliers[0]?.name || 'No Purchase Returns Yet'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  setDocPreviewOpen(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-bold"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  visibility
                </span>
                <span>Preview</span>
              </button>
              {canCreateOrEdit && (
                <button
                  type="button"
                  onClick={() => openNoteModal('debit')}
                  className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
                >
                  + New DN
                </button>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
            <table className="w-full text-left border-collapse text-body-sm tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">DN No</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Medicine</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Batch</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Ret Qty</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Reason</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Debit Amt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {debitNotes.map((dn) => (
                  <tr key={dn.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] text-light-primary dark:text-dark-primary">
                      {dn.noteNo}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium">{dn.medicineName}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{dn.batchNo}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">-{dn.qty}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{dn.reason}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                      {formatINR(dn.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-2.5 rounded-md bg-light-secondary-container/50 dark:bg-dark-secondary-container/30 text-light-on-secondary-container dark:text-dark-on-secondary-container text-body-sm">
            <strong>Stock &amp; Ledger:</strong> Deducts returned strips from inventory and reduces supplier payable balance automatically.
          </div>
        </section>
      )}

      {/* PANEL 6: Letter Pad */}
      {docHubTab === 'letterpad' && (
        <section className="flex flex-col gap-3">
          <article className="print-only-sheet p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3">
            <div className="flex items-start gap-3 pb-3 border-b-2 border-light-primary dark:border-dark-primary">
              {activeFirm.logoDataUrl?.trim() && (
                <img
                  src={activeFirm.logoDataUrl}
                  alt={`${activeFirm.name} logo`}
                  className="h-12 max-h-[54px] w-12 rounded-md object-contain bg-white border border-light-outline-variant p-0.5 shrink-0"
                />
              )}
              <div>
                <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary leading-tight uppercase">
                  {activeFirm.name}
                </h2>
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeFirm.address}
                </p>
                <p className="font-mono text-[10px] text-light-primary dark:text-dark-primary">
                  GSTIN: {activeFirm.gstin || 'URP'}
                  {isPharmacy && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
                </p>
                {(activeFirm.phone || activeFirm.email) && (
                  <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>To / Subject</span>
              <input
                type="text"
                value={letterTo}
                onChange={(e) => setLetterTo(e.target.value)}
                placeholder="Enter recipient / subject..."
                className={`${INPUT_CLS} font-medium`}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Letter Body (Editable &amp; Printable)</span>
              <textarea
                rows={6}
                value={letterBody}
                onChange={(e) => setLetterBody(e.target.value)}
                placeholder="Type official letter content here..."
                className="w-full px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-light-primary/35"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex flex-wrap items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => {
                    setLetterTo('');
                    setLetterBody('');
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface"
                >
                  New Blank Letter
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    setDocPreviewOpen(true);
                  }}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-md font-bold inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    visibility
                  </span>
                  <span>Preview</span>
                </button>
                {canCreateOrEdit && (
                  <button
                    type="button"
                    onClick={(e) => {
                      triggerActionFeedback(e);
                      saveLetterPad({
                        ...workspace.letterPad,
                        toSubject: letterTo,
                        body: letterBody,
                      });
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold"
                  >
                    Save Draft
                  </button>
                )}
              </div>
              <div className="text-right text-[11px]">
                <p className="font-semibold text-light-primary dark:text-dark-primary">
                  For {activeFirm.name}
                </p>
                <span className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Authorized Signatory
                </span>
              </div>
            </div>
          </article>
        </section>
      )}

      {/* PANEL 7: Standalone Digital Visiting Card Maker (Dual Optional QR Codes) */}
      {docHubTab === 'visiting-card' && <DigitalVisitingCardMaker />}

      {/* Spacious Add / Edit Quotation Item Modal */}
      <Modal
        open={quoteItemModalOpen && Boolean(quoteItemDraft)}
        title={editingQuoteItemId ? 'Edit Quotation Item' : 'Add Quotation Item'}
        subtitle={quoteDraft ? `Quotation ${quoteDraft.quoteNo}` : undefined}
        onClose={() => {
          setQuoteItemModalOpen(false);
          setEditingQuoteItemId(null);
          setQuoteItemDraft(null);
        }}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          quoteItemDraft && (
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 tabular-nums">
                <span className="block text-[12px] font-medium text-light-on-surface-variant">
                  Amount
                </span>
                <span className="block font-headline text-headline-sm font-bold text-light-primary dark:text-dark-primary truncate">
                  {formatINR(
                    Math.max(0, quoteItemDraft.qty) *
                      Math.max(0, quoteItemDraft.rate) *
                      (1 - Math.min(100, Math.max(0, quoteItemDraft.discPercent)) / 100)
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSaveQuoteItemDraft}
                className="min-h-[50px] px-7 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-title-sm font-bold shadow-sm shrink-0"
              >
                {editingQuoteItemId ? 'Save' : 'Add'}
              </button>
            </div>
          )
        }
      >
        {quoteItemDraft && (
          <div className="flex flex-col gap-4 pb-2">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>{itemNameLabel} (Auto-Suggest or Manual) *</span>
              <input
                type="text"
                list="docs-med-suggestions"
                value={quoteItemDraft.name}
                onChange={(e) => handleQuoteDraftNameChange(e.target.value)}
                placeholder={`Type or select ${itemLabel.toLowerCase()}...`}
                className={`${INPUT_CLS} font-semibold`}
              />
            </label>

            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Pack / Unit</span>
                <input
                  type="text"
                  value={quoteItemDraft.pack}
                  onChange={(e) => setQuoteItemDraft({ ...quoteItemDraft, pack: e.target.value })}
                  placeholder={isPharmacy ? '1x10' : '1 Pc'}
                  className={INPUT_CLS}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Qty *</span>
                <input
                  type="number"
                  min={0}
                  value={quoteItemDraft.qty || ''}
                  onChange={(e) =>
                    setQuoteItemDraft({
                      ...quoteItemDraft,
                      qty: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  placeholder="0"
                  className={`${INPUT_CLS} font-bold tabular-nums`}
                />
              </label>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Rate (₹) *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={quoteItemDraft.rate || ''}
                onChange={(e) =>
                  setQuoteItemDraft({
                    ...quoteItemDraft,
                    rate: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                placeholder="0.00"
                className={`${INPUT_CLS} font-bold tabular-nums`}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Discount %</span>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={quoteItemDraft.discPercent || ''}
                onChange={(e) =>
                  setQuoteItemDraft({
                    ...quoteItemDraft,
                    discPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  })
                }
                placeholder="0"
                className={`${INPUT_CLS} tabular-nums`}
              />
            </label>
          </div>
        )}
      </Modal>

      {/* Spacious Add / Edit Delivery Challan Item Modal */}
      <Modal
        open={challanItemModalOpen && Boolean(challanItemDraft)}
        title={editingChallanItemId ? 'Edit Dispatch Item' : 'Add Dispatch Item'}
        subtitle={challanDraft ? `Delivery Challan ${challanDraft.challanNo}` : undefined}
        onClose={() => {
          setChallanItemModalOpen(false);
          setEditingChallanItemId(null);
          setChallanItemDraft(null);
        }}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          challanItemDraft && (
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 tabular-nums">
                <span className="block text-[12px] font-medium text-light-on-surface-variant">
                  Dispatch Qty
                </span>
                <span className="block font-headline text-headline-sm font-bold text-light-primary dark:text-dark-primary">
                  {challanItemDraft.qty} {challanItemDraft.pack || 'Units'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSaveChallanItemDraft}
                className="min-h-[50px] px-7 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-title-sm font-bold shadow-sm shrink-0"
              >
                {editingChallanItemId ? 'Save' : 'Add'}
              </button>
            </div>
          )
        }
      >
        {challanItemDraft && (
          <div className="flex flex-col gap-4 pb-2">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>{itemNameLabel} (Auto-Suggest or Manual) *</span>
              <input
                type="text"
                list="docs-med-suggestions"
                value={challanItemDraft.name}
                onChange={(e) => handleChallanDraftNameChange(e.target.value)}
                placeholder={`Type or select ${itemLabel.toLowerCase()}...`}
                className={`${INPUT_CLS} font-semibold`}
              />
            </label>

            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Batch No</span>
                <input
                  type="text"
                  list="docs-batch-suggestions"
                  value={challanItemDraft.batchNo}
                  onChange={(e) =>
                    setChallanItemDraft({ ...challanItemDraft, batchNo: e.target.value })
                  }
                  placeholder="Optional"
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Pack / Unit</span>
                <input
                  type="text"
                  value={challanItemDraft.pack}
                  onChange={(e) =>
                    setChallanItemDraft({ ...challanItemDraft, pack: e.target.value })
                  }
                  placeholder={isPharmacy ? '1x10' : '1 Pc'}
                  className={INPUT_CLS}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Dispatch Qty *</span>
                <input
                  type="number"
                  min={0}
                  value={challanItemDraft.qty || ''}
                  onChange={(e) =>
                    setChallanItemDraft({
                      ...challanItemDraft,
                      qty: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  placeholder="0"
                  className={`${INPUT_CLS} font-bold tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Item Status</span>
                <input
                  type="text"
                  value={challanItemDraft.status}
                  onChange={(e) =>
                    setChallanItemDraft({ ...challanItemDraft, status: e.target.value })
                  }
                  placeholder="Packed"
                  className={INPUT_CLS}
                />
              </label>
            </div>
          </div>
        )}
      </Modal>

      {/* Spacious Full-Screen / Bottom-Sheet New Credit / Debit Note Modal */}
      <Modal
        open={noteModalType !== null}
        title={
          noteModalType === 'credit'
            ? 'Issue Credit Note (Sales Return)'
            : 'Issue Debit Note (Purchase Return)'
        }
        subtitle="Automatically adjusts batch stock & party ledger"
        onClose={() => setNoteModalType(null)}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 tabular-nums">
              <span className="block text-[12px] font-medium text-light-on-surface-variant">
                {noteModalType === 'credit' ? 'Credit Amount' : 'Debit Amount'}
              </span>
              <span className="block font-headline text-headline-sm font-bold text-light-primary dark:text-dark-primary">
                {formatINR(Math.max(0, parseFloat(noteForm.amount) || 0))}
              </span>
            </div>
            <button
              type="submit"
              form="return-note-form"
              className="min-h-[50px] px-7 rounded-xl bg-light-primary text-light-on-primary text-title-sm font-bold shadow-sm shrink-0"
            >
              Post Note
            </button>
          </div>
        }
      >
        <form id="return-note-form" onSubmit={handleSaveReturnNote} className="flex flex-col gap-4 pb-2">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Party Name (Auto-Suggest or Manual) *</span>
            <input
              type="text"
              list="docs-party-suggestions"
              required
              value={noteForm.partyName}
              onChange={(e) => setNoteForm((f) => ({ ...f, partyName: e.target.value }))}
              placeholder="Enter or select party name..."
              className={`${INPUT_CLS} font-semibold`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>{itemNameLabel} (Auto/Manual) *</span>
            <input
              type="text"
              list="docs-med-suggestions"
              required
              value={noteForm.medicineName}
              onChange={(e) => setNoteForm((f) => ({ ...f, medicineName: e.target.value }))}
              placeholder={`Enter or select ${itemLabel.toLowerCase()}...`}
              className={INPUT_CLS}
            />
          </label>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Batch No</span>
              <input
                type="text"
                list="docs-batch-suggestions"
                required
                value={noteForm.batchNo}
                onChange={(e) => setNoteForm((f) => ({ ...f, batchNo: e.target.value }))}
                placeholder="Batch No"
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Return Qty *</span>
              <input
                type="number"
                min={1}
                required
                value={noteForm.qty}
                onChange={(e) => setNoteForm((f) => ({ ...f, qty: e.target.value }))}
                placeholder="0"
                className={`${INPUT_CLS} font-bold tabular-nums`}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Reason</span>
              <select
                value={noteForm.reason}
                onChange={(e) => setNoteForm((f) => ({ ...f, reason: e.target.value }))}
                className={INPUT_CLS}
              >
                <option value="Near Expiry">Near Expiry</option>
                <option value="Damaged Strip">Damaged Strip</option>
                <option value="Excess Order">Excess Order</option>
                <option value="Recall">Batch Recall</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Amount (₹) *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={noteForm.amount}
                onChange={(e) => setNoteForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="0.00"
                className={`${INPUT_CLS} font-bold tabular-nums`}
              />
            </label>
          </div>
        </form>
      </Modal>

      {/* Spacious Generate Delivery Challan from Tax Invoice Modal */}
      <Modal
        open={genChallanOpen}
        title="Generate Delivery Challan"
        subtitle={
          activeInvoice
            ? `Linked to ${activeInvoice.invoiceNo} · ${activeInvoice.items.length} item(s)`
            : undefined
        }
        onClose={() => setGenChallanOpen(false)}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handlePreviewGenChallan();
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
              form="hub-gen-challan-form"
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
        <form id="hub-gen-challan-form" onSubmit={handleConfirmGenChallan} className="flex flex-col gap-4 pb-2">
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Challan No</span>
              <input
                required
                type="text"
                value={genChallanForm.challanNo}
                onChange={(e) => setGenChallanForm((f) => ({ ...f, challanNo: e.target.value }))}
                className={`${INPUT_CLS} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Dispatch Date</span>
              <input
                required
                type="text"
                value={genChallanForm.date}
                onChange={(e) => setGenChallanForm((f) => ({ ...f, date: e.target.value }))}
                className={INPUT_CLS}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Vehicle / Transport No *</span>
            <input
              required
              type="text"
              value={genChallanForm.vehicleNo}
              onChange={(e) => setGenChallanForm((f) => ({ ...f, vehicleNo: e.target.value }))}
              className={`${INPUT_CLS} font-mono`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Receiver Name *</span>
            <input
              required
              type="text"
              value={genChallanForm.receiverName}
              onChange={(e) => setGenChallanForm((f) => ({ ...f, receiverName: e.target.value }))}
              className={INPUT_CLS}
            />
          </label>
        </form>
      </Modal>

      {/* Complete Document Preview Modal (Quotation, Delivery Challan, Letter Pad, Credit Note, Debit Note) */}
      <Modal
        open={docPreviewOpen}
        title={previewDocTitle}
        subtitle={`${activeFirm.name} · Print-Ready Preview`}
        onClose={() => setDocPreviewOpen(false)}
        fullScreenMobile
        maxWidthClass="max-w-3xl"
        stickyFooter={
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleSaveActiveDoc();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                save
              </span>
              <span>Save</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleDownloadPDF();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                window.print();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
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
              className="min-h-[46px] px-3 rounded-xl bg-[#16A34A] hover:opacity-95 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>WhatsApp Share</span>
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          {docHubTab === 'challan' && isUnsavedChallanPreview && (
            <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-[12px] font-semibold flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                visibility
              </span>
              <span>Read-Only Preview · Not Saved Yet (Tap Save to store this Delivery Challan)</span>
            </div>
          )}
          <article className="print-only-sheet animate-paper-zoom bg-white text-slate-900 border-2 border-slate-300 rounded-xl p-4 sm:p-6 flex flex-col gap-4 shadow-sm">
          {/* Firm Letterhead */}
          <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-[#1E3A8A]">
            <div className="flex items-start gap-2.5 min-w-0">
              {activeFirm.logoDataUrl?.trim() && (
                <img
                  src={activeFirm.logoDataUrl}
                  alt={`${activeFirm.name} logo`}
                  className="h-12 max-h-[54px] w-12 rounded object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                />
              )}
              <div className="min-w-0">
                <h3 className="font-headline text-[17px] font-bold uppercase text-[#1E3A8A] leading-tight">
                  {activeFirm.name}
                </h3>
                <p className="text-[11.5px] text-slate-600">{activeFirm.address}</p>
                <p className="font-mono text-[10.5px] text-slate-700 mt-0.5">
                  GSTIN: {activeFirm.gstin || 'URP'}
                  {isPharmacy && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
                </p>
                {(activeFirm.phone || activeFirm.email) && (
                  <p className="text-[10.5px] text-slate-500">
                    {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2.5 py-1 rounded bg-[#1E3A8A] text-white text-[10.5px] font-bold uppercase tracking-wide">
                {docHubTab === 'quotation'
                  ? 'QUOTATION / ESTIMATE'
                  : docHubTab === 'challan'
                    ? 'DELIVERY CHALLAN'
                    : docHubTab === 'credit'
                      ? 'CREDIT NOTE'
                      : docHubTab === 'debit'
                        ? 'DEBIT NOTE'
                        : 'OFFICIAL LETTERHEAD'}
              </span>
              {docHubTab === 'quotation' && quoteDraft && (
                <p className="font-mono text-[11px] font-bold mt-1">{quoteDraft.quoteNo}</p>
              )}
              {docHubTab === 'challan' && challanDraft && (
                <p className="font-mono text-[11px] font-bold mt-1">{challanDraft.challanNo}</p>
              )}
            </div>
          </div>

          {/* Preview Body per Document Type */}
          {docHubTab === 'quotation' && quoteDraft && (
            <>
              <div className="grid grid-cols-2 gap-3 text-[12px] bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Party / Customer</span>
                  <span className="font-bold text-slate-900">{quoteDraft.customerName}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Valid Till</span>
                  <span className="font-semibold text-slate-900">{quoteDraft.validTill}</span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12px] tabular-nums">
                  <thead>
                    <tr className="bg-[#EEF2FF] text-[#1E3A8A] border-y border-[#1E3A8A]/30">
                      <th className="py-2 px-2">#</th>
                      <th className="py-2 px-2">{itemNameLabel}</th>
                      <th className="py-2 px-2">Pack</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">Rate</th>
                      <th className="py-2 px-2 text-right">Disc%</th>
                      <th className="py-2 px-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {quoteDraft.items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-2 px-2">{idx + 1}</td>
                        <td className="py-2 px-2 font-medium">{it.name}</td>
                        <td className="py-2 px-2">{it.pack}</td>
                        <td className="py-2 px-2 text-right">{it.qty}</td>
                        <td className="py-2 px-2 text-right">{formatINR(it.rate)}</td>
                        <td className="py-2 px-2 text-right">{it.discPercent}%</td>
                        <td className="py-2 px-2 text-right font-semibold">{formatINR(it.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                      <td colSpan={6} className="py-2 px-2 text-right">Estimated Total</td>
                      <td className="py-2 px-2 text-right text-[#1E3A8A]">{formatINR(quoteDraft.totalAmount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {quoteDraft.showTermsAndConditions && activeFirm.termsAndConditions?.trim() && (
                <div className="pt-2.5 border-t border-slate-200 text-[11px] text-slate-700">
                  <p className="font-bold text-slate-900 mb-0.5">Terms &amp; Conditions:</p>
                  <p className="whitespace-pre-line leading-relaxed">
                    {activeFirm.termsAndConditions.trim()}
                  </p>
                </div>
              )}
            </>
          )}

          {docHubTab === 'challan' && challanDraft && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12px] bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Consignee / Receiver</span>
                  <span className="font-bold text-slate-900">{challanDraft.receiverName}</span>
                </div>
                <div>
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Transport / Vehicle</span>
                  <span className="font-mono font-semibold text-slate-900">{challanDraft.vehicleNo}</span>
                </div>
                <div className="sm:text-right">
                  <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Dispatch Date · Status</span>
                  <span className="font-semibold text-slate-900">
                    {challanDraft.date} · {challanDraft.status}
                  </span>
                  {challanDraft.sourceInvoiceNo && (
                    <span className="block font-mono text-[10.5px] text-emerald-700 mt-0.5">
                      Ref Invoice: {challanDraft.sourceInvoiceNo}
                    </span>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[12px] tabular-nums">
                  <thead>
                    <tr className="bg-[#EEF2FF] text-[#1E3A8A] border-y border-[#1E3A8A]/30">
                      <th className="py-2 px-2">#</th>
                      <th className="py-2 px-2">{itemNameLabel}</th>
                      <th className="py-2 px-2">Batch</th>
                      <th className="py-2 px-2">Pack</th>
                      <th className="py-2 px-2 text-right">Dispatch Qty</th>
                      <th className="py-2 px-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {challanDraft.items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-2 px-2">{idx + 1}</td>
                        <td className="py-2 px-2 font-medium">{it.name}</td>
                        <td className="py-2 px-2 font-mono text-[11px]">{it.batchNo || '—'}</td>
                        <td className="py-2 px-2">{it.pack}</td>
                        <td className="py-2 px-2 text-right font-bold">{it.qty}</td>
                        <td className="py-2 px-2 text-right">{challanDraft.status === 'Delivered' ? 'Delivered' : it.status}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                      <td colSpan={4} className="py-2 px-2 text-right">Total Dispatched Units</td>
                      <td className="py-2 px-2 text-right text-[#1E3A8A]">
                        {challanDraft.items.reduce((s, it) => s + (Number(it.qty) || 0), 0)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          )}

          {(docHubTab === 'credit' || docHubTab === 'debit') && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12px] tabular-nums">
                <thead>
                  <tr className="bg-[#EEF2FF] text-[#1E3A8A] border-y border-[#1E3A8A]/30">
                    <th className="py-2 px-2">Note No</th>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">Party</th>
                    <th className="py-2 px-2">{itemLabel}</th>
                    <th className="py-2 px-2">Batch</th>
                    <th className="py-2 px-2 text-right">Qty</th>
                    <th className="py-2 px-2">Reason</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(docHubTab === 'credit' ? creditNotes : debitNotes).map((n) => (
                    <tr key={n.id}>
                      <td className="py-2 px-2 font-mono font-semibold">{n.noteNo}</td>
                      <td className="py-2 px-2">{n.date}</td>
                      <td className="py-2 px-2">{n.partyName}</td>
                      <td className="py-2 px-2 font-medium">{n.medicineName}</td>
                      <td className="py-2 px-2 font-mono text-[11px]">{n.batchNo}</td>
                      <td className="py-2 px-2 text-right">{n.qty}</td>
                      <td className="py-2 px-2">{n.reason}</td>
                      <td className="py-2 px-2 text-right font-bold">{formatINR(n.amount)}</td>
                    </tr>
                  ))}
                  {(docHubTab === 'credit' ? creditNotes : debitNotes).length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        No {docHubTab === 'credit' ? 'Credit Notes' : 'Debit Notes'} recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {docHubTab === 'letterpad' && (
            <div className="flex flex-col gap-3 py-2">
              <div className="text-[12.5px]">
                <span className="font-bold text-slate-600">To / Subject: </span>
                <span className="font-semibold text-slate-900">{letterTo || 'To Whom It May Concern'}</span>
              </div>
              <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-slate-800 min-h-[160px] p-3 rounded-lg bg-slate-50 border border-slate-200">
                {letterBody || '—'}
              </div>
            </div>
          )}

          {/* Signatory Footer */}
          <div className="flex items-end justify-between pt-4 mt-2 border-t border-slate-200 text-[11px] text-slate-600">
            <div>
              {docHubTab === 'challan' ? (
                <p>Receiver&apos;s Signature &amp; Stamp</p>
              ) : (
                <p>Jurisdiction: {activeFirm.jurisdiction || 'Local'}</p>
              )}
            </div>
            <div className="text-right">
              <p className="font-bold text-slate-900">For {activeFirm.name}</p>
              <p className="mt-5 text-[10px]">Authorized Signatory</p>
            </div>
          </div>
        </article>
        </div>
      </Modal>
    </LayoutShell>
  );
};
