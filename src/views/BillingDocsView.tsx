import React, { useEffect, useMemo, useState } from 'react';
import { BrandLogo, LayoutShell } from '../components/LayoutShell';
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
    saveLetterPad,
    saveQuotation,
    saveChallan,
    createChallanFromInvoice,
    convertQuotationToInvoice,
    addReturnNote,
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
    date: '05/12/2026',
    vehicleNo: 'MH-04-DK-4412',
    receiverName: '',
  });

  const [letterTo, setLetterTo] = useState(workspace.letterPad.toSubject);
  const [letterBody, setLetterBody] = useState(workspace.letterPad.body);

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

  // Return Note Modal state (Credit or Debit)
  const [noteModalType, setNoteModalType] = useState<'credit' | 'debit' | null>(null);
  const [noteForm, setNoteForm] = useState({
    partyName: '',
    medicineName: '',
    batchNo: '',
    qty: '5',
    reason: 'Near Expiry',
    amount: '750',
  });

  const openNoteModal = (type: 'credit' | 'debit') => {
    setNoteForm({
      partyName:
        type === 'credit'
          ? workspace.customers[0]?.name || ''
          : workspace.suppliers[0]?.name || '',
      medicineName: workspace.batches[0]?.medicineName || '',
      batchNo: workspace.batches[0]?.batchNo || '',
      qty: '5',
      reason: 'Near Expiry',
      amount: '750',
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
  ];

  // Quotation Row & Save Helpers
  const createNewQuotationDraft = () => {
    const num = 104 + workspace.quotations.length + 1;
    const fresh: QuotationRecord = {
      id: `qt-${Date.now()}`,
      quoteNo: `QTN-${num}`,
      customerName: workspace.customers[0]?.name || 'New Customer',
      validTill: '20/12/2026',
      fy: activeFy === 'ALL' ? 'FY 2026-27' : activeFy,
      items: [
        {
          id: `qi-${Date.now()}`,
          name: '',
          pack: '1x10',
          qty: 1,
          rate: 0,
          discPercent: 0,
          total: 0,
        },
      ],
      totalAmount: 0,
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

  const addQuoteRow = () => {
    setQuoteDraft((prev) => {
      const base: QuotationRecord = prev || {
        id: `qt-${Date.now()}`,
        quoteNo: `QTN-${105 + workspace.quotations.length}`,
        customerName: workspace.customers[0]?.name || 'Customer',
        validTill: '20/12/2026',
        items: [],
        totalAmount: 0,
      };
      return recalcQuote({
        ...base,
        items: [
          ...base.items,
          {
            id: `qi-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: '',
            pack: '1x10',
            qty: 1,
            rate: 0,
            discPercent: 0,
            total: 0,
          },
        ],
      });
    });
  };

  const updateQuoteRow = (
    rowId: string,
    patch: Partial<QuotationRecord['items'][number]>
  ) => {
    setQuoteDraft((prev) => {
      if (!prev) return prev;
      return recalcQuote({
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== rowId) return it;
          if (patch.name !== undefined) {
            const matched = workspace.medicines.find(
              (m) => m.name.toLowerCase() === patch.name!.trim().toLowerCase()
            );
            if (matched) {
              return {
                ...it,
                name: matched.name,
                pack: matched.pack,
                rate: matched.saleRate,
              };
            }
          }
          return { ...it, ...patch };
        }),
      });
    });
  };

  const handleSaveQuoteDraft = () => {
    if (!quoteDraft) return;
    const saved = saveQuotation(recalcQuote(quoteDraft));
    setSelectedQuoteId(saved.id);
    setQuoteDraft(structuredClone(saved));
  };

  // Challan Row & Save Helpers
  const createNewChallanDraft = () => {
    const num = 88 + workspace.challans.length + 1;
    const fresh: DeliveryChallanRecord = {
      id: `dc-${Date.now()}`,
      challanNo: `DC-2026-${String(num).padStart(3, '0')}`,
      date: '05/12/2026',
      vehicleNo: 'MH-04-DK-4412',
      receiverName: workspace.customers[0]?.name || 'Receiver Name',
      status: 'In Transit',
      fy: activeFy === 'ALL' ? 'FY 2026-27' : activeFy,
      items: [
        {
          id: `dci-${Date.now()}`,
          name: '',
          batchNo: '',
          pack: '1x10',
          qty: 1,
          status: 'Packed',
        },
      ],
    };
    setChallanDraft(fresh);
  };

  const addChallanRow = () => {
    setChallanDraft((prev) => {
      const base: DeliveryChallanRecord = prev || {
        id: `dc-${Date.now()}`,
        challanNo: `DC-2026-${String(89 + workspace.challans.length).padStart(3, '0')}`,
        date: '05/12/2026',
        vehicleNo: 'MH-04-DK-4412',
        receiverName: workspace.customers[0]?.name || 'Receiver',
        status: 'In Transit',
        items: [],
      };
      return {
        ...base,
        items: [
          ...base.items,
          {
            id: `dci-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            name: '',
            batchNo: 'STD',
            pack: '1x10',
            qty: 1,
            status: 'Packed',
          },
        ],
      };
    });
  };

  const updateChallanRow = (
    rowId: string,
    patch: Partial<DeliveryChallanRecord['items'][number]>
  ) => {
    setChallanDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((it) => {
          if (it.id !== rowId) return it;
          if (patch.name !== undefined) {
            const matched = workspace.medicines.find(
              (m) => m.name.toLowerCase() === patch.name!.trim().toLowerCase()
            );
            if (matched) {
              const batch = workspace.batches.find((b) => b.medicineId === matched.id);
              return {
                ...it,
                name: matched.name,
                pack: matched.pack,
                batchNo: batch?.batchNo || it.batchNo || 'STD',
              };
            }
          }
          return { ...it, ...patch };
        }),
      };
    });
  };

  const handleSaveChallanDraft = () => {
    if (!challanDraft) return;
    const saved = saveChallan({
      ...challanDraft,
      vehicleNo: challanDraft.vehicleNo.trim() || 'Transport',
      receiverName: challanDraft.receiverName.trim() || 'Receiver',
    });
    setSelectedChallanId(saved.id);
    setChallanDraft(structuredClone(saved));
  };

  // Generate Active Tab PDF Blob
  const buildCurrentTabPDF = (): { filename: string; blob: Blob; title: string } | null => {
    if (docHubTab === 'invoice' && activeInvoice) {
      const colProfile =
        workspace.columnProfiles[activeInvoice.formMode] || workspace.columnProfiles.pharma;
      return {
        filename: `${activeInvoice.invoiceNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateInvoicePDFBlob(activeFirm, activeInvoice, colProfile),
        title: `Tax Invoice ${activeInvoice.invoiceNo}`,
      };
    }
    if (docHubTab === 'quotation' && quoteDraft) {
      return {
        filename: `${quoteDraft.quoteNo.replace(/[^\w-]/g, '_')}.pdf`,
        blob: generateQuotationPDFBlob(activeFirm, recalcQuote(quoteDraft)),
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
      saveLetterPad(updated);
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
      const built = buildCurrentTabPDF();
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
      const built = buildCurrentTabPDF();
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
      date: activeInvoice.date || '05/12/2026',
      vehicleNo: 'MH-04-DK-4412',
      receiverName: activeInvoice.customerName,
    });
    setGenChallanOpen(true);
  };

  const handleConfirmGenChallan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;
    const created = createChallanFromInvoice(activeInvoice, genChallanForm);
    setSelectedChallanId(created.id);
    setChallanDraft(structuredClone(created));
    setGenChallanOpen(false);
  };

  return (
    <LayoutShell
      title={t('Billing & Dispatch Docs', 'बिलिंग और डिस्पैच दस्तावेज़')}
      subtitle={`${activeFirm.name} · ${activeFy === 'ALL' ? 'All FYs' : activeFy}`}
      backTo="dashboard"
      headerRight={
        <button
          type="button"
          onClick={() =>
            navigate('invoice-print-preview', {
              invoiceId: activeInvoice?.id,
            })
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm hover:opacity-95"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            print
          </span>
          <span>Themes</span>
        </button>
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
            onClick={() => {
              if (docHubTab === 'letterpad') {
                saveLetterPad({ ...workspace.letterPad, toSubject: letterTo, body: letterBody });
                window.print();
              } else {
                navigate('invoice-print-preview', { invoiceId: activeInvoice?.id });
              }
            }}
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
                <div>
                  <span className="px-2 py-0.5 rounded-sm bg-light-primary text-light-on-primary text-[10px] font-semibold">
                    TAX INVOICE
                  </span>
                  <p className="font-body text-title-md mt-1">{activeInvoice.customerName}</p>
                  <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {activeInvoice.invoiceNo} · {activeInvoice.date}
                  </p>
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
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary text-label-sm shrink-0"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      local_shipping
                    </span>
                    <span>Generate Challan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('sales-invoice', { invoiceId: activeInvoice.id })}
                    className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm shrink-0"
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
                      const afterGen = base * (1 - item.genDiscPercent / 100);
                      const afterDisc = afterGen * (1 - item.splDiscPercent / 100);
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
              <div className="flex items-center gap-2">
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
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={createNewQuotationDraft}
                  className="px-2.5 py-1.5 rounded-md border border-light-outline-variant text-label-sm"
                >
                  + New Quote
                </button>
                {quoteDraft && (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveQuoteDraft}
                      className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm font-medium"
                    >
                      Save Quote
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const saved = saveQuotation(recalcQuote(quoteDraft));
                        convertQuotationToInvoice(saved.id);
                      }}
                      className="px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-sm font-medium"
                    >
                      Convert to Invoice
                    </button>
                  </>
                )}
              </div>
            </div>

            {quoteDraft && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Quote No</span>
                  <input
                    type="text"
                    value={quoteDraft.quoteNo}
                    onChange={(e) => setQuoteDraft({ ...quoteDraft, quoteNo: e.target.value })}
                    className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant bg-transparent font-mono text-[11px]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Customer / Party</span>
                  <input
                    type="text"
                    list="docs-party-suggestions"
                    value={quoteDraft.customerName}
                    onChange={(e) => setQuoteDraft({ ...quoteDraft, customerName: e.target.value })}
                    className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant bg-transparent text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Valid Till</span>
                  <input
                    type="text"
                    value={quoteDraft.validTill}
                    onChange={(e) => setQuoteDraft({ ...quoteDraft, validTill: e.target.value })}
                    className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant bg-transparent text-body-sm"
                  />
                </label>
              </div>
            )}
          </div>

          {quoteDraft ? (
            <>
              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">#</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm min-w-[165px]">Product / Item (Auto/Manual)</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">Pack</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm text-right">Qty</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm text-right">Rate</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm text-right">Disc%</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm text-right">Est. Total</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {quoteDraft.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-2.5 py-2">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            list="docs-med-suggestions"
                            value={item.name}
                            onChange={(e) => updateQuoteRow(item.id, { name: e.target.value })}
                            placeholder="Type or select item..."
                            className="w-full px-2 py-1 rounded border border-light-outline-variant/70 bg-transparent text-body-sm font-medium"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={item.pack}
                            onChange={(e) => updateQuoteRow(item.id, { pack: e.target.value })}
                            className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={item.qty}
                            onChange={(e) => updateQuoteRow(item.id, { qty: Math.max(0, Number(e.target.value)) })}
                            className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.rate}
                            onChange={(e) => updateQuoteRow(item.id, { rate: Math.max(0, Number(e.target.value)) })}
                            className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={item.discPercent}
                            onChange={(e) => updateQuoteRow(item.id, { discPercent: Math.max(0, Number(e.target.value)) })}
                            className="w-14 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                          />
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap text-right font-semibold">
                          {formatINR(item.total)}
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setQuoteDraft((prev) =>
                                prev ? recalcQuote({ ...prev, items: prev.items.filter((x) => x.id !== item.id) }) : prev
                              )
                            }
                            aria-label="Delete quote row"
                            className="text-light-error"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-light-surface-container-low dark:bg-dark-surface-container font-semibold">
                    <tr>
                      <td colSpan={3} className="px-3 py-2.5 text-label-sm">
                        Proforma Estimate (No Stock Deduction)
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {quoteDraft.items.reduce((s, i) => s + i.qty, 0)}
                      </td>
                      <td colSpan={2}></td>
                      <td className="px-3 py-2.5 text-right text-light-primary dark:text-dark-primary font-bold">
                        {formatINR(quoteDraft.totalAmount)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <button
                type="button"
                onClick={addQuoteRow}
                className="w-full py-2.5 px-4 rounded-lg border-2 border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-md font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-light-secondary-container/30 transition-colors"
              >
                <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
                  add_circle
                </span>
                <span>+ Add Quotation Item Row</span>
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
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={createNewChallanDraft}
                  className="px-2.5 py-1 rounded-md border border-light-outline-variant text-label-sm"
                >
                  + New Challan
                </button>
                {challanDraft && (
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
                      onClick={handleSaveChallanDraft}
                      className="px-3 py-1 rounded-md bg-light-primary text-light-on-primary text-label-sm font-medium"
                    >
                      Save Challan
                    </button>
                  </>
                )}
              </div>
            </div>

            {challanDraft && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Challan No</span>
                  <input
                    type="text"
                    value={challanDraft.challanNo}
                    onChange={(e) => setChallanDraft({ ...challanDraft, challanNo: e.target.value })}
                    className="px-2 py-1.5 rounded-sm border border-light-outline-variant bg-transparent font-mono text-[11px]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Dispatch Date</span>
                  <input
                    type="text"
                    value={challanDraft.date}
                    onChange={(e) => setChallanDraft({ ...challanDraft, date: e.target.value })}
                    className="px-2 py-1.5 rounded-sm border border-light-outline-variant bg-transparent text-[11px]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Transport / Vehicle</span>
                  <input
                    type="text"
                    value={challanDraft.vehicleNo}
                    onChange={(e) => setChallanDraft({ ...challanDraft, vehicleNo: e.target.value })}
                    className="px-2 py-1.5 rounded-sm border border-light-outline-variant bg-transparent font-mono text-[11px]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[11px] text-light-on-surface-variant">Receiver Name</span>
                  <input
                    type="text"
                    list="docs-party-suggestions"
                    value={challanDraft.receiverName}
                    onChange={(e) => setChallanDraft({ ...challanDraft, receiverName: e.target.value })}
                    className="px-2 py-1.5 rounded-sm border border-light-outline-variant bg-transparent text-[11px]"
                  />
                </label>
              </div>
            )}
          </div>

          {challanDraft ? (
            <>
              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">#</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm min-w-[165px]">Item / Medicine (Auto/Manual)</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">Batch</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">Pack</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm text-right">Dispatch Qty</th>
                      <th className="px-2.5 py-2 whitespace-nowrap text-label-sm">Status</th>
                      <th className="px-2 py-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {challanDraft.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-2.5 py-2">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            list="docs-med-suggestions"
                            value={item.name}
                            onChange={(e) => updateChallanRow(item.id, { name: e.target.value })}
                            placeholder="Type or select item..."
                            className="w-full px-2 py-1 rounded border border-light-outline-variant/70 bg-transparent text-body-sm font-medium"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            list="docs-batch-suggestions"
                            value={item.batchNo}
                            onChange={(e) => updateChallanRow(item.id, { batchNo: e.target.value })}
                            className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent font-mono text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={item.pack}
                            onChange={(e) => updateChallanRow(item.id, { pack: e.target.value })}
                            className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={item.qty}
                            onChange={(e) => updateChallanRow(item.id, { qty: Math.max(0, Number(e.target.value)) })}
                            className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right font-semibold"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={challanDraft.status === 'Delivered' ? 'Delivered' : item.status}
                            onChange={(e) => updateChallanRow(item.id, { status: e.target.value })}
                            className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-[11px]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <button
                            type="button"
                            onClick={() =>
                              setChallanDraft((prev) =>
                                prev ? { ...prev, items: prev.items.filter((x) => x.id !== item.id) } : prev
                              )
                            }
                            aria-label="Delete challan row"
                            className="text-light-error"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              delete
                            </span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <button
                type="button"
                onClick={addChallanRow}
                className="w-full py-2.5 px-4 rounded-lg border-2 border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-md font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-light-secondary-container/30 transition-colors"
              >
                <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
                  add_circle
                </span>
                <span>+ Add Dispatch Item Row</span>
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
            <div>
              <span className="px-2 py-0.5 rounded-sm bg-success-container text-on-success-container text-[10px] font-semibold">
                CREDIT NOTE (SALES RETURN)
              </span>
              <p className="font-body text-title-md mt-1">
                {creditNotes[0]?.partyName || workspace.customers[0]?.name || 'No Sales Returns Yet'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNoteModal('credit')}
              className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
            >
              + New CN
            </button>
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
            <div>
              <span className="px-2 py-0.5 rounded-sm bg-warning-container text-on-warning-container text-[10px] font-semibold">
                DEBIT NOTE (PURCHASE RETURN)
              </span>
              <p className="font-body text-title-md mt-1">
                {debitNotes[0]?.partyName || workspace.suppliers[0]?.name || 'No Purchase Returns Yet'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openNoteModal('debit')}
              className="px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
            >
              + New DN
            </button>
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
              <BrandLogo className="w-10 h-10 rounded-md border border-light-outline-variant shrink-0" />
              <div>
                <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary leading-tight uppercase">
                  {activeFirm.name}
                </h2>
                <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {activeFirm.address}
                </p>
                <p className="font-mono text-[10px] text-light-primary dark:text-dark-primary">
                  GSTIN: {activeFirm.gstin || 'URP'} · DL: {activeFirm.drugLicence || 'N/A'}
                </p>
                {(activeFirm.phone || activeFirm.email) && (
                  <p className="text-[10px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {[activeFirm.phone, activeFirm.email].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                To / Subject
              </span>
              <input
                type="text"
                value={letterTo}
                onChange={(e) => setLetterTo(e.target.value)}
                className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm font-medium"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Letter Body (Editable &amp; Printable)
              </span>
              <textarea
                rows={6}
                value={letterBody}
                onChange={(e) => setLetterBody(e.target.value)}
                className="w-full px-2.5 py-2 rounded-sm border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm leading-relaxed"
              />
            </label>

            <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
              <button
                type="button"
                onClick={() =>
                  saveLetterPad({
                    ...workspace.letterPad,
                    toSubject: letterTo,
                    body: letterBody,
                  })
                }
                className="no-print px-3 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
              >
                Save Letterhead Draft
              </button>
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

      {/* New Credit / Debit Note Modal */}
      <Modal
        open={noteModalType !== null}
        title={noteModalType === 'credit' ? 'Issue Credit Note (Sales Return)' : 'Issue Debit Note (Purchase Return)'}
        onClose={() => setNoteModalType(null)}
      >
        <form onSubmit={handleSaveReturnNote} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Party Name (Auto-Suggest or Manual)
            </span>
            <input
              type="text"
              list="docs-party-suggestions"
              required
              value={noteForm.partyName}
              onChange={(e) => setNoteForm((f) => ({ ...f, partyName: e.target.value }))}
              className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Medicine Name (Auto/Manual)
              </span>
              <input
                type="text"
                list="docs-med-suggestions"
                required
                value={noteForm.medicineName}
                onChange={(e) => setNoteForm((f) => ({ ...f, medicineName: e.target.value }))}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Batch No
              </span>
              <input
                type="text"
                list="docs-batch-suggestions"
                required
                value={noteForm.batchNo}
                onChange={(e) => setNoteForm((f) => ({ ...f, batchNo: e.target.value }))}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-body-sm uppercase"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Return Qty
              </span>
              <input
                type="number"
                min={1}
                required
                value={noteForm.qty}
                onChange={(e) => setNoteForm((f) => ({ ...f, qty: e.target.value }))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Reason
              </span>
              <select
                value={noteForm.reason}
                onChange={(e) => setNoteForm((f) => ({ ...f, reason: e.target.value }))}
                className="px-2 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm"
              >
                <option value="Near Expiry">Near Expiry</option>
                <option value="Damaged Strip">Damaged Strip</option>
                <option value="Excess Order">Excess Order</option>
                <option value="Recall">Batch Recall</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Amount ₹
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={noteForm.amount}
                onChange={(e) => setNoteForm((f) => ({ ...f, amount: e.target.value }))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md tabular-nums"
              />
            </label>
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNoteModalType(null)}
              className="flex-1 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-md bg-light-primary text-light-on-primary text-label-lg"
            >
              Post Note
            </button>
          </div>
        </form>
      </Modal>

      {/* Generate Delivery Challan from Tax Invoice Modal */}
      <Modal
        open={genChallanOpen}
        title="Generate Delivery Challan from Invoice"
        onClose={() => setGenChallanOpen(false)}
      >
        <form onSubmit={handleConfirmGenChallan} className="flex flex-col gap-3">
          <p className="text-body-sm text-light-on-surface-variant">
            Copies all <strong>{activeInvoice?.items.length ?? 0}</strong> item(s) from{' '}
            <strong className="font-mono">{activeInvoice?.invoiceNo}</strong> directly into a Delivery Challan.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Challan No</span>
              <input
                required
                type="text"
                value={genChallanForm.challanNo}
                onChange={(e) => setGenChallanForm((f) => ({ ...f, challanNo: e.target.value }))}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-transparent font-mono text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Dispatch Date</span>
              <input
                required
                type="text"
                value={genChallanForm.date}
                onChange={(e) => setGenChallanForm((f) => ({ ...f, date: e.target.value }))}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-transparent text-body-sm"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Vehicle / Transport No *</span>
            <input
              required
              type="text"
              value={genChallanForm.vehicleNo}
              onChange={(e) => setGenChallanForm((f) => ({ ...f, vehicleNo: e.target.value }))}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-transparent font-mono text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Receiver Name *</span>
            <input
              required
              type="text"
              value={genChallanForm.receiverName}
              onChange={(e) => setGenChallanForm((f) => ({ ...f, receiverName: e.target.value }))}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-transparent text-body-sm"
            />
          </label>
          <button
            type="submit"
            className="py-2.5 rounded-md bg-light-secondary text-light-on-secondary text-label-lg font-semibold"
          >
            Create Delivery Challan
          </button>
        </form>
      </Modal>
    </LayoutShell>
  );
};
