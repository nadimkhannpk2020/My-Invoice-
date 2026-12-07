import React, { useMemo, useState } from 'react';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { useApp } from '../context/AppContext';
import { Customer } from '../types';
import { formatINR, formatLakhs } from '../utils/formatters';
import { parseCustomerVoiceCommand } from '../utils/voiceCommandUtils';

type CustomerFilter = 'all' | 'Retail Pharmacy' | 'Hospital' | 'Wholesale' | 'Overdue';

export const CustomerMasterView: React.FC = () => {
  const { workspace, isPharmacy, navigate, addCustomer, language, showToast, t } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CustomerFilter>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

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
  }>({
    name: '',
    area: '',
    category: isPharmacy ? 'Retail Pharmacy' : 'Wholesale',
    gstin: '',
    drugLicence: '',
    phone: '',
    email: '',
    specialDisc: '0',
    creditLimit: '100000',
    openingBalance: '0',
  });

  const totalReceivable = useMemo(
    () => workspace.customers.reduce((sum, c) => sum + c.currentBalance, 0),
    [workspace.customers]
  );

  const overdueCount = useMemo(
    () => workspace.customers.filter((c) => c.status === 'Overdue' || c.currentBalance > c.creditLimit).length,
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
        c.drugLicence.toLowerCase().includes(q)
      );
    });
  }, [workspace.customers, filter, search]);

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const opening = Math.max(0, parseFloat(form.openingBalance) || 0);
    const limit = Math.max(0, parseFloat(form.creditLimit) || 0);
    const created = addCustomer({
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
      status: opening > limit && limit > 0 ? 'Overdue' : 'Active',
    });
    setForm({
      name: '',
      area: '',
      category: isPharmacy ? 'Retail Pharmacy' : 'Wholesale',
      gstin: '',
      drugLicence: '',
      phone: '',
      email: '',
      specialDisc: '0',
      creditLimit: '100000',
      openingBalance: '0',
    });
    setShowAddModal(false);
    navigate('customer-ledger', { customerId: created.id });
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
    setShowAddModal(true);
    showToast(`Voice filled ${parsed.name || 'customer'} details — review & save`);
  };

  return (
    <LayoutShell
      title={t('Customer Master', 'ग्राहक मास्टर')}
      subtitle={`${workspace.customers.length} ${t('Buyers', 'खरीदार')} · ${formatLakhs(totalReceivable)} ${t('Receivable', 'प्राप्य')}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              mic
            </span>
            <span className="hidden sm:inline">Voice Add</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              person_add
            </span>
            <span>{t('Add', 'जोड़ें')}</span>
          </button>
        </div>
      }
    >
      {/* Search Bar */}
      <div className="relative">
        <span
          className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant dark:text-dark-on-surface-variant text-title-md"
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
          className="w-full pl-9 pr-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-body-md focus:outline-none focus:ring-2 focus:ring-light-primary/30"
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
            'px-3 py-1 rounded-full text-label-sm whitespace-nowrap transition-colors border ';
          if (active && tab.tone === 'error') {
            classes += 'bg-light-error text-light-on-error border-light-error';
          } else if (active) {
            classes += 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary';
          } else if (tab.tone === 'error') {
            classes += 'bg-light-error-container text-light-on-error-container dark:bg-dark-error-container dark:text-dark-on-error-container border-transparent';
          } else {
            classes += 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border-transparent';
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

      {/* Customer Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredCustomers.length === 0 ? (
          <div className="col-span-full p-6 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            No matching customers found. Click <strong>Add</strong> to create a new buyer party.
          </div>
        ) : (
          filteredCustomers.map((cust) => {
            const isOverdue = cust.status === 'Overdue' || (cust.creditLimit > 0 && cust.currentBalance > cust.creditLimit);
            return (
              <button
                key={cust.id}
                type="button"
                onClick={() => navigate('customer-ledger', { customerId: cust.id })}
                className="text-left p-3.5 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary transition-colors flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="min-w-0">
                    <h2 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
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

                <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant tabular-nums w-full">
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
              </button>
            );
          })
        )}
      </section>

      {/* Add Customer Modal */}
      <Modal
        open={showAddModal}
        title={t('Add Customer Party', 'नया ग्राहक जोड़ें')}
        onClose={() => setShowAddModal(false)}
      >
        <form onSubmit={handleCreateCustomer} className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 p-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70">
            <span className="text-[11px] text-light-on-surface-variant">
              Dictate Name, Mobile, Address &amp; GSTIN{isPharmacy ? ' / DL' : ''}
            </span>
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary text-label-sm font-semibold shrink-0"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                mic
              </span>
              <span>Voice Fill</span>
            </button>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {isPharmacy ? 'Pharmacy / Hospital Name *' : 'Customer / Party Name *'}
            </span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder={isPharmacy ? 'e.g. Wellness Forever Chemist' : 'e.g. Metro Hardware Traders'}
              className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Area / City
              </span>
              <input
                type="text"
                value={form.area}
                onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
                placeholder="Dadar West, Mumbai"
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Category
              </span>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as Customer['category'] }))}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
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

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Phone Number (Optional)
              </span>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98XXXXXXXX"
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Email (Optional)
              </span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="party@example.com"
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
          </div>

          <div className={`grid gap-2.5 ${isPharmacy ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                GSTIN
              </span>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
                placeholder="27AADCL8821N1Z9"
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-body-sm uppercase"
              />
            </label>
            {isPharmacy && (
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Drug Licence No
                </span>
                <input
                  type="text"
                  value={form.drugLicence}
                  onChange={(e) => setForm((f) => ({ ...f, drugLicence: e.target.value }))}
                  placeholder="MH-MZ2-21-9041"
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-body-sm uppercase"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Spl Disc %
              </span>
              <input
                type="number"
                min={0}
                max={50}
                step="0.5"
                value={form.specialDisc}
                onChange={(e) => setForm((f) => ({ ...f, specialDisc: e.target.value }))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Credit Limit ₹
              </span>
              <input
                type="number"
                min={0}
                value={form.creditLimit}
                onChange={(e) => setForm((f) => ({ ...f, creditLimit: e.target.value }))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Opening Dr ₹
              </span>
              <input
                type="number"
                min={0}
                value={form.openingBalance}
                onChange={(e) => setForm((f) => ({ ...f, openingBalance: e.target.value }))}
                className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md tabular-nums"
              />
            </label>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="flex-1 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-lg"
            >
              Save Customer
            </button>
          </div>
        </form>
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
