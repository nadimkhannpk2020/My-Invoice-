import React, { useEffect, useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { formatINR, formatLakhs } from '../utils/formatters';

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

export const SupplierMasterView: React.FC = () => {
  const {
    workspace,
    isPharmacy,
    navigate,
    pendingQuickAddScreen,
    clearPendingQuickAdd,
    addSupplier,
    canCreateOrEdit,
    t,
  } = useApp();
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  useEffect(() => {
    if (pendingQuickAddScreen === 'supplier-master') {
      setShowAddModal(true);
      clearPendingQuickAdd();
    }
  }, [pendingQuickAddScreen]);

  const [form, setForm] = useState({
    name: '',
    location: '',
    category: isPharmacy ? 'C&F Stockist' : 'Distributor',
    gstin: '',
    drugLicence: '',
    phone: '',
    email: '',
    termsDays: '30',
    paymentModes: 'NEFT / RTGS',
    openingBalance: '0',
  });

  const totalPayable = useMemo(
    () => workspace.suppliers.reduce((sum, s) => sum + s.currentBalance, 0),
    [workspace.suppliers]
  );

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workspace.suppliers;
    return workspace.suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.location.toLowerCase().includes(q) ||
        s.gstin.toLowerCase().includes(q) ||
        s.drugLicence.toLowerCase().includes(q)
    );
  }, [workspace.suppliers, search]);

  const handleAddSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const created = addSupplier({
      name: form.name.trim(),
      location: form.location.trim() || 'Mumbai',
      category: form.category.trim() || (isPharmacy ? 'Stockist' : 'Supplier'),
      gstin: form.gstin.trim().toUpperCase() || 'URP',
      drugLicence: isPharmacy ? form.drugLicence.trim().toUpperCase() : '',
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      termsDays: Math.max(0, parseInt(form.termsDays, 10) || 30),
      paymentModes: form.paymentModes.trim() || 'NEFT / RTGS',
      openingBalance: Math.max(0, parseFloat(form.openingBalance) || 0),
    });
    setForm({
      name: '',
      location: '',
      category: isPharmacy ? 'C&F Stockist' : 'Distributor',
      gstin: '',
      drugLicence: '',
      phone: '',
      email: '',
      termsDays: '30',
      paymentModes: 'NEFT / RTGS',
      openingBalance: '0',
    });
    setShowAddModal(false);
    navigate('supplier-ledger', { supplierId: created.id });
  };

  return (
    <LayoutShell
      title={t('Supplier Master', 'सप्लायर मास्टर')}
      subtitle={`${workspace.suppliers.length} ${t('Stockists', 'स्टॉकिस्ट')} · ${formatLakhs(totalPayable)} ${t('Payable', 'देय')}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        canCreateOrEdit ? (
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_business
            </span>
            <span>{t('Add', 'जोड़ें')}</span>
          </button>
        ) : undefined
      }
    >
      {/* Search Bar */}
      <div className="relative">
        <span
          className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant text-title-md"
          aria-hidden="true"
        >
          search
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search stockist, depot, GSTIN...', 'स्टॉकिस्ट, डिपो, GSTIN खोजें...')}
          className="w-full min-h-[48px] pl-11 pr-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/30"
        />
      </div>

      {/* Supplier Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredSuppliers.length === 0 ? (
          <div className="col-span-full p-6 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No suppliers match your search.
          </div>
        ) : (
          filteredSuppliers.map((sup) => (
            <button
              key={sup.id}
              type="button"
              onClick={() => navigate('supplier-ledger', { supplierId: sup.id })}
              className="text-left p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary transition-colors flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="min-w-0">
                  <h2 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                    {sup.name}
                  </h2>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {sup.location} · {sup.category}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant text-label-sm shrink-0">
                  {sup.termsDays} Days
                </span>
              </div>

              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                GSTIN: {sup.gstin}
                {isPharmacy && sup.drugLicence ? ` · DL: ${sup.drugLicence}` : ''}
                {sup.phone ? ` · ${sup.phone}` : ''}
              </p>

              <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums w-full">
                <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {sup.paymentModes}
                </span>
                <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                  {formatINR(sup.currentBalance)} Cr
                </span>
              </div>
            </button>
          ))
        )}
      </section>

      {/* Spacious Full-Screen / Bottom-Sheet Add Supplier Modal */}
      <Modal
        open={showAddModal}
        title={t('Add Supplier / Stockist', 'नया सप्लायर जोड़ें')}
        subtitle="Add a new vendor or stockist to this firm"
        onClose={() => setShowAddModal(false)}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="min-h-[50px] px-5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-title-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-supplier-form"
              className="flex-1 min-h-[50px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-title-sm font-bold shadow-sm"
            >
              Save Supplier
            </button>
          </div>
        }
      >
        <form id="add-supplier-form" onSubmit={handleAddSupplier} className="flex flex-col gap-4 pb-2">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>
              {isPharmacy ? 'Stockist / Depot Name *' : 'Supplier / Vendor Name *'}
            </span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder={isPharmacy ? 'e.g. Lupin C&F Depot' : 'e.g. Bharat Spares Wholesale'}
              className={`${INPUT_CLS} font-semibold`}
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Location</span>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                placeholder="Bhiwandi, Thane"
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Category</span>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                placeholder={isPharmacy ? 'C&F Stockist' : 'Distributor'}
                className={INPUT_CLS}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Phone Number (Optional)</span>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98XXXXXXXX"
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Email (Optional)</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="vendor@example.com"
                className={INPUT_CLS}
              />
            </label>
          </div>

          <div className={`grid gap-3.5 ${isPharmacy ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>GSTIN</span>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
                placeholder="27AAACC1450K1Z8"
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
            {isPharmacy && (
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Drug Licence (20B/21B)</span>
                <input
                  type="text"
                  value={form.drugLicence}
                  onChange={(e) => setForm((f) => ({ ...f, drugLicence: e.target.value }))}
                  placeholder="MH-TH1-20B-112"
                  className={`${INPUT_CLS} font-mono uppercase`}
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Credit Terms (Days)</span>
              <input
                type="number"
                min={0}
                value={form.termsDays}
                onChange={(e) => setForm((f) => ({ ...f, termsDays: e.target.value }))}
                className={`${INPUT_CLS} tabular-nums`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Opening Cr (₹)</span>
              <input
                type="number"
                min={0}
                value={form.openingBalance}
                onChange={(e) => setForm((f) => ({ ...f, openingBalance: e.target.value }))}
                className={`${INPUT_CLS} tabular-nums`}
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Payment Modes</span>
            <input
              type="text"
              value={form.paymentModes}
              onChange={(e) => setForm((f) => ({ ...f, paymentModes: e.target.value }))}
              className={INPUT_CLS}
            />
          </label>
        </form>
      </Modal>
    </LayoutShell>
  );
};
