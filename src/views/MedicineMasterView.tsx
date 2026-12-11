import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { DrugSchedule, MedicineItem } from '../types';
import { downloadCSV } from '../utils/formatters';
import { parseItemMasterVoiceCommand } from '../utils/voiceCommandUtils';
import { normText } from '../utils/stockSyncUtils';

export const MedicineMasterView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    workspace,
    navigate,
    saveMedicine,
    canCreateOrEdit,
    language,
    showToast,
  } = useApp();
  const [search, setSearch] = useState('');
  const [schFilter, setSchFilter] = useState<'ALL' | DrugSchedule>('ALL');
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  // Quick Rack assignment state
  const [rackItem, setRackItem] = useState<MedicineItem | null>(null);
  const [rackInput, setRackInput] = useState('');

  const existingRacks = useMemo(() => {
    const set = new Set<string>();
    workspace.medicines.forEach((m) => {
      if (m.rackLocation?.trim()) set.add(m.rackLocation.trim());
    });
    return Array.from(set).sort();
  }, [workspace.medicines]);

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
        m.code.toLowerCase().includes(q) ||
        (m.rackLocation || '').toLowerCase().includes(q)
      );
    });
  }, [workspace.medicines, search, schFilter, isPharmacy]);

  const getLiveStockMeta = (m: MedicineItem) => {
    const matched = workspace.batches.filter(
      (b) => b.medicineId === m.id || normText(b.medicineName) === normText(m.name)
    );
    const totalStock =
      matched.length > 0
        ? matched.reduce((sum, b) => sum + Math.max(0, b.avail), 0)
        : m.totalStock ?? 0;
    const latest = matched[0];
    return {
      totalStock,
      batchCount: matched.length,
      latestBatch: latest?.batchNo || m.latestBatch || '',
      latestExpiry: latest?.expiry || m.latestExpiry || '',
    };
  };

  const handleExportCsv = () => {
    if (isPharmacy) {
      downloadCSV(
        `${activeFirm.initials}_Medicine_Master.csv`,
        ['Code', 'Medicine Name', 'Generic Salt', 'Manufacturer', 'Pack', 'Rack/Shelf', 'HSN', 'GST%', 'MRP', 'Pur Rate', 'Sale Rate', 'Total Stock', 'Schedule'],
        filtered.map((m) => [
          m.code,
          m.name,
          m.genericSalt,
          m.manufacturer,
          m.pack,
          m.rackLocation || '',
          m.hsn,
          m.gstPercent,
          m.mrp,
          m.purRate,
          m.saleRate,
          getLiveStockMeta(m).totalStock,
          m.schedule,
        ])
      );
    } else {
      downloadCSV(
        `${activeFirm.initials}_Product_Master.csv`,
        ['Code', 'Product Name', 'Description', 'Brand / Mfg', 'Pack / Unit', 'Rack/Shelf', 'HSN', 'GST%', 'MRP', 'Pur Rate', 'Sale Rate', 'Total Stock'],
        filtered.map((m) => [
          m.code,
          m.name,
          m.genericSalt,
          m.manufacturer,
          m.pack,
          m.rackLocation || '',
          m.hsn,
          m.gstPercent,
          m.mrp,
          m.purRate,
          m.saleRate,
          getLiveStockMeta(m).totalStock,
        ])
      );
    }
    showToast(`Exported ${itemLabel} Master CSV`);
  };

  const handleVoiceCreateItem = (transcript: string) => {
    const parsed = parseItemMasterVoiceCommand(transcript);
    if (!parsed.name) {
      showToast(`Could not detect ${itemLabel.toLowerCase()} name — try again`);
      return;
    }
    const mrp = parsed.mrp ?? 0;
    const purRate = parsed.purRate ?? (mrp > 0 ? Math.round(mrp * 0.72 * 100) / 100 : 0);
    const saleRate = parsed.saleRate ?? (mrp > 0 ? Math.round(mrp * 0.85 * 100) / 100 : 0);
    const saved = saveMedicine({
      name: parsed.name,
      genericSalt: '',
      code: `${isPharmacy ? 'MED' : 'PRD'}${149 + workspace.medicines.length}`,
      pack: parsed.pack || (isPharmacy ? '1x10 Tab' : '1 Pc'),
      manufacturer: parsed.manufacturer || '',
      category: isPharmacy ? 'Tablet / Cardiac' : 'General Supply',
      hsn: parsed.hsn || (isPharmacy ? '30049099' : ''),
      gstPercent: parsed.gstPercent ?? (isPharmacy ? 12 : 18),
      oldMrp: mrp,
      mrp,
      purRate,
      saleRate,
      schedule: 'None',
      barcode: '',
      rackLocation: parsed.rackLocation || '',
      minStock: 20,
      reorderLevel: 50,
      rxRequired: false,
      active: true,
      formType: isPharmacy ? 'pharma' : 'general',
    });
    setVoiceModalOpen(false);
    showToast(`Voice added ${saved.name}${saved.rackLocation ? ` (Rack ${saved.rackLocation})` : ''}`);
  };

  return (
    <LayoutShell
      title={`${itemLabel} Master`}
      subtitle={`${workspace.medicines.length} Active SKUs · ${activeFirm.name}`}
      backTo="dashboard"
      showBottomNav
      headerRight={
        <div className="flex items-center gap-1.5">
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-semibold"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                mic
              </span>
              <span className="hidden sm:inline">Voice</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              upload_file
            </span>
            <span className="hidden sm:inline">Excel</span>
          </button>
          {canCreateOrEdit && (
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
          )}
        </div>
      }
    >
      {/* Search */}
      <div className="relative">
        <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-[20px]" aria-hidden="true">
          search
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isPharmacy
              ? 'Search brand, generic, rack/shelf, HSN, barcode...'
              : 'Search product name, SKU code, rack/shelf, HSN...'
          }
          className="w-full min-h-[48px] pl-10 pr-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-[15px]"
        />
      </div>

      {/* Schedule Filter Chips (Pharmacy Only) */}
      {isPharmacy && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[
            { id: 'ALL' as const, label: `All (${workspace.medicines.length})`, cls: 'bg-light-primary text-light-on-primary' },
            { id: 'None' as const, label: 'None', cls: 'bg-light-surface-container text-light-on-surface-variant' },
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
        {filtered.map((m) => {
          const stockMeta = getLiveStockMeta(m);
          const isZero = stockMeta.totalStock <= 0;
          const isLow = stockMeta.totalStock > 0 && stockMeta.totalStock < (m.reorderLevel || 50);
          return (
          <article
            key={m.id}
            onClick={() => {
              if (canCreateOrEdit) {
                navigate('add-medicine', { medicineId: m.id });
              }
            }}
            className={`${canCreateOrEdit ? 'cursor-pointer hover:border-light-primary' : ''} p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant transition-colors flex flex-col gap-2`}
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
              <div className="flex flex-col items-end gap-1 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                    isZero
                      ? 'bg-light-error-container text-light-on-error-container'
                      : isLow
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-success-container text-on-success-container'
                  }`}
                >
                  Stock: {stockMeta.totalStock}
                </span>
                {isPharmacy ? (
                  m.schedule && m.schedule !== 'None' ? (
                    <span
                      className={`px-2 py-0.5 rounded text-label-sm ${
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
                  ) : null
                ) : (
                  <span className="px-2 py-0.5 rounded text-label-sm bg-light-surface-container text-light-on-surface-variant font-mono">
                    {m.code}
                  </span>
                )}
                {canCreateOrEdit ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRackItem(m);
                      setRackInput(m.rackLocation || '');
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      m.rackLocation
                        ? 'bg-light-secondary-container/60 text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
                        : 'border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                      shelves
                    </span>
                    <span>{m.rackLocation ? `Rack: ${m.rackLocation}` : '+ Rack'}</span>
                  </button>
                ) : m.rackLocation ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border bg-light-secondary-container/60 text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                      shelves
                    </span>
                    <span>Rack: {m.rackLocation}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span>
                {m.manufacturer} · {m.pack}
              </span>
              <span className="font-mono text-mono-sm">
                HSN {m.hsn} · {m.gstPercent}%
              </span>
              {stockMeta.latestBatch && (
                <span className="font-mono text-[11px] text-light-primary dark:text-dark-primary">
                  Batch {stockMeta.latestBatch}
                  {stockMeta.latestExpiry ? ` · Exp ${stockMeta.latestExpiry}` : ''}
                </span>
              )}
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
                <span className="block text-[11px] text-light-on-surface-variant">Live Stock</span>
                <span className="font-bold text-body-sm text-light-secondary dark:text-dark-secondary">
                  {stockMeta.totalStock}
                </span>
              </div>
            </div>
          </article>
          );
        })}
      </section>

      {/* Quick Rack / Shelf Assignment Modal */}
      <Modal
        open={Boolean(rackItem)}
        title="Assign Rack / Shelf Location"
        subtitle={rackItem?.name}
        onClose={() => setRackItem(null)}
      >
        {rackItem && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const { id, ...rest } = rackItem;
              saveMedicine({ ...rest, rackLocation: rackInput.trim().toUpperCase() }, id);
              setRackItem(null);
            }}
            className="flex flex-col gap-4"
          >
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Set optional rack/shelf location for <strong>{rackItem.name}</strong>. Syncs with {itemLabel} Master, Stock &amp; Sales screen lookup (never printed on invoice).
            </p>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Rack / Shelf Code
              </span>
              <input
                type="text"
                value={rackInput}
                onChange={(e) => setRackInput(e.target.value.toUpperCase())}
                placeholder="e.g. R1-A, Shelf 2"
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px] uppercase"
              />
            </label>
            {existingRacks.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {existingRacks.slice(0, 12).map((rack) => (
                  <button
                    key={rack}
                    type="button"
                    onClick={() => setRackInput(rack)}
                    className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[12px] font-mono font-semibold border border-light-outline-variant dark:border-dark-outline-variant"
                  >
                    {rack}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const { id, ...rest } = rackItem;
                  saveMedicine({ ...rest, rackLocation: '' }, id);
                  setRackItem(null);
                }}
                className="min-h-[48px] px-4 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
              >
                Clear
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[48px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
              >
                Save Rack Location
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Voice Quick-Create Item Modal */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title={`Voice Add ${itemLabel}`}
        subtitle="Speak item name, pack, HSN, GST %, MRP, and rack location."
        placeholder={
          isPharmacy
            ? 'e.g. "Dolo 650 pack 1x15 HSN 30049099 GST 12 MRP 34 rack R1-A"'
            : 'e.g. "Bosch Brake Pad pack 1 Set HSN 87083000 GST 28 MRP 1790 rack B1"'
        }
        submitLabel={`Create ${itemLabel}`}
        defaultLang={language === 'hi' ? 'hi-IN' : 'en-IN'}
        examplePhrases={
          isPharmacy
            ? [
                'Dolo 650 pack 1x15 HSN 30049099 GST 12 MRP 34 rack R1-A',
                'Augmentin 625 company GSK pack 1x10 GST 12 MRP 223 rack A2',
              ]
            : [
                'Bosch Brake Pad pack 1 Set HSN 87083000 GST 28 MRP 1790 rack B1',
                'Castrol 5W30 Oil pack 4L HSN 27101980 GST 18 MRP 3320 rack B2',
              ]
        }
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceCreateItem}
      />
    </LayoutShell>
  );
};
