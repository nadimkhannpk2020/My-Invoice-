import React, { useMemo } from 'react';
import { BatchStockItem } from '../types';
import { normText, parseExpirySortKey } from '../utils/stockSyncUtils';
import { isExpired, isNearExpiry } from '../utils/formatters';

interface ItemStockLiveStripProps {
  itemName: string;
  medicineId?: string;
  selectedBatchNo?: string;
  rackNumber?: string;
  batches: BatchStockItem[];
  isPharmacy: boolean;
  onSelectBatch: (batch: BatchStockItem) => void;
}

export const ItemStockLiveStrip: React.FC<ItemStockLiveStripProps> = ({
  itemName,
  medicineId,
  selectedBatchNo,
  rackNumber,
  batches,
  isPharmacy,
  onSelectBatch,
}) => {
  const { matchingBatches, totalAvailable } = useMemo(() => {
    const query = normText(itemName);
    if (!query && !medicineId) {
      return { matchingBatches: [] as BatchStockItem[], totalAvailable: 0 };
    }

    // First look for exact medicineId or exact itemName match
    let matched = batches.filter(
      (b) =>
        (medicineId && b.medicineId === medicineId) ||
        (query.length > 0 && normText(b.medicineName) === query)
    );

    // If no exact match yet and user typed >= 3 characters, look for prefix/contains match
    if (matched.length === 0 && query.length >= 3) {
      matched = batches.filter((b) => normText(b.medicineName).includes(query));
    }

    // Sort earliest expiry first (FEFO)
    const sorted = [...matched].sort((a, b) => {
      const aAvail = a.avail > 0 ? 0 : 1;
      const bAvail = b.avail > 0 ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return parseExpirySortKey(a.expiry) - parseExpirySortKey(b.expiry);
    });

    const total = sorted.reduce((sum, b) => sum + Math.max(0, Number(b.avail) || 0), 0);
    return { matchingBatches: sorted, totalAvailable: total };
  }, [itemName, medicineId, batches]);

  if (!itemName.trim() && !medicineId) return null;

  const unitLabel = isPharmacy ? 'pcs' : 'units';
  const availableBatches = matchingBatches.filter((b) => (Number(b.avail) || 0) > 0);
  const firstExpiringId = availableBatches[0]?.id;

  // Resolve active Rack Number (selected batch rack -> passed item/purchase rack -> first matching batch rack)
  const selectedBatchMatch = selectedBatchNo?.trim()
    ? matchingBatches.find((b) => normText(b.batchNo) === normText(selectedBatchNo))
    : undefined;
  const resolvedRack =
    selectedBatchMatch?.rackLocation?.trim() ||
    rackNumber?.trim() ||
    matchingBatches.find((b) => Boolean(b.rackLocation?.trim()))?.rackLocation?.trim() ||
    '';

  return (
    <div
      className={`p-3 rounded-xl border text-[12px] flex flex-col gap-2 ${
        totalAvailable > 0
          ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60'
          : 'bg-red-50/80 dark:bg-red-950/25 border-red-200 dark:border-red-800/60'
      }`}
    >
      {/* Row 1: Total Available Stock + Live Rack Badge (only when a Rack Number is saved) */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5 font-bold">
            <span
              className={`material-symbols-outlined text-[17px] ${
                totalAvailable > 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-600 dark:text-red-400'
              }`}
              aria-hidden="true"
            >
              {totalAvailable > 0 ? 'inventory_2' : 'warning'}
            </span>
            <span
              className={
                totalAvailable > 0
                  ? 'text-emerald-800 dark:text-emerald-200'
                  : 'text-red-700 dark:text-red-300'
              }
            >
              Total Available Stock: {totalAvailable}
              {totalAvailable === 0 ? ' (Out of Stock)' : ` ${unitLabel}`}
            </span>
          </div>

          {resolvedRack && (
            <span
              title="Saved Rack / Shelf Location (Screen only · Not printed)"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[11.5px] font-bold shadow-xs"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                shelves
              </span>
              <span className="font-mono">Rack: {resolvedRack}</span>
            </span>
          )}
        </div>
        {availableBatches.length > 0 && (
          <span className="text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tap a batch to auto-fill (FEFO)
          </span>
        )}
      </div>

      {/* Row 2: Batch-Wise Breakdown (Expiring-First FEFO Order + Batch Rack + One-Tap Select) */}
      {matchingBatches.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {matchingBatches.map((b) => {
            const isSelected =
              Boolean(selectedBatchNo?.trim()) &&
              normText(selectedBatchNo || '') === normText(b.batchNo);
            const isExpiringFirst = b.id === firstExpiringId && b.avail > 0;
            const expired = isExpired(b.expiry);
            const nearExp = isNearExpiry(b.expiry);
            const isZero = (Number(b.avail) || 0) <= 0;
            const batchRack = b.rackLocation?.trim() || '';

            const metaParts: string[] = [];
            if (b.expiry) metaParts.push(`Exp: ${b.expiry}`);
            if (batchRack) metaParts.push(`Rack: ${batchRack}`);
            const statusSuffix = expired
              ? ' - Expired'
              : isExpiringFirst
                ? ' - Expiring First'
                : '';

            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBatch(b)}
                className={`text-left px-2.5 py-1.5 rounded-lg border text-[11.5px] leading-snug transition-all ${
                  isSelected
                    ? 'bg-light-primary text-light-on-primary border-light-primary shadow-sm font-semibold'
                    : expired
                      ? 'bg-red-100/90 dark:bg-red-950/50 text-red-800 dark:text-red-200 border-red-300 dark:border-red-700 hover:border-red-500'
                      : isExpiringFirst || nearExp
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 hover:border-amber-500'
                        : isZero
                          ? 'bg-slate-100 dark:bg-slate-800/50 text-slate-500 border-slate-200 dark:border-slate-700'
                          : 'bg-white dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border-emerald-200 dark:border-emerald-800/60 hover:border-light-primary'
                }`}
              >
                <span className="font-mono font-bold">
                  Batch {b.batchNo || 'N/A'}
                </span>
                <span>
                  : <strong>{b.avail} {unitLabel}</strong>
                </span>
                {metaParts.length > 0 ? (
                  <span className="opacity-90">
                    {' '}
                    ({metaParts.join(' | ')}
                    {statusSuffix})
                  </span>
                ) : isExpiringFirst ? (
                  <span className="opacity-90"> (Expiring First)</span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
