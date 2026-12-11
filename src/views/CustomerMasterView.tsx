import React, { useEffect, useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { useApp } from '../context/AppContext';
import { Customer } from '../types';
import { formatINR, formatLakhs } from '../utils/formatters';
import { parseCustomerVoiceCommand } from '../utils/voiceCommandUtils';

type CustomerFilter = 'all' | 'Retail Pharmacy' | 'Hospital' | 'Wholesale' | 'Overdue';

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

export const CustomerMasterView: React.FC = () => {
  const {
    workspace,
    isPharmacy,
    navigate,
    pendingQuickAddScreen,
    clearPendingQuickAdd,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    canCreateOrEdit,
    canDeleteRecords,
    language,
    showToast,
    t,
  } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const buildEmptyForm = () => ({
    name: '',
    area: '',
    category: (isPharmacy ? 'Retail Pharmacy' : 'Wholesale') as Customer['category'],
    gstin: '',
    drugLicence: '',
    phone: '',
    email: '',
    specialDisc: '0',
    creditLimit: '100000',
    openingBalance: '0',
  });

  const [form, setForm] = useState<{
    name: string;
    area: string;
    category: Customer['category'];
    gstin: string;
    drugLicence: string;
    phone: string;
    email: string;
    specialDisc: string;
    creditLimit: string;
    openingBalance: string;
  }>(buildEmptyForm);

  const totalReceivable = useMemo(
    () => workspace.customers.reduce((sum, c) => sum + c.currentBalance, 0),
    [workspace.customers]
  );

  const overdueCount = useMemo(
    () =>
      workspace.customers.filter((c) => c.status === 'Overdue' || c.currentBalance > c.creditLimit)
        .length,
    [workspace.customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.customers.filter((c) => {
      const matchesFilter =
        filter === 'all'
          ? true
          : filter === 'Overdue'
          ? c.status === 'Overdue' || c.currentBalance > c.creditLimit
          : c.category === filter;
      if (!matchesFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.area.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.drugLicence.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [workspace.customers, filter, search]);

  const openAddModal = () => {
    setEditingCustomerId(null);
    setForm(buildEmptyForm());
    setShowCustomerModal(true);
  };

  useEffect(() => {
    if (pendingQuickAddScreen === 'customer-master') {
      openAddModal();
      clearPendingQuickAdd();
    }
  }, [pendingQuickAddScreen]);

  const openEditModal = (cust: Customer) => {
    setEditingCustomerId(cust.id);
    setForm({
      name: cust.name,
      area: cust.area,
      category: cust.category,
      gstin: cust.gstin === 'URP' ? '' : cust.gstin,
      drugLicence: cust.drugLicence || '',
      phone: cust.phone || '',
      email: cust.email || '',
      specialDisc: String(cust.specialDisc ?? 0),
      creditLimit: String(cust.creditLimit ?? 0),
      openingBalance: String(cust.openingBalance ?? 0),
    });
    setShowCustomerModal(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const opening = Math.max(0, parseFloat(form.openingBalance) || 0);
    const limit = Math.max(0, parseFloat(form.creditLimit) || 0);
    const payload = {
      name: form.name.trim(),
      area: form.area.trim() || 'Mumbai',
      category: form.category,
      gstin: form.gstin.trim().toUpperCase() || 'URP',
      drugLicence: isPharmacy ? form.drugLicence.trim().toUpperCase() : '',
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      specialDisc: Math.max(0, Math.min(50, parseFloat(form.specialDisc) || 0)),
      creditLimit: limit,
      openingBalance: opening,
      status: (opening > limit && limit > 0 ? 'Overdue' : 'Active') as Customer['status'],
    };

    if (editingCustomerId) {
      updateCustomer(editingCustomerId, payload);
      setShowCustomerModal(false);
      setEditingCustomerId(null);
      setForm(buildEmptyForm());
      return;
    }

    const created = addCustomer(payload);
    setForm(buildEmptyForm());
    setShowCustomerModal(false);
    navigate('customer-ledger', { customerId: created.id });
  };

  const handleConfirmDelete = () => {
    if (!deletingCustomer) return;
    deleteCustomer(deletingCustomer.id);
    setDeletingCustomer(null);
  };

  const handleVoiceFillCustomer = (transcript: string) => {
    const parsed = parseCustomerVoiceCommand(transcript, isPharmacy);
    setForm((prev) => ({
      ...prev,
      name: parsed.name || prev.name,
      phone: parsed.phone || prev.phone,
      area: parsed.area || prev.area,
      gstin: parsed.gstin || prev.gstin,
      drugLicence: isPharmacy ? parsed.drugLicence || prev.drugLicence : '',
      email: parsed.email || prev.email,
    }));
    setVoiceModalOpen(false);
    setShowCustomerModal(true);
    showToast(`Voice filled ${parsed.name || 'customer'} details — review & save`);
  };

  return (
    <LayoutShell
      title={t('Customer Master', 'ग्राहक मास्टर')}
      subtitle={`${workspace.customers.length} ${t('Buyers', 'खरीदार')} · ${formatLakhs(totalReceivable)} ${t('Receivable', 'प्राप्य')}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        canCreateOrEdit ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditingCustomerId(null);
                setVoiceModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                mic
              </span>
              <span className="hidden sm:inline">Voice Add</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                person_add
              </span>
              <span>{t('Add', 'जोड़ें')}</span>
            </button>
          </div>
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
          placeholder={
            isPharmacy
              ? t('Search pharmacy, clinic, GSTIN, DL...', 'फार्मेसी, क्लिनिक, GSTIN, DL खोजें...')
              : t('Search customer, city, GSTIN, phone...', 'ग्राहक, शहर, GSTIN खोजें...')
          }
          className="w-full min-h-[48px] pl-11 pr-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/30"
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(
          (isPharmacy
            ? [
                { id: 'all', label: `All (${workspace.customers.length})`, tone: 'primary' },
                { id: 'Retail Pharmacy', label: 'Retailers', tone: 'neutral' },
                { id: 'Hospital', label: 'Hospitals', tone: 'neutral' },
                { id: 'Overdue', label: `Overdue (${overdueCount})`, tone: 'error' },
              ]
            : [
                { id: 'all', label: `All (${workspace.customers.length})`, tone: 'primary' },
                { id: 'Wholesale', label: 'Wholesale / B2B', tone: 'neutral' },
                { id: 'Overdue', label: `Overdue (${overdueCount})`, tone: 'error' },
              ]) as Array<{ id: CustomerFilter; label: string; tone: 'primary' | 'neutral' | 'error' }>
        ).map((tab) => {
          const active = filter === tab.id;
          let classes =
            'px-3.5 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors border ';
          if (active && tab.tone === 'error') {
            classes += 'bg-light-error text-light-on-error border-light-error';
          } else if (active) {
            classes +=
              'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary';
          } else if (tab.tone === 'error') {
            classes +=
              'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container border-transparent';
          } else {
            classes +=
              'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border-transparent';
          }
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={classes}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Customer Cards with Accessible Edit & Delete Actions */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredCustomers.length === 0 ? (
          <div className="col-span-full p-6 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No matching customers found. Tap <strong>Add</strong> to create a new buyer party.
          </div>
        ) : (
          filteredCustomers.map((cust) => {
            const isOverdue =
              cust.status === 'Overdue' ||
              (cust.creditLimit > 0 && cust.currentBalance > cust.creditLimit);
            return (
              <article
                key={cust.id}
                className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/70 dark:hover:border-dark-primary/70 transition-colors flex flex-col justify-between overflow-hidden"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => navigate('customer-ledger', { customerId: cust.id })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      navigate('customer-ledger', { customerId: cust.id });
                    }
                  }}
                  className="p-4 flex flex-col gap-2 cursor-pointer text-left"
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div className="min-w-0">
                      <h2 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                        {cust.name}
                      </h2>
                      <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {cust.area} · {cust.category}
                      </p>
                    </div>
                    {isOverdue ? (
                      <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container text-label-sm shrink-0">
                        Overdue
                      </span>
                    ) : cust.specialDisc > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-sm shrink-0">
                        Spl {cust.specialDisc}%
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container text-label-sm shrink-0">
                        Active
                      </span>
                    )}
                  </div>

                  <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    GSTIN: {cust.gstin}
                    {isPharmacy && cust.drugLicence ? ` · DL: ${cust.drugLicence}` : ''}
                    {cust.phone ? ` · ${cust.phone}` : ''}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 tabular-nums w-full">
                    <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Limit: {formatINR(cust.creditLimit, false)}
                    </span>
                    <span
                      className={`font-headline text-title-md ${
                        isOverdue
                          ? 'text-light-error dark:text-dark-error'
                          : 'text-light-primary dark:text-dark-primary'
                      }`}
                    >
                      {formatINR(cust.currentBalance)} Dr
                    </span>
                  </div>
                </div>

                {/* Clear Accessible Edit & Delete Action Row */}
                <div
                  className={`px-3.5 py-2.5 bg-light-surface-container-low/70 dark:bg-dark-surface-container/60 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 grid ${
                    canCreateOrEdit && canDeleteRecords
                      ? 'grid-cols-3'
                      : canCreateOrEdit
                        ? 'grid-cols-2'
                        : 'grid-cols-1'
                  } gap-2`}
                >
                  <button
                    type="button"
                    onClick={() => navigate('customer-ledger', { customerId: cust.id })}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-label-sm font-semibold hover:border-light-primary"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      account_balance_wallet
                    </span>
                    <span>Ledger</span>
                  </button>
                  {canCreateOrEdit && (
                    <button
                      type="button"
                      onClick={() => openEditModal(cust)}
                      aria-label={`Edit ${cust.name}`}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 rounded-lg bg-light-secondary-container/70 dark:bg-dark-secondary-container text-light-on-secondary-container dark:text-dark-on-secondary-container text-label-sm font-semibold hover:opacity-90"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        edit
                      </span>
                      <span>Edit</span>
                    </button>
                  )}
                  {canDeleteRecords && (
                    <button
                      type="button"
                      onClick={() => setDeletingCustomer(cust)}
                      aria-label={`Delete ${cust.name}`}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1 px-2.5 rounded-lg bg-light-error-container/70 dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-label-sm font-semibold hover:opacity-90"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        delete
                      </span>
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Spacious Add / Edit Customer Modal */}
      <Modal
        open={showCustomerModal}
        title={
          editingCustomerId
            ? t('Edit Customer Party', 'ग्राहक विवरण संपादित करें')
            : t('Add Customer Party', 'नया ग्राहक जोड़ें')
        }
        subtitle={
          editingCustomerId
            ? 'Updates party details while keeping ledger & invoices intact'
            : 'Create a new buyer party in this firm'
        }
        onClose={() => {
          setShowCustomerModal(false);
          setEditingCustomerId(null);
        }}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setShowCustomerModal(false);
                setEditingCustomerId(null);
              }}
              className="min-h-[50px] px-5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-title-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="customer-party-form"
              className="flex-1 min-h-[50px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-title-sm font-bold shadow-sm"
            >
              {editingCustomerId ? 'Save Changes' : 'Save Customer'}
            </button>
          </div>
        }
      >
        <form id="customer-party-form" onSubmit={handleSaveCustomer} className="flex flex-col gap-4 pb-2">
          {!editingCustomerId && (
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
              <span className="text-[12px] text-light-on-surface-variant">
                Dictate Name, Mobile, Address &amp; GSTIN{isPharmacy ? ' / DL' : ''}
              </span>
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg bg-light-secondary text-light-on-secondary text-label-sm font-semibold shrink-0"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  mic
                </span>
                <span>Voice Fill</span>
              </button>
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>
              {isPharmacy ? 'Pharmacy / Hospital Name *' : 'Customer / Party Name *'}
            </span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder={isPharmacy ? 'e.g. Wellness Forever Chemist' : 'e.g. Metro Hardware Traders'}
              className={`${INPUT_CLS} font-semibold`}
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Area / City</span>
              <input
                type="text"
                value={form.area}
                onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
                placeholder="Dadar West, Mumbai"
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Category</span>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as Customer['category'] }))
                }
                className={INPUT_CLS}
              >
                {isPharmacy ? (
                  <>
                    <option value="Retail Pharmacy">Retail Pharmacy</option>
                    <option value="Hospital">Hospital</option>
                    <option value="Clinic">Clinic</option>
                    <option value="Wholesale">Wholesale</option>
                  </>
                ) : (
                  <>
                    <option value="Wholesale">Wholesale</option>
                    <option value="Retail">Retail</option>
                    <option value="Workshop">Workshop / Garage</option>
                    <option value="Distributor">Distributor</option>
                  </>
                )}
              </select>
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
                placeholder="party@example.com"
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
                placeholder="27AADCL8821N1Z9"
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
            {isPharmacy && (
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Drug Licence No</span>
                <input
                  type="text"
                  value={form.drugLicence}
                  onChange={(e) => setForm((f) => ({ ...f, drugLicence: e.target.value }))}
                  placeholder="MH-MZ2-21-9041"
                  className={`${INPUT_CLS} font-mono uppercase`}
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Special Disc % (Ref)</span>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={form.specialDisc}
                onChange={(e) => setForm((f) => ({ ...f, specialDisc: e.target.value }))}
                className={`${INPUT_CLS} tabular-nums`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Opening Dr (₹)</span>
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
            <span className={LABEL_CLS}>Credit Limit (₹)</span>
            <input
              type="number"
              min={0}
              value={form.creditLimit}
              onChange={(e) => setForm((f) => ({ ...f, creditLimit: e.target.value }))}
              className={`${INPUT_CLS} tabular-nums`}
            />
          </label>
        </form>
      </Modal>

      {/* Delete Customer Confirmation Modal */}
      <Modal
        open={Boolean(deletingCustomer)}
        title="Delete Customer?"
        subtitle={deletingCustomer?.name}
        onClose={() => setDeletingCustomer(null)}
        stickyFooter={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setDeletingCustomer(null)}
              className="flex-1 min-h-[48px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-title-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="flex-1 min-h-[48px] rounded-xl bg-light-error text-light-on-error text-title-sm font-bold"
            >
              Delete Customer
            </button>
          </div>
        }
      >
        {deletingCustomer && (
          <div className="flex flex-col gap-3">
            <p className="text-body-md text-light-on-surface dark:text-dark-on-surface">
              Are you sure you want to permanently remove <strong>{deletingCustomer.name}</strong> from
              Customer Master?
            </p>
            <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 text-body-sm text-light-on-surface-variant flex flex-col gap-1">
              <span>Area: {deletingCustomer.area}</span>
              <span className="font-mono">GSTIN: {deletingCustomer.gstin}</span>
              <span>Current Balance: {formatINR(deletingCustomer.currentBalance)} Dr</span>
            </div>
            <p className="text-[12px] text-light-on-surface-variant">
              Previously saved sales invoices and GST reports will not be deleted.
            </p>
          </div>
        )}
      </Modal>

      {/* Voice Command Customer Creation Modal */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title="Voice Add Customer / Party"
        subtitle={
          isPharmacy
            ? 'Speak Name, Mobile Number, Address, GSTIN, and Drug License.'
            : 'Speak Customer Name, Mobile Number, Address, and GSTIN.'
        }
        placeholder={
          isPharmacy
            ? 'e.g. "Wellness Pharmacy mobile 9820112233 address Dadar West Mumbai GSTIN 27AADCL8821N1Z9 DL MH-MZ2-21-9041"'
            : 'e.g. "Metro Hardware Traders mobile 9820112233 address Pune GSTIN 27AADCM8821N1Z9"'
        }
        submitLabel="Auto-Fill Customer Form"
        defaultLang={language === 'hi' ? 'hi-IN' : 'en-IN'}
        examplePhrases={
          isPharmacy
            ? [
                'Wellness Pharmacy mobile 9820112233 address Dadar West Mumbai GSTIN 27AADCL8821N1Z9 DL MH-MZ2-21-9041',
                'City Care Hospital mobile 9876543210 address Andheri East',
              ]
            : [
                'Metro Hardware Traders mobile 9820112233 address Pimpri Pune GSTIN 27AADCM8821N1Z9',
                'Apex Auto Garage mobile 9823456789 address Kurla West Mumbai',
              ]
        }
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceFillCustomer}
      />
    </LayoutShell>
  );
};
