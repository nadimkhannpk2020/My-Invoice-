import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { DrugSchedule } from '../types';
import { downloadCSV } from '../utils/formatters';

export const MedicineMasterView: React.FC = () => {
  const { activeFirm, isPharmacy, itemLabel, workspace, navigate, showToast } = useApp();
  const [search, setSearch] = useState('');
  const [schFilter, setSchFilter] = useState<'ALL' | DrugSchedule>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.medicines.filter((m) => {
      if (isPharmacy && schFilter !== 'ALL' && m.schedule !== schFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.genericSalt.toLowerCase().includes(q) ||
        m.hsn.toLowerCase().includes(q) ||
        m.barcode.includes(q) ||
        m.code.toLowerCase().includes(q)
      );
    });
  }, [workspace.medicines, search, schFilter, isPharmacy]);

  const handleExportCsv = () => {
    if (isPharmacy) {
      downloadCSV(
        `${activeFirm.initials}_Medicine_Master.csv`,
        ['Code', 'Medicine Name', 'Generic Salt', 'Manufacturer', 'Pack', 'HSN', 'GST%', 'MRP', 'Pur Rate', 'Sale Rate', 'Schedule'],
        filtered.map((m) => [
          m.code,
          m.name,
          m.genericSalt,
          m.manufacturer,
          m.pack,
          m.hsn,
          m.gstPercent,
          m.mrp,
          m.purRate,
          m.saleRate,
          m.schedule,
        ])
      );
    } else {
      downloadCSV(
        `${activeFirm.initials}_Product_Master.csv`,
        ['Code', 'Product Name', 'Description', 'Brand / Mfg', 'Pack / Unit', 'HSN', 'GST%', 'MRP', 'Pur Rate', 'Sale Rate'],
        filtered.map((m) => [
          m.code,
          m.name,
          m.genericSalt,
          m.manufacturer,
          m.pack,
          m.hsn,
          m.gstPercent,
          m.mrp,
          m.purRate,
          m.saleRate,
        ])
      );
    }
    showToast(`Exported ${itemLabel} Master CSV`);
  };

  return (
    <LayoutShell
      title={`${itemLabel} Master`}
      subtitle={`${workspace.medicines.length} Active SKUs · ${activeFirm.name}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              upload_file
            </span>
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('add-medicine', { medicineId: undefined })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>Add</span>
          </button>
        </div>
      }
    >
      {/* Search */}
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-title-md" aria-hidden="true">
          search
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isPharmacy
              ? 'Search brand, generic, HSN, barcode...'
              : 'Search product name, SKU code, HSN, barcode...'
          }
          className="w-full pl-9 pr-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-body-md"
        />
      </div>

      {/* Schedule Filter Chips (Pharmacy Only) */}
      {isPharmacy && (
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'ALL' as const, label: `All (${workspace.medicines.length})`, cls: 'bg-light-primary text-light-on-primary' },
            { id: 'H1' as const, label: 'Schedule H1', cls: 'bg-light-secondary-container text-light-on-secondary-container' },
            { id: 'H' as const, label: 'Schedule H', cls: 'bg-warning-container text-on-warning-container' },
            { id: 'X' as const, label: 'Schedule X', cls: 'bg-light-error-container text-light-on-error-container' },
            { id: 'OTC' as const, label: 'OTC', cls: 'bg-light-surface-container text-light-on-surface-variant' },
          ].map((chip) => {
            const active = schFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSchFilter(chip.id)}
                className={`px-3 py-1 rounded-full text-label-sm whitespace-nowrap transition-opacity ${
                  active ? `${chip.cls} ring-2 ring-light-primary/40` : `${chip.cls} opacity-80`
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Catalog List */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filtered.map((m) => (
          <article
            key={m.id}
            onClick={() => navigate('add-medicine', { medicineId: m.id })}
            className="cursor-pointer p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary transition-colors flex flex-col gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                  {m.name}
                </h2>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {m.genericSalt || m.category}
                </p>
              </div>
              {isPharmacy ? (
                <span
                  className={`px-2 py-0.5 rounded text-label-sm shrink-0 ${
                    m.schedule === 'H1'
                      ? 'bg-light-secondary-container text-light-on-secondary-container'
                      : m.schedule === 'H'
                        ? 'bg-warning-container text-on-warning-container'
                        : m.schedule === 'X'
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-light-surface-container text-light-on-surface-variant'
                  }`}
                >
                  {m.schedule === 'OTC' ? 'OTC' : `Sch ${m.schedule}`}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded text-label-sm shrink-0 bg-light-surface-container text-light-on-surface-variant font-mono">
                  {m.code}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>
                {m.manufacturer} · {m.pack}
              </span>
              <span className="font-mono text-mono-sm">
                HSN {m.hsn} · {m.gstPercent}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-center tabular-nums">
              <div>
                <span className="block text-[11px] text-light-on-surface-variant">MRP</span>
                <span className="font-semibold text-body-sm">₹{m.mrp.toFixed(2)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-light-on-surface-variant">Pur Rate</span>
                <span className="font-semibold text-body-sm">₹{m.purRate.toFixed(2)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-light-on-surface-variant">Sale Rate</span>
                <span className="font-semibold text-body-sm text-light-primary dark:text-dark-primary">
                  ₹{m.saleRate.toFixed(2)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] text-light-on-surface-variant">Min/Reord</span>
                <span className="font-semibold text-body-sm">
                  {m.minStock} / {m.reorderLevel}
                </span>
              </div>
            </div>
          </article>
        ))}
      </section>
    </LayoutShell>
  );
};
