import React, { useEffect, useMemo, useState } from 'react';
import { BrandLogo, LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { DocHubTab, useApp } from '../context/AppContext';
import { formatINR, formatLakhs } from '../utils/formatters';

export const BillingDocsView: React.FC = () => {
  const {
    activeFirm,
    workspace,
    docHubTab,
    setDocHubTab,
    saveLetterPad,
    updateChallan,
    convertQuotationToInvoice,
    addReturnNote,
    navigate,
    showToast,
    t,
  } = useApp();

  const [selectedInvId, setSelectedInvId] = useState<string>(workspace.salesInvoices[0]?.id ?? '');
  const activeInvoice = useMemo(
    () => workspace.salesInvoices.find((i) => i.id === selectedInvId) || workspace.salesInvoices[0],
    [workspace.salesInvoices, selectedInvId]
  );

  const activeQuote = workspace.quotations[0];
  const activeChallan = workspace.challans[0];

  const [vehicleNo, setVehicleNo] = useState(activeChallan?.vehicleNo ?? 'MH-02-EQ-4418');
  const [receiverName, setReceiverName] = useState(activeChallan?.receiverName ?? 'R. Sharma (Store)');
  const [challanStatus, setChallanStatus] = useState<'In Transit' | 'Delivered'>(
    activeChallan?.status ?? 'In Transit'
  );

  const [letterTo, setLetterTo] = useState(workspace.letterPad.toSubject);
  const [letterBody, setLetterBody] = useState(workspace.letterPad.body);

  useEffect(() => {
    setSelectedInvId(workspace.salesInvoices[0]?.id ?? '');
  }, [activeFirm.id, workspace.salesInvoices]);

  useEffect(() => {
    if (activeChallan) {
      setVehicleNo(activeChallan.vehicleNo);
      setReceiverName(activeChallan.receiverName);
      setChallanStatus(activeChallan.status);
    }
  }, [activeChallan?.id, activeFirm.id]);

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
          ? workspace.customers[0]?.name || 'LifeCare Medicals'
          : workspace.suppliers[0]?.name || 'Cipla Healthcare Depot',
      medicineName: workspace.batches[0]?.medicineName || 'Augmentin 625 Duo',
      batchNo: workspace.batches[0]?.batchNo || 'AG9102C',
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
    () => workspace.salesInvoices.reduce((s, i) => s + i.grandTotal, 0),
    [workspace.salesInvoices]
  );

  const creditNotes = useMemo(
    () => workspace.returnNotes.filter((n) => n.type === 'credit'),
    [workspace.returnNotes]
  );
  const debitNotes = useMemo(
    () => workspace.returnNotes.filter((n) => n.type === 'debit'),
    [workspace.returnNotes]
  );

  const hubTabs: Array<{ id: DocHubTab; title: string; sub: string; icon: string }> = [
    {
      id: 'invoice',
      title: 'Tax Invoice',
      sub: `${workspace.salesInvoices.length} Bills · ${formatLakhs(totalSalesVal)}`,
      icon: 'receipt_long',
    },
    {
      id: 'quotation',
      title: 'Quotation',
      sub: `${workspace.quotations.length} Quotes · Estimate`,
      icon: 'request_quote',
    },
    {
      id: 'challan',
      title: 'Delivery Challan',
      sub: `${workspace.challans.length} Dispatches · ${challanStatus}`,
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

  const handleShare = async () => {
    const shareText = `${activeFirm.name} · ${docHubTab.toUpperCase()} document summary`;
    if (navigator.share) {
      try {
        await navigator.share({ title: activeFirm.name, text: shareText });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(shareText);
    } catch {
      // ignore clipboard errors
    }
    showToast('Document link & summary copied to clipboard');
  };

  const handleSaveChallanDetails = () => {
    if (!activeChallan) return;
    updateChallan({
      ...activeChallan,
      vehicleNo: vehicleNo.trim(),
      receiverName: receiverName.trim(),
      status: challanStatus,
    });
    showToast(`Updated ${activeChallan.challanNo} dispatch info`);
  };

  return (
    <LayoutShell
      title={t('Billing & Dispatch Docs', 'बिलिंग और डिस्पैच दस्तावेज़')}
      subtitle={`${activeFirm.name} · Unified Document Hub`}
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
            <span>Share</span>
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
            className="inline-flex items-center justify-center gap-1 py-2.5 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-md"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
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
                <div className="flex items-center gap-2">
                  {workspace.salesInvoices.length > 1 && (
                    <select
                      value={activeInvoice.id}
                      onChange={(e) => setSelectedInvId(e.target.value)}
                      className="px-2 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-sm"
                    >
                      {workspace.salesInvoices.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoiceNo}
                        </option>
                      ))}
                    </select>
                  )}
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
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Medicine / Item</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Batch</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Exp</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Qty</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Rate</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">GST</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {activeInvoice.items.map((item, idx) => {
                      const base = item.qty * item.rate;
                      const afterGen = base * (1 - item.genDiscPercent / 100);
                      const taxable = afterGen * (1 - item.splDiscPercent / 100);
                      const net = taxable * (1 + item.gstPercent / 100);
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2.5">{idx + 1}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-medium">{item.medicineName}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{item.batchNo}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{item.expiry}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">
                            {item.qty}
                            {item.freeQty > 0 ? ` + ${item.freeQty}` : ''}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">{formatINR(item.rate)}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right">{item.gstPercent}%</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                            {formatINR(net)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-light-surface-container-low dark:bg-dark-surface-container font-semibold">
                    <tr>
                      <td colSpan={4} className="px-3 py-2.5 text-label-sm">
                        Grand Total (Incl. {formatINR(activeInvoice.cgstAmt + activeInvoice.sgstAmt + activeInvoice.igstAmt)} GST)
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {activeInvoice.items.reduce((s, i) => s + i.qty, 0)} +{' '}
                        {activeInvoice.items.reduce((s, i) => s + i.freeQty, 0)}
                      </td>
                      <td colSpan={2}></td>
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

      {/* PANEL 2: Quotation / Estimate */}
      {docHubTab === 'quotation' && (
        <section className="flex flex-col gap-3">
          {activeQuote ? (
            <>
              <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded-sm bg-light-secondary text-light-on-secondary text-[10px] font-semibold">
                    QUOTATION / ESTIMATE
                  </span>
                  <p className="font-body text-title-md mt-1">{activeQuote.customerName}</p>
                  <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {activeQuote.quoteNo} · Valid Till {activeQuote.validTill}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => convertQuotationToInvoice(activeQuote.id)}
                  className="px-3 py-1.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-sm shrink-0"
                >
                  Convert Bill
                </button>
              </div>

              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">#</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Product / Item</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Pack</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Qty</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Rate</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Disc%</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Est. Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {activeQuote.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5">{idx + 1}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-medium">{item.name}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{item.pack}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">{item.qty}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">{formatINR(item.rate)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right">{item.discPercent}%</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">
                          {formatINR(item.total)}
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
                        {activeQuote.items.reduce((s, i) => s + i.qty, 0)}
                      </td>
                      <td colSpan={2}></td>
                      <td className="px-3 py-2.5 text-right text-light-primary dark:text-dark-primary font-bold">
                        {formatINR(activeQuote.totalAmount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          ) : (
            <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center">
              No quotations available in this workspace.
            </div>
          )}
        </section>
      )}

      {/* PANEL 3: Delivery Challan */}
      {docHubTab === 'challan' && (
        <section className="flex flex-col gap-3">
          {activeChallan ? (
            <>
              <div className="p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded-sm bg-light-tertiary text-light-on-tertiary text-[10px] font-semibold">
                      DELIVERY CHALLAN
                    </span>
                    <p className="font-mono text-mono-sm text-light-primary dark:text-dark-primary mt-1">
                      {activeChallan.challanNo} · Goods Dispatch
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setChallanStatus((s) => (s === 'In Transit' ? 'Delivered' : 'In Transit'))
                      }
                      className={`px-2.5 py-1 rounded-full text-label-sm ${
                        challanStatus === 'Delivered'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-secondary-container text-light-on-secondary-container'
                      }`}
                    >
                      {challanStatus}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveChallanDetails}
                      className="px-2.5 py-1 rounded-md bg-light-primary text-light-on-primary text-label-sm"
                    >
                      Save
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Transport / Vehicle
                    </span>
                    <input
                      type="text"
                      value={vehicleNo}
                      onChange={(e) => setVehicleNo(e.target.value)}
                      className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-[11px]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Receiver Name
                    </span>
                    <input
                      type="text"
                      value={receiverName}
                      onChange={(e) => setReceiverName(e.target.value)}
                      className="px-2.5 py-1.5 rounded-sm border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-[11px]"
                    />
                  </label>
                </div>
              </div>

              <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <table className="w-full text-left border-collapse text-body-sm tabular-nums">
                  <thead className="bg-light-primary text-light-on-primary">
                    <tr>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">#</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Item / Medicine</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Batch</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Pack</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm text-right">Dispatch Qty</th>
                      <th className="px-3 py-2.5 whitespace-nowrap text-label-sm">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {activeChallan.items.map((item, idx) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2.5">{idx + 1}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-medium">{item.name}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px]">{item.batchNo}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-[11px]">{item.pack}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-right font-semibold">{item.qty}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-[11px] text-light-primary dark:text-dark-primary">
                          {challanStatus === 'Delivered' ? 'Delivered' : item.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant text-center">
              No delivery challans created yet.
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
                {creditNotes[0]?.partyName || 'LifeCare Medicals & Chemist'}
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
                {debitNotes[0]?.partyName || 'Cipla Healthcare Depot'}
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
                  GSTIN: {activeFirm.gstin} · DL: {activeFirm.drugLicence}
                </p>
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
              Party Name
            </span>
            <input
              type="text"
              required
              value={noteForm.partyName}
              onChange={(e) => setNoteForm((f) => ({ ...f, partyName: e.target.value }))}
              className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Medicine Name
              </span>
              <input
                type="text"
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
    </LayoutShell>
  );
};
