import React, { useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { PaymentMode } from '../types';
import { downloadCSV, formatINR } from '../utils/formatters';
import {
  downloadPDFBlob,
  generateLedgerPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';

export const CustomerLedgerView: React.FC = () => {
  const {
    activeFirm,
    workspace,
    selectedCustomerId,
    setSelectedCustomerId,
    recordCustomerPayment,
    navigate,
    showToast,
    t,
  } = useApp();

  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('UPI');
  const [payRef, setPayRef] = useState('');

  const customer = useMemo(
    () => workspace.customers.find((c) => c.id === selectedCustomerId) || workspace.customers[0],
    [workspace.customers, selectedCustomerId]
  );

  const entries = useMemo(
    () =>
      customer
        ? workspace.ledgerEntries.filter(
            (e) => e.partyType === 'customer' && e.partyId === customer.id
          )
        : [],
    [workspace.ledgerEntries, customer]
  );

  const summary = useMemo(() => {
    const totalBilled = entries
      .filter((e) => e.drCr === 'Dr')
      .reduce((acc, e) => acc + e.amount, 0);
    const totalReceived = entries
      .filter((e) => e.drCr === 'Cr')
      .reduce((acc, e) => acc + e.amount, 0);
    return {
      opening: customer?.openingBalance ?? 0,
      totalBilled,
      totalReceived,
    };
  }, [entries, customer]);

  const limitPct = customer && customer.creditLimit > 0
    ? Math.min(100, Math.round((customer.currentBalance / customer.creditLimit) * 1000) / 10)
    : 0;

  const buildStatementPDF = () => {
    if (!customer) return null;
    const filename = `${customer.name.replace(/[^\w-]+/g, '_')}_Ledger_Statement.pdf`;
    const blob = generateLedgerPDFBlob({
      firm: activeFirm,
      partyType: 'customer',
      partyName: customer.name,
      partyGstin: customer.gstin,
      partyPhone: customer.phone,
      partyEmail: customer.email,
      openingBalance: customer.openingBalance,
      currentBalance: customer.currentBalance,
      entries,
    });
    return { filename, blob };
  };

  const handleDownloadPDF = async () => {
    const built = buildStatementPDF();
    if (!built || !customer) return;
    try {
      await downloadPDFBlob(built.filename, built.blob);
      showToast(`Saved PDF ledger statement for ${customer.name}`);
    } catch {
      showToast('Unable to generate ledger PDF');
    }
  };

  const handleSharePDF = async () => {
    const built = buildStatementPDF();
    if (!built || !customer) return;
    try {
      const res = await shareFileNatively(
        built.filename,
        built.blob,
        `Customer Ledger - ${customer.name}`,
        `${activeFirm.name} · Ledger Statement for ${customer.name} · Closing: ${formatINR(customer.currentBalance)} Dr`
      );
      showToast(res === 'shared' ? `Shared ledger statement for ${customer.name}` : `Downloaded ${built.filename} to share`);
    } catch {
      showToast('Unable to share ledger PDF');
    }
  };

  const handleExportCSV = () => {
    if (!customer) return;
    downloadCSV(
      `${customer.name.replace(/\s+/g, '_')}_Ledger.csv`,
      ['Date', 'Ref No', 'Particulars', 'Type', 'Amount (INR)', 'Balance (INR)'],
      entries.map((e) => [e.date, e.refNo, e.particulars, e.drCr, e.amount.toFixed(2), e.balanceAfter.toFixed(2)])
    );
    showToast(`Exported CSV ledger for ${customer.name}`);
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    const amt = parseFloat(payAmount);
    if (!amt || amt <= 0) return;
    recordCustomerPayment(customer.id, amt, payMode, payRef.trim() || undefined);
    setPayAmount('');
    setPayRef('');
    setShowPayModal(false);
  };

  if (!customer) {
    return (
      <LayoutShell title="Customer Ledger" backTo="customer-master">
        <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center">
          No customer selected. Return to Customer Master to add a party.
        </div>
      </LayoutShell>
    );
  }

  return (
    <LayoutShell
      title={t('Customer Ledger', 'ग्राहक खाता')}
      subtitle={customer.name}
      backTo="customer-master"
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleSharePDF}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              share
            </span>
            <span className="hidden sm:inline">Share</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            title="Export CSV"
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-light-on-primary/30 text-light-on-primary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              download
            </span>
            <span className="hidden sm:inline">CSV</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => navigate('sales-invoice', { customerId: customer.id })}
            className="flex-1 py-3 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-center font-body text-label-lg"
          >
            {t('New Invoice', 'नया बिल')}
          </button>
          <button
            type="button"
            onClick={() => {
              setPayAmount(String(customer.currentBalance || ''));
              setShowPayModal(true);
            }}
            className="flex-1 py-3 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg"
          >
            {t('Receive Payment', 'भुगतान प्राप्त करें')}
          </button>
        </div>
      }
    >
      {/* Quick Party Switcher on Desktop/Mobile */}
      {workspace.customers.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Party Account
          </span>
          <select
            value={customer.id}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-body-sm font-medium"
          >
            {workspace.customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({formatINR(c.currentBalance, false)})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Outstanding Summary Card */}
      <section className="p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3 tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Closing Balance (Receivable)
            </span>
            <p className="font-headline text-headline-lg text-light-primary dark:text-dark-primary">
              {formatINR(customer.currentBalance)} Dr
            </p>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-label-sm shrink-0 ${
              limitPct >= 90
                ? 'bg-light-error-container text-light-on-error-container'
                : 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
            }`}
          >
            {limitPct}% of Limit
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              limitPct >= 90 ? 'bg-light-error' : 'bg-light-secondary dark:bg-dark-secondary'
            }`}
            style={{ width: `${Math.max(4, Math.min(100, limitPct))}%` }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 text-body-sm pt-1">
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Opening
            </span>
            <span className="font-medium">{formatINR(summary.opening, false)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Total Billed
            </span>
            <span className="font-medium">{formatINR(summary.totalBilled, false)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Received
            </span>
            <span className="font-medium text-success">{formatINR(summary.totalReceived, false)}</span>
          </div>
        </div>
      </section>

      {/* Ledger Entries Table */}
      <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
        <table className="w-full text-left border-collapse text-body-sm tabular-nums">
          <thead className="bg-light-primary text-light-on-primary">
            <tr>
              <th className="px-3 py-2.5 whitespace-nowrap">Date / Ref</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Particulars</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-right">Dr / Cr</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No ledger transactions recorded yet for {customer.name}.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {entry.date}
                    <span className="block font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {entry.refNo}
                    </span>
                  </td>
                  <td
                    className={`px-3 py-2.5 whitespace-nowrap ${
                      entry.drCr === 'Cr' ? 'text-success font-medium' : ''
                    }`}
                  >
                    {entry.particulars}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium whitespace-nowrap ${
                      entry.drCr === 'Cr' ? 'text-success' : ''
                    }`}
                  >
                    {formatINR(entry.amount, false)} {entry.drCr}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                    {formatINR(entry.balanceAfter, false)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Receive Payment Modal */}
      <Modal
        open={showPayModal}
        title={`Receive Payment · ${customer.name}`}
        onClose={() => setShowPayModal(false)}
      >
        <form onSubmit={handlePaymentSubmit} className="flex flex-col gap-4">
          <div className="p-3.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between text-[14px] tabular-nums">
            <span className="font-medium">Current Receivable</span>
            <strong className="text-[16px] text-light-primary dark:text-dark-primary">
              {formatINR(customer.currentBalance)} Dr
            </strong>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Amount Received (₹) *
            </span>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="15000"
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[16px] font-semibold tabular-nums"
            />
          </label>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Payment Mode
              </span>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
              >
                <option value="UPI">UPI</option>
                <option value="NEFT">NEFT / RTGS</option>
                <option value="Cash">Cash</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Receipt Ref No
              </span>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Auto RCPT-#"
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px]"
              />
            </label>
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowPayModal(false)}
              className="flex-1 min-h-[50px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[50px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[15px] font-bold"
            >
              Post Receipt
            </button>
          </div>
        </form>
      </Modal>
    </LayoutShell>
  );
};
