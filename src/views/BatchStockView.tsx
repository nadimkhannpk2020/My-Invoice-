import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { BatchStockItem } from '../types';
import { formatLakhs, isExpired, isNearExpiry } from '../utils/formatters';

export const BatchStockView: React.FC = () => {
  const { workspace, isPharmacy, stockFilter, setStockFilter, adjustBatchStock } = useApp();
  const [search, setSearch] = useState('');
  const [adjustingBatch, setAdjustingBatch] = useState<BatchStockItem | null>(null);
  const [adjDelta, setAdjDelta] = useState<number>(0);
  const [adjReason, setAdjReason] = useState<string>('Physical Audit');

  const stockCols = workspace.columnProfiles.stock || [];
  const showBatchExpiry = isPharmacy || Boolean(stockCols.find((c) => c.id === 'batchExpiry')?.visible);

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
      return (
        b.medicineName.toLowerCase().includes(q) ||
        b.batchNo.toLowerCase().includes(q) ||
        b.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [workspace.batches, workspace.medicines, stockFilter, search, showBatchExpiry]);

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
        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-title-md" aria-hidden="true">
          search
        </span>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isPharmacy
              ? 'Search medicine, batch, manufacturer...'
              : 'Search product name, brand, stock...'
          }
          className="w-full pl-9 pr-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-body-md"
        />
      </div>

      {/* Filter Chips */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(showBatchExpiry
          ? [
              { id: 'all' as const, label: `All (${counts.all})`, activeCls: 'bg-light-primary text-light-on-primary', idleCls: 'bg-light-surface-container text-light-on-surface-variant' },
              { id: 'near-expiry' as const, label: `Near Expiry (${counts.nearExpiry})`, activeCls: 'bg-warning text-on-warning', idleCls: 'bg-warning-container text-on-warning-container' },
              { id: 'low-stock' as const, label: `Low Stock (${counts.lowStock})`, activeCls: 'bg-light-error text-light-on-error', idleCls: 'bg-light-error-container text-light-on-error-container' },
              { id: 'expired' as const, label: `Expired (${counts.expired})`, activeCls: 'bg-light-inverse-surface text-light-inverse-on-surface', idleCls: 'bg-light-surface-container text-light-on-surface-variant' },
            ]
          : [
              { id: 'all' as const, label: `All Products (${counts.all})`, activeCls: 'bg-light-primary text-light-on-primary', idleCls: 'bg-light-surface-container text-light-on-surface-variant' },
              { id: 'low-stock' as const, label: `Low Stock (${counts.lowStock})`, activeCls: 'bg-light-error text-light-on-error', idleCls: 'bg-light-error-container text-light-on-error-container' },
            ]
        ).map((f) => {
          const active = stockFilter === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setStockFilter(f.id)}
              className={`px-3 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors ${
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

          return (
            <article
              key={b.id}
              className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
                    {b.medicineName}
                  </h2>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {b.manufacturer}
                    {showBatchExpiry && b.batchNo && (
                      <>
                        {' · Batch '}
                        <span className="font-mono text-light-primary dark:text-dark-primary">{b.batchNo}</span>
                      </>
                    )}
                  </p>
                </div>
                {showBatchExpiry && b.expiry ? (
                  <span
                    className={`px-2 py-0.5 rounded text-label-sm shrink-0 ${
                      expired
                        ? 'bg-light-error-container text-light-on-error-container'
                        : nearExp
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                    }`}
                  >
                    Exp {b.expiry}
                  </span>
                ) : (
                  <span
                    className={`px-2 py-0.5 rounded text-label-sm shrink-0 ${
                      isLow
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-success-container text-on-success-container'
                    }`}
                  >
                    {isLow ? 'Low Stock' : 'In Stock'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1 p-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container text-center tabular-nums">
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
                    {b.returnsAdj >= 0 ? 'Return' : 'Adj'}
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

              <div className="flex items-center justify-between text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                <span>
                  MRP ₹{b.mrp.toFixed(2)} · PTR ₹{b.ptr.toFixed(2)}
                </span>
                <div className="flex items-center gap-2">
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
                    {expired
                      ? 'Expired'
                      : nearExp
                        ? `FEFO #${b.fefoRank ?? 1}`
                        : isLow
                          ? 'Low Stock'
                          : 'Healthy Stock'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustingBatch(b);
                      setAdjDelta(0);
                    }}
                    className="px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-label-sm text-light-primary dark:text-dark-primary hover:bg-light-surface-container"
                  >
                    Adjust
                  </button>
                </div>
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
          {workspace.stockMovements.slice(0, 6).map((mov) => (
            <div key={mov.id} className="pt-2 first:pt-0">
              <p className="text-body-sm font-medium">
                {mov.title} ·{' '}
                <span className={mov.isPositive ? 'text-success dark:text-dark-secondary' : 'text-light-error dark:text-dark-error'}>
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

      <Modal
        open={Boolean(adjustingBatch)}
        title={`Adjust Batch: ${adjustingBatch?.batchNo || ''}`}
        onClose={() => setAdjustingBatch(null)}
      >
        {adjustingBatch && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (adjDelta !== 0) {
                adjustBatchStock(adjustingBatch.id, adjDelta, adjReason);
              }
              setAdjustingBatch(null);
            }}
            className="flex flex-col gap-3"
          >
            <p className="text-body-sm text-light-on-surface-variant">
              {adjustingBatch.medicineName} · Current Avail: <strong>{adjustingBatch.avail}</strong>
            </p>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Quantity Change (+/-)</span>
              <input
                type="number"
                value={adjDelta}
                onChange={(e) => setAdjDelta(Number(e.target.value))}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-white dark:bg-dark-surface text-body-md tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Adjustment Reason</span>
              <input
                type="text"
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-white dark:bg-dark-surface text-body-md"
              />
            </label>
            <button type="submit" className="py-2.5 rounded-md bg-light-primary text-light-on-primary text-label-lg">
              Apply Adjustment
            </button>
          </form>
        )}
      </Modal>
    </LayoutShell>
  );
};
