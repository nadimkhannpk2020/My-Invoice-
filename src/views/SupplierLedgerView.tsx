import React, { useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { downloadCSV, formatINR } from '../utils/formatters';
import {
  downloadPDFBlob,
  generateLedgerPDFBlob,
  shareFileNatively,
} from '../utils/pdfShareUtils';

export const SupplierLedgerView: React.FC = () => {
  const {
    activeFirm,
    workspace,
    selectedSupplierId,
    setSelectedSupplierId,
    recordSupplierPayment,
    navigate,
    showToast,
    t,
  } = useApp();

  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('NEFT');
  const [payRef, setPayRef] = useState('');

  const supplier = useMemo(
    () => workspace.suppliers.find((s) => s.id === selectedSupplierId) || workspace.suppliers[0],
    [workspace.suppliers, selectedSupplierId]
  );

  const entries = useMemo(
    () =>
      supplier
        ? workspace.ledgerEntries.filter(
            (e) => e.partyType === 'supplier' && e.partyId === supplier.id
          )
        : [],
    [workspace.ledgerEntries, supplier]
  );

  const summary = useMemo(() => {
    const purchases = entries
      .filter((e) => e.drCr === 'Cr')
      .reduce((acc, e) => acc + e.amount, 0);
    const paid = entries
      .filter((e) => e.drCr === 'Dr')
      .reduce((acc, e) => acc + e.amount, 0);
    return {
      opening: supplier?.openingBalance ?? 0,
      purchases,
      paid,
    };
  }, [entries, supplier]);

  const buildStatementPDF = () => {
    if (!supplier) return null;
    const filename = `${supplier.name.replace(/[^\w-]+/g, '_')}_Supplier_Ledger.pdf`;
    const blob = generateLedgerPDFBlob({
      firm: activeFirm,
      partyType: 'supplier',
      partyName: supplier.name,
      partyGstin: supplier.gstin,
      partyPhone: supplier.phone,
      partyEmail: supplier.email,
      openingBalance: supplier.openingBalance,
      currentBalance: supplier.currentBalance,
      entries,
    });
    return { filename, blob };
  };

  const handleDownloadPDF = async () => {
    const built = buildStatementPDF();
    if (!built || !supplier) return;
    try {
      await downloadPDFBlob(built.filename, built.blob);
      showToast(`Saved PDF ledger statement for ${supplier.name}`);
    } catch {
      showToast('Unable to generate supplier ledger PDF');
    }
  };

  const handleSharePDF = async () => {
    const built = buildStatementPDF();
    if (!built || !supplier) return;
    try {
      const res = await shareFileNatively(
        built.filename,
        built.blob,
        `Supplier Ledger - ${supplier.name}`,
        `${activeFirm.name} · Supplier Ledger for ${supplier.name} · Payable: ${formatINR(supplier.currentBalance)} Cr`
      );
      showToast(res === 'shared' ? `Shared ledger statement for ${supplier.name}` : `Downloaded ${built.filename} to share`);
    } catch {
      showToast('Unable to share supplier ledger PDF');
    }
  };

  const handleExportCSV = () => {
    if (!supplier) return;
    downloadCSV(
      `${supplier.name.replace(/\s+/g, '_')}_Ledger.csv`,
      ['Date', 'Ref No', 'Particulars', 'Type', 'Amount (INR)', 'Balance (INR)'],
      entries.map((e) => [e.date, e.refNo, e.particulars, e.drCr, e.amount.toFixed(2), e.balanceAfter.toFixed(2)])
    );
    showToast(`Exported CSV ledger for ${supplier.name}`);
  };

  const handlePaySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier) return;
    const amt = parseFloat(payAmount);
    if (!amt || amt <= 0) return;
    recordSupplierPayment(supplier.id, amt, payMode, payRef.trim() || undefined);
    setPayAmount('');
    setPayRef('');
    setShowPayModal(false);
  };

  if (!supplier) {
    return (
      <LayoutShell title="Supplier Ledger" backTo="supplier-master">
        <div className="p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center">
          No supplier selected. Return to Supplier Master to add a stockist.
        </div>
      </LayoutShell>
    );
  }

  return (
    <LayoutShell
      title={t('Supplier Ledger', 'सप्लायर खाता')}
      subtitle={supplier.name}
      backTo="supplier-master"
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
            onClick={() => navigate('purchase-entry', { supplierId: supplier.id })}
            className="flex-1 py-3 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-center font-body text-label-lg"
          >
            {t('New Purchase', 'नई खरीद')}
          </button>
          <button
            type="button"
            onClick={() => {
              setPayAmount(String(supplier.currentBalance || ''));
              setShowPayModal(true);
            }}
            className="flex-1 py-3 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg"
          >
            {t('Pay Supplier', 'भुगतान करें')}
          </button>
        </div>
      }
    >
      {/* Supplier Switcher */}
      {workspace.suppliers.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Stockist Account
          </span>
          <select
            value={supplier.id}
            onChange={(e) => setSelectedSupplierId(e.target.value)}
            className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-body-sm font-medium"
          >
            {workspace.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({formatINR(s.currentBalance, false)})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Net Payable Card */}
      <section className="p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3 tabular-nums">
        <div className="flex items-center justify-between">
          <div>
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net Payable Balance
            </span>
            <p className="font-headline text-headline-lg text-light-primary dark:text-dark-primary">
              {formatINR(supplier.currentBalance)} Cr
            </p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant text-label-sm">
            Terms: {supplier.termsDays}d
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-body-sm pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Opening
            </span>
            <span className="font-medium">{formatINR(summary.opening, false)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Purchases
            </span>
            <span className="font-medium">{formatINR(summary.purchases, false)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Paid
            </span>
            <span className="font-medium text-success">{formatINR(summary.paid, false)}</span>
          </div>
        </div>
      </section>

      {/* Ledger Table */}
      <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
        <table className="w-full text-left border-collapse text-body-sm tabular-nums">
          <thead className="bg-light-primary text-light-on-primary">
            <tr>
              <th className="px-3 py-2.5 whitespace-nowrap">Date / Ref</th>
              <th className="px-3 py-2.5 whitespace-nowrap">Particulars</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-right">Amount</th>
              <th className="px-3 py-2.5 whitespace-nowrap text-right">Balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
            {entries.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No ledger entries recorded yet for {supplier.name}.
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
                      entry.drCr === 'Dr' ? 'text-success font-medium' : ''
                    }`}
                  >
                    {entry.particulars}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium whitespace-nowrap ${
                      entry.drCr === 'Dr' ? 'text-success' : ''
                    }`}
                  >
                    {formatINR(entry.amount)} {entry.drCr}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                    {formatINR(entry.balanceAfter)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pay Supplier Modal */}
      <Modal
        open={showPayModal}
        title={`Pay Supplier · ${supplier.name}`}
        onClose={() => setShowPayModal(false)}
      >
        <form onSubmit={handlePaySubmit} className="flex flex-col gap-4">
          <div className="p-3.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container flex items-center justify-between text-[14px] tabular-nums">
            <span className="font-medium">Net Payable</span>
            <strong className="text-[16px] text-light-primary dark:text-dark-primary">
              {formatINR(supplier.currentBalance)} Cr
            </strong>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Settlement Amount (₹) *
            </span>
            <input
              type="number"
              required
              min={1}
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="25000"
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[16px] font-semibold tabular-nums"
            />
          </label>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Settlement Mode
              </span>
              <select
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
              >
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="Cheque">Cheque</option>
                <option value="UPI">UPI</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                UTR / Cheque Ref
              </span>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="Auto PAY-#"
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
              Record Payout
            </button>
          </div>
        </form>
      </Modal>
    </LayoutShell>
  );
};
