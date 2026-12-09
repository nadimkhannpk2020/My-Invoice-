import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { BatchStockItem } from '../types';
import { formatLakhs, isExpired, isNearExpiry } from '../utils/formatters';

const ADD_REASON_PRESETS = [
  'Purchase Extra',
  'Customer Return',
  'Physical Audit Surplus',
  'Opening Stock',
];
const REDUCE_REASON_PRESETS = ['Damage', 'Expired', 'Leakage', 'Manual Correction'];

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

export const BatchStockView: React.FC = () => {
  const { workspace, isPharmacy, stockFilter, setStockFilter, adjustBatchStock, updateBatchRack } =
    useApp();
  const [search, setSearch] = useState('');

  // Separate Add vs Reduce Stock modal state
  const [adjustingBatch, setAdjustingBatch] = useState<BatchStockItem | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'reduce'>('add');
  const [adjQty, setAdjQty] = useState<number>(1);
  const [adjReason, setAdjReason] = useState<string>('Purchase Extra');

  // Quick Rack / Shelf assignment modal state
  const [rackBatch, setRackBatch] = useState<BatchStockItem | null>(null);
  const [rackInput, setRackInput] = useState<string>('');

  const stockCols = workspace.columnProfiles.stock || [];
  const showBatchExpiry =
    isPharmacy || Boolean(stockCols.find((c) => c.id === 'batchExpiry')?.visible);

  const existingRacks = useMemo(() => {
    const set = new Set<string>();
    workspace.medicines.forEach((m) => {
      if (m.rackLocation?.trim()) set.add(m.rackLocation.trim());
    });
    workspace.batches.forEach((b) => {
      if (b.rackLocation?.trim()) set.add(b.rackLocation.trim());
    });
    return Array.from(set).sort();
  }, [workspace.medicines, workspace.batches]);

  const totalValuePtr = useMemo(
    () => workspace.batches.reduce((acc, b) => acc + b.avail * b.ptr, 0),
    [workspace.batches]
  );

  const counts = useMemo(() => {
    const nearExpiry = workspace.batches.filter((b) => isNearExpiry(b.expiry)).length;
    const expired = workspace.batches.filter((b) => isExpired(b.expiry)).length;
    const lowStock = workspace.batches.filter((b) => {
      const med = workspace.medicines.find((m) => m.id === b.medicineId);
      return b.avail < (med?.reorderLevel ?? 60);
    }).length;
    return {
      all: workspace.batches.length,
      nearExpiry,
      lowStock,
      expired,
    };
  }, [workspace.batches, workspace.medicines]);

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.batches.filter((b) => {
      if (showBatchExpiry && stockFilter === 'near-expiry' && !isNearExpiry(b.expiry)) return false;
      if (showBatchExpiry && stockFilter === 'expired' && !isExpired(b.expiry)) return false;
      if (stockFilter === 'low-stock') {
        const med = workspace.medicines.find((m) => m.id === b.medicineId);
        if (b.avail >= (med?.reorderLevel ?? 60)) return false;
      }
      if (!q) return true;
      const med = workspace.medicines.find((m) => m.id === b.medicineId);
      const rack = (b.rackLocation || med?.rackLocation || '').toLowerCase();
      return (
        b.medicineName.toLowerCase().includes(q) ||
        b.batchNo.toLowerCase().includes(q) ||
        b.manufacturer.toLowerCase().includes(q) ||
        rack.includes(q)
      );
    });
  }, [workspace.batches, workspace.medicines, stockFilter, search, showBatchExpiry]);

  const openStockModal = (batch: BatchStockItem, mode: 'add' | 'reduce') => {
    setAdjustingBatch(batch);
    setAdjustMode(mode);
    setAdjQty(1);
    setAdjReason(mode === 'add' ? ADD_REASON_PRESETS[0] : REDUCE_REASON_PRESETS[0]);
  };

  const openRackModal = (batch: BatchStockItem, currentRack: string) => {
    setRackBatch(batch);
    setRackInput(currentRack);
  };

  const computedNewAvail = adjustingBatch
    ? adjustMode === 'add'
      ? adjustingBatch.avail + Math.max(0, Math.round(adjQty))
      : Math.max(0, adjustingBatch.avail - Math.max(0, Math.round(adjQty)))
    : 0;

  return (
    <LayoutShell
      title={isPharmacy ? 'Batch-Wise Stock' : 'Product Stock / Inventory'}
      subtitle={
        isPharmacy
          ? `FEFO Active · ${workspace.batches.length} Batches`
          : `${workspace.batches.length} Active Stock SKUs`
      }
      backTo="dashboard"
      showBottomNav
      headerRight={
        <span className="px-2.5 py-1 rounded-full bg-light-secondary text-light-on-secondary text-label-sm tabular-nums">
          {formatLakhs(totalValuePtr)} Value
        </span>
      }
    >
      {/* Search */}
      <div className="relative">
        <span
          className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-title-md"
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
              ? 'Search medicine, batch, rack/shelf, manufacturer...'
              : 'Search product name, brand, rack/shelf...'
          }
          className="w-full min-h-[48px] pl-11 pr-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-[15px]"
        />
      </div>

      {/* Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(showBatchExpiry
          ? [
              {
                id: 'all' as const,
                label: `All (${counts.all})`,
                activeCls: 'bg-light-primary text-light-on-primary',
                idleCls: 'bg-light-surface-container text-light-on-surface-variant',
              },
              {
                id: 'near-expiry' as const,
                label: `Near Expiry (${counts.nearExpiry})`,
                activeCls: 'bg-warning text-on-warning',
                idleCls: 'bg-warning-container text-on-warning-container',
              },
              {
                id: 'low-stock' as const,
                label: `Low Stock (${counts.lowStock})`,
                activeCls: 'bg-light-error text-light-on-error',
                idleCls: 'bg-light-error-container text-light-on-error-container',
              },
              {
                id: 'expired' as const,
                label: `Expired (${counts.expired})`,
                activeCls: 'bg-light-inverse-surface text-light-inverse-on-surface',
                idleCls: 'bg-light-surface-container text-light-on-surface-variant',
              },
            ]
          : [
              {
                id: 'all' as const,
                label: `All Products (${counts.all})`,
                activeCls: 'bg-light-primary text-light-on-primary',
                idleCls: 'bg-light-surface-container text-light-on-surface-variant',
              },
              {
                id: 'low-stock' as const,
                label: `Low Stock (${counts.lowStock})`,
                activeCls: 'bg-light-error text-light-on-error',
                idleCls: 'bg-light-error-container text-light-on-error-container',
              },
            ]
        ).map((f) => {
          const active = stockFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setStockFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors ${
                active ? f.activeCls : f.idleCls
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Batch Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredBatches.map((b) => {
          const expired = isExpired(b.expiry);
          const nearExp = isNearExpiry(b.expiry);
          const med = workspace.medicines.find((m) => m.id === b.medicineId);
          const isLow = b.avail < (med?.reorderLevel ?? 60);
          const effectiveRack = b.rackLocation || med?.rackLocation || '';

          return (
            <article
              key={b.id}
              className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                    {b.medicineName}
                  </h2>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {b.manufacturer}
                    {showBatchExpiry && b.batchNo && (
                      <>
                        {' · Batch '}
                        <span className="font-mono text-light-primary dark:text-dark-primary">
                          {b.batchNo}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {showBatchExpiry && b.expiry ? (
                    <span
                      className={`px-2 py-0.5 rounded text-label-sm ${
                        expired
                          ? 'bg-light-error-container text-light-on-error-container animate-alert-pulse'
                          : nearExp
                            ? 'bg-warning-container text-on-warning-container animate-alert-amber-pulse'
                            : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      Exp {b.expiry}
                    </span>
                  ) : (
                    <span
                      className={`px-2 py-0.5 rounded text-label-sm ${
                        isLow
                          ? 'bg-warning-container text-on-warning-container animate-alert-amber-pulse'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {isLow ? 'Low Stock' : 'In Stock'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => openRackModal(b, effectiveRack)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      effectiveRack
                        ? 'bg-light-secondary-container/60 text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
                        : 'border-dashed border-light-outline-variant text-light-on-surface-variant hover:border-light-primary hover:text-light-primary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                      shelves
                    </span>
                    <span>{effectiveRack ? `Rack: ${effectiveRack}` : '+ Rack'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1 p-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container text-center tabular-nums">
                <div>
                  <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Open+Pur
                  </span>
                  <span className="font-semibold text-body-sm">{b.openPur}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Sold+Free
                  </span>
                  <span className="font-semibold text-body-sm">{b.soldFree}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {b.returnsAdj >= 0 ? 'Return/Add' : 'Reduced'}
                  </span>
                  <span className="font-semibold text-body-sm">
                    {b.returnsAdj > 0 ? `+${b.returnsAdj}` : b.returnsAdj}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-light-secondary dark:text-dark-secondary">
                    Avail
                  </span>
                  <span className="font-bold text-body-md text-light-primary dark:text-dark-primary">
                    {b.avail}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    MRP ₹{b.mrp.toFixed(2)} · PTR ₹{b.ptr.toFixed(2)}
                  </span>
                  <span
                    className={`font-medium ${
                      expired
                        ? 'text-light-error'
                        : nearExp
                          ? 'text-light-secondary dark:text-dark-secondary'
                          : isLow
                            ? 'text-warning'
                            : 'text-success dark:text-dark-secondary'
                    }`}
                  >
                    ·{' '}
                    {expired
                      ? 'Expired'
                      : nearExp
                        ? `FEFO #${b.fefoRank ?? 1}`
                        : isLow
                          ? 'Low Stock'
                          : 'Healthy'}
                  </span>
                </div>
              </div>

              {/* Dedicated Separate + Add Stock & - Reduce Stock Action Buttons */}
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                <button
                  type="button"
                  onClick={() => openStockModal(b, 'add')}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-success-container text-on-success-container border border-success/30 text-label-md font-semibold hover:opacity-90 transition-opacity"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    add_circle
                  </span>
                  <span>+ Add Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => openStockModal(b, 'reduce')}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 text-label-md font-semibold hover:opacity-90 transition-opacity"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    remove_circle
                  </span>
                  <span>− Reduce Stock</span>
                </button>
              </div>
            </article>
          );
        })}
        {filteredBatches.length === 0 && (
          <div className="col-span-full p-6 rounded-xl border border-dashed border-light-outline-variant text-center text-body-md text-light-on-surface-variant">
            No batches match this filter.
          </div>
        )}
      </section>

      {/* Stock Movement Timeline */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <h3 className="font-body text-title-md text-light-primary dark:text-dark-primary">
          Recent Stock Movement
        </h3>
        <div className="flex flex-col gap-2.5 divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
          {workspace.stockMovements.slice(0, 8).map((mov) => (
            <div key={mov.id} className="pt-2 first:pt-0">
              <p className="text-body-sm font-medium">
                {mov.title} ·{' '}
                <span
                  className={
                    mov.isPositive
                      ? 'text-success dark:text-dark-secondary'
                      : 'text-light-error dark:text-dark-error'
                  }
                >
                  {mov.deltaText}
                </span>
              </p>
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {mov.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Spacious Full-Screen / Bottom-Sheet Add Stock / Reduce Stock Modal */}
      <Modal
        open={Boolean(adjustingBatch)}
        title={adjustMode === 'add' ? '+ Add Stock' : '− Reduce Stock'}
        subtitle={
          adjustingBatch
            ? `${adjustingBatch.medicineName}${adjustingBatch.batchNo ? ` · Batch ${adjustingBatch.batchNo}` : ''}`
            : undefined
        }
        onClose={() => setAdjustingBatch(null)}
        fullScreenMobile
        maxWidthClass="max-w-lg"
        stickyFooter={
          adjustingBatch && (
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 tabular-nums">
                <span className="block text-[12px] font-medium text-light-on-surface-variant">
                  New Available Stock
                </span>
                <span
                  className={`block font-headline text-headline-sm font-bold ${
                    adjustMode === 'add' ? 'text-success' : 'text-light-error'
                  }`}
                >
                  {computedNewAvail} Units
                </span>
                <span className="block text-[11px] text-light-on-surface-variant">
                  Current: {adjustingBatch.avail} ({adjustMode === 'add' ? '+' : '−'}
                  {Math.max(0, Math.round(adjQty))})
                </span>
              </div>
              <button
                type="submit"
                form="stock-adjust-form"
                className={`min-h-[50px] px-6 rounded-xl text-title-sm font-bold shadow-sm shrink-0 ${
                  adjustMode === 'add'
                    ? 'bg-success text-white'
                    : 'bg-light-error text-light-on-error'
                }`}
              >
                {adjustMode === 'add' ? 'Add Stock' : 'Reduce Stock'}
              </button>
            </div>
          )
        }
      >
        {adjustingBatch && (
          <form
            id="stock-adjust-form"
            onSubmit={(e) => {
              e.preventDefault();
              const qty = Math.max(0, Math.round(adjQty));
              if (qty > 0) {
                const delta = adjustMode === 'add' ? qty : -qty;
                adjustBatchStock(
                  adjustingBatch.id,
                  delta,
                  adjReason.trim() || (adjustMode === 'add' ? 'Stock Added' : 'Stock Reduced')
                );
              }
              setAdjustingBatch(null);
            }}
            className="flex flex-col gap-4 pb-2"
          >
            <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 text-body-sm flex items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {adjustingBatch.medicineName}
                </p>
                <p className="text-[12px] text-light-on-surface-variant mt-0.5 tabular-nums">
                  Current Avail: <strong>{adjustingBatch.avail}</strong> → New Avail:{' '}
                  <strong className={adjustMode === 'add' ? 'text-success' : 'text-light-error'}>
                    {computedNewAvail}
                  </strong>
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-label-sm font-semibold shrink-0 ${
                  adjustMode === 'add'
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {adjustMode === 'add' ? '+ ADD' : '− REDUCE'}
              </span>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                {adjustMode === 'add' ? 'Quantity to Add *' : 'Quantity to Reduce *'}
              </span>
              <input
                type="number"
                min={1}
                max={adjustMode === 'reduce' ? Math.max(1, adjustingBatch.avail) : undefined}
                required
                value={adjQty}
                onChange={(e) => setAdjQty(Math.max(1, Number(e.target.value)))}
                className={`${INPUT_CLS} font-bold tabular-nums`}
              />
            </label>

            <div className="flex flex-col gap-2">
              <span className={LABEL_CLS}>Reason</span>
              <div className="flex flex-wrap gap-2">
                {(adjustMode === 'add' ? ADD_REASON_PRESETS : REDUCE_REASON_PRESETS).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAdjReason(preset)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-full text-[12px] font-medium border transition-colors ${
                        adjReason === preset
                          ? adjustMode === 'add'
                            ? 'bg-success text-white border-success'
                            : 'bg-light-error text-white border-light-error'
                          : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant text-light-on-surface-variant'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Enter custom reason..."
                className={INPUT_CLS}
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Spacious Full-Screen / Bottom-Sheet Quick Rack / Shelf Assignment Modal */}
      <Modal
        open={Boolean(rackBatch)}
        title="Assign Rack / Shelf Location"
        subtitle={
          rackBatch
            ? `${rackBatch.medicineName}${rackBatch.batchNo ? ` · Batch ${rackBatch.batchNo}` : ''}`
            : undefined
        }
        onClose={() => setRackBatch(null)}
        fullScreenMobile
        maxWidthClass="max-w-lg"
        stickyFooter={
          rackBatch && (
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  updateBatchRack(rackBatch.id, '');
                  setRackBatch(null);
                }}
                className="min-h-[50px] px-5 rounded-xl border border-light-outline-variant text-title-sm font-semibold"
              >
                Clear
              </button>
              <button
                type="submit"
                form="rack-assign-form"
                className="flex-1 min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-title-sm font-bold shadow-sm"
              >
                Save Rack Location
              </button>
            </div>
          )
        }
      >
        {rackBatch && (
          <form
            id="rack-assign-form"
            onSubmit={(e) => {
              e.preventDefault();
              updateBatchRack(rackBatch.id, rackInput.trim().toUpperCase());
              setRackBatch(null);
            }}
            className="flex flex-col gap-4 pb-2"
          >
            <p className="text-body-sm text-light-on-surface-variant">
              Assign or update optional rack / shelf location for <strong>{rackBatch.medicineName}</strong>.
              Syncs automatically with Item Master.
            </p>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Rack / Shelf No.</span>
              <input
                type="text"
                value={rackInput}
                onChange={(e) => setRackInput(e.target.value.toUpperCase())}
                placeholder="e.g. R1-A, Shelf 3, Cold-2"
                className={`${INPUT_CLS} font-mono uppercase`}
                autoFocus
              />
            </label>
            {existingRacks.length > 0 && (
              <div className="flex flex-col gap-2">
                <span className={LABEL_CLS}>Existing Racks</span>
                <div className="flex flex-wrap gap-2">
                  {existingRacks.slice(0, 12).map((rack) => (
                    <button
                      key={rack}
                      type="button"
                      onClick={() => setRackInput(rack)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg text-[13px] font-mono border transition-colors ${
                        rackInput === rack
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant hover:border-light-primary'
                      }`}
                    >
                      {rack}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        )}
      </Modal>
    </LayoutShell>
  );
};
