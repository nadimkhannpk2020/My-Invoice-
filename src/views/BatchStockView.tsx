import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { BatchStockItem, DrugSchedule } from '../types';
import { formatINR, formatLakhs, isExpired, isNearExpiry } from '../utils/formatters';
import { normText } from '../utils/stockSyncUtils';
import { buildExcelWorkbookBlob, downloadExcelXLSX } from '../utils/exportUtils';
import { downloadPDFBlob, generateReportPDFBlob, shareFileNatively } from '../utils/pdfShareUtils';
import { triggerActionFeedback } from '../utils/haptics';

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

interface ResolvedBatchDetail {
  batch: BatchStockItem;
  itemName: string;
  batchNo: string;
  expiry: string;
  avail: number;
  purRate: number;
  sellingRate: number;
  mrp: number;
  oldMrp: number;
  hsn: string;
  gstPercent: number;
  pack: string;
  company: string;
  schedule: DrugSchedule;
  stockValue: number;
  supplier: string;
  rack: string;
  reorderLevel: number;
}

export const BatchStockView: React.FC = () => {
  const {
    activeFirm,
    workspace,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    stockFilter,
    setStockFilter,
    adjustBatchStock,
    updateBatchRack,
    canCreateOrEdit,
    showToast,
  } = useApp();
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [detailBatchId, setDetailBatchId] = useState<string | null>(null);
  const [stockPreviewOpen, setStockPreviewOpen] = useState(false);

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

  const resolveBatchDetails = (b: BatchStockItem): ResolvedBatchDetail => {
    const med =
      workspace.medicines.find((m) => m.id === b.medicineId) ||
      workspace.medicines.find((m) => normText(m.name) === normText(b.medicineName));

    let matchedSupplier = b.supplierName || '';
    let matchedOldMrp = b.oldMrp ?? 0;
    let matchedHsn = b.hsn || '';
    let matchedGst = b.gstPercent;
    let matchedPack = b.pack || '';
    let matchedSchedule = b.schedule;

    if (!matchedSupplier || !matchedHsn || matchedGst === undefined || !matchedPack) {
      for (const pur of workspace.purchaseEntries) {
        const line = pur.items.find(
          (li) =>
            normText(li.medicineName) === normText(b.medicineName) &&
            (!b.batchNo || !li.batchNo || normText(li.batchNo) === normText(b.batchNo))
        );
        if (line) {
          if (!matchedSupplier) matchedSupplier = pur.supplierName || '';
          if (!matchedOldMrp && line.oldMrp) matchedOldMrp = line.oldMrp;
          if (!matchedHsn && line.hsn) matchedHsn = line.hsn;
          if (matchedGst === undefined && line.gstPercent !== undefined) matchedGst = line.gstPercent;
          if (!matchedPack && line.pack) matchedPack = line.pack;
          if (!matchedSchedule && line.schedule) matchedSchedule = line.schedule;
          break;
        }
      }
    }

    const effectiveOldMrp = matchedOldMrp || med?.oldMrp || 0;
    const effectiveSellingRate = b.saleRate ?? med?.saleRate ?? b.mrp;
    const effectiveHsn = matchedHsn || med?.hsn || '—';
    const effectiveGst = matchedGst ?? med?.gstPercent ?? 0;
    const effectivePack = matchedPack || med?.pack || '—';
    const effectiveCompany = b.manufacturer || med?.manufacturer || '—';
    const effectiveSchedule: DrugSchedule = matchedSchedule || med?.schedule || 'None';
    const effectiveRack = b.rackLocation || med?.rackLocation || '';

    return {
      batch: b,
      itemName: b.medicineName,
      batchNo: b.batchNo || '—',
      expiry: b.expiry || '—',
      avail: b.avail,
      purRate: b.ptr,
      sellingRate: effectiveSellingRate,
      mrp: b.mrp,
      oldMrp: effectiveOldMrp,
      hsn: effectiveHsn,
      gstPercent: effectiveGst,
      pack: effectivePack,
      company: effectiveCompany,
      schedule: effectiveSchedule,
      stockValue: Math.round(b.avail * b.ptr * 100) / 100,
      supplier: matchedSupplier || '—',
      rack: effectiveRack,
      reorderLevel: med?.reorderLevel ?? 60,
    };
  };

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
        (b.supplierName || '').toLowerCase().includes(q) ||
        rack.includes(q)
      );
    });
  }, [workspace.batches, workspace.medicines, stockFilter, search, showBatchExpiry]);

  const resolvedFilteredRows = useMemo(
    () => filteredBatches.map(resolveBatchDetails),
    [filteredBatches, workspace.medicines, workspace.purchaseEntries]
  );

  const filteredTotalQty = useMemo(
    () => resolvedFilteredRows.reduce((sum, r) => sum + r.avail, 0),
    [resolvedFilteredRows]
  );

  const filteredTotalValue = useMemo(
    () => resolvedFilteredRows.reduce((sum, r) => sum + r.stockValue, 0),
    [resolvedFilteredRows]
  );

  const activeDetail = useMemo(() => {
    if (!detailBatchId) return null;
    const found = workspace.batches.find((b) => b.id === detailBatchId);
    return found ? resolveBatchDetails(found) : null;
  }, [detailBatchId, workspace.batches, workspace.medicines, workspace.purchaseEntries]);

  const buildStockExportData = () => {
    const headers = [
      '#',
      itemNameLabel,
      'Batch No',
      'Expiry Date',
      'Stock Qty',
      'Pur Rate',
      'Sale Rate',
      'MRP',
      'Old MRP',
      'HSN',
      'GST %',
      'Pack',
      'Company',
      ...(isPharmacy ? ['Schedule'] : []),
      'Supplier',
      'Rack',
      'Stock Value',
    ];
    const rows: Array<Array<string | number>> = resolvedFilteredRows.map((r, idx) => [
      idx + 1,
      r.itemName,
      r.batchNo,
      r.expiry,
      r.avail,
      Number(r.purRate.toFixed(2)),
      Number(r.sellingRate.toFixed(2)),
      Number(r.mrp.toFixed(2)),
      r.oldMrp > 0 ? Number(r.oldMrp.toFixed(2)) : '-',
      r.hsn,
      `${r.gstPercent}%`,
      r.pack,
      r.company,
      ...(isPharmacy ? [r.schedule === 'None' ? '-' : r.schedule] : []),
      r.supplier,
      r.rack || '-',
      Number(r.stockValue.toFixed(2)),
    ]);
    return { headers, rows };
  };

  const buildStockPDFBlob = () => {
    const pdfHeaders = [
      '#',
      itemNameLabel,
      'Batch',
      'Expiry',
      'Qty',
      'Pur Rate',
      'MRP',
      'Old MRP',
      'Stock Value',
    ];
    const pdfRows = resolvedFilteredRows.map((r, idx) => [
      idx + 1,
      r.itemName,
      r.batchNo,
      r.expiry,
      r.avail,
      r.purRate.toFixed(2),
      r.mrp.toFixed(2),
      r.oldMrp > 0 ? r.oldMrp.toFixed(2) : '-',
      r.stockValue.toFixed(2),
    ]);
    return generateReportPDFBlob({
      title: isPharmacy ? 'Batch-Wise Stock Statement' : 'Product Stock Statement',
      firm: activeFirm,
      periodLabel: activeFy === 'ALL' ? 'All Financial Years' : activeFy,
      headers: pdfHeaders,
      rows: pdfRows,
      summaryPairs: [
        { label: 'Total Batches / SKUs', value: String(resolvedFilteredRows.length) },
        { label: 'Total Stock Units', value: String(filteredTotalQty) },
        {
          label: 'Total Stock Value (PTR)',
          value: `Rs. ${filteredTotalValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        },
      ],
    });
  };

  const handleDownloadStockPDF = async () => {
    try {
      const blob = buildStockPDFBlob();
      const filename = `${activeFirm.initials}_Batch_Stock_Report.pdf`;
      await downloadPDFBlob(filename, blob);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast('Unable to generate Stock PDF');
    }
  };

  const handleDownloadStockExcel = () => {
    try {
      const { headers, rows } = buildStockExportData();
      const filename = `${activeFirm.initials}_Batch_Stock_Report.xlsx`;
      downloadExcelXLSX(filename, [
        {
          name: 'Batch Stock',
          headers,
          rows,
        },
      ]);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast('Unable to generate Stock Excel');
    }
  };

  const handleShareStockPDF = async () => {
    try {
      const blob = buildStockPDFBlob();
      const filename = `${activeFirm.initials}_Batch_Stock_Report.pdf`;
      const result = await shareFileNatively(
        filename,
        blob,
        `${activeFirm.name} · Batch Stock Report`,
        `Total Stock Value: ${formatINR(filteredTotalValue)} (${resolvedFilteredRows.length} batches)`
      );
      showToast(result === 'shared' ? 'Shared Stock PDF' : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Stock PDF');
    }
  };

  const handleShareStockExcel = async () => {
    try {
      const { headers, rows } = buildStockExportData();
      const blob = buildExcelWorkbookBlob([{ name: 'Batch Stock', headers, rows }]);
      const filename = `${activeFirm.initials}_Batch_Stock_Report.xlsx`;
      const result = await shareFileNatively(
        filename,
        blob,
        `${activeFirm.name} · Batch Stock Excel`,
        `Total Stock Value: ${formatINR(filteredTotalValue)} (${resolvedFilteredRows.length} batches)`
      );
      showToast(result === 'shared' ? 'Shared Stock Excel' : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Stock Excel');
    }
  };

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
              ? 'Search medicine, batch, rack/shelf, supplier, manufacturer...'
              : 'Search product name, brand, supplier, rack/shelf...'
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

      {/* View Mode Switcher (Card / Item View vs All Stock Full Table) + Read-Only Preview & Export Actions */}
      <section className="flex flex-col gap-2.5 p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                viewMode === 'cards'
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                grid_view
              </span>
              <span>Card / Item View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary shadow-sm'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                table_rows
              </span>
              <span>All Stock Full Table</span>
            </button>
          </div>
          <span className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            Showing <strong>{resolvedFilteredRows.length}</strong> · <strong>{filteredTotalQty}</strong> units ·{' '}
            <strong>{formatINR(filteredTotalValue)}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              setStockPreviewOpen(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[12px] font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              visibility
            </span>
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadStockPDF();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-[12px] font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadStockExcel();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[12px] font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              table_view
            </span>
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleShareStockPDF();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[12px] font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              share
            </span>
            <span>Share PDF</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleShareStockExcel();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[12px] font-semibold"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              ios_share
            </span>
            <span>Share Excel</span>
          </button>
        </div>
      </section>

      {/* View Mode 1: Card / Item View (Tap any card for Complete Stock Details) */}
      {viewMode === 'cards' ? (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {resolvedFilteredRows.map((detail) => {
            const b = detail.batch;
            const expired = isExpired(b.expiry);
            const nearExp = isNearExpiry(b.expiry);
            const isLow = b.avail < detail.reorderLevel;
            const effectiveRack = detail.rack;

            return (
              <article
                key={b.id}
                onClick={() => setDetailBatchId(b.id)}
                className="cursor-pointer p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/60 transition-colors flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {b.medicineName}
                    </h2>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {detail.company}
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
                    {canCreateOrEdit ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openRackModal(b, effectiveRack);
                        }}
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
                    ) : effectiveRack ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border bg-light-secondary-container/60 text-light-on-secondary-container border-light-secondary/30 dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
                        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                          shelves
                        </span>
                        <span>Rack: {effectiveRack}</span>
                      </span>
                    ) : null}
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
                  <span className="inline-flex items-center gap-0.5 text-[11.5px] font-semibold text-light-primary dark:text-dark-primary">
                    <span>Details</span>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      chevron_right
                    </span>
                  </span>
                </div>

                {/* Dedicated Separate + Add Stock & - Reduce Stock Action Buttons */}
                {canCreateOrEdit && (
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openStockModal(b, 'add');
                      }}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-success-container text-on-success-container border border-success/30 text-label-md font-semibold hover:opacity-90 transition-opacity"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        add_circle
                      </span>
                      <span>+ Add Stock</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openStockModal(b, 'reduce');
                      }}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/30 text-label-md font-semibold hover:opacity-90 transition-opacity"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        remove_circle
                      </span>
                      <span>− Reduce Stock</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
          {resolvedFilteredRows.length === 0 && (
            <div className="col-span-full p-6 rounded-xl border border-dashed border-light-outline-variant text-center text-body-md text-light-on-surface-variant">
              No batches match this filter.
            </div>
          )}
        </section>
      ) : (
        /* View Mode 2: All Stock Full Table View (Unified Master Stock Table) */
        <section className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12px] tabular-nums">
              <thead className="bg-light-primary text-light-on-primary">
                <tr>
                  <th className="py-2.5 px-2.5">#</th>
                  <th className="py-2.5 px-2.5 min-w-[150px]">{itemNameLabel}</th>
                  <th className="py-2.5 px-2.5">Batch No</th>
                  <th className="py-2.5 px-2.5">Expiry Date</th>
                  <th className="py-2.5 px-2.5 text-right">Stock Qty</th>
                  <th className="py-2.5 px-2.5 text-right">Pur Rate</th>
                  <th className="py-2.5 px-2.5 text-right">MRP</th>
                  <th className="py-2.5 px-2.5 text-right">Old MRP</th>
                  <th className="py-2.5 px-2.5 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
                {resolvedFilteredRows.map((r, idx) => {
                  const expired = isExpired(r.batch.expiry);
                  const nearExp = isNearExpiry(r.batch.expiry);
                  return (
                    <tr
                      key={r.batch.id}
                      onClick={() => setDetailBatchId(r.batch.id)}
                      className="cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                    >
                      <td className="py-2.5 px-2.5 text-light-on-surface-variant">{idx + 1}</td>
                      <td className="py-2.5 px-2.5">
                        <span className="font-semibold text-light-on-surface dark:text-dark-on-surface block">
                          {r.itemName}
                        </span>
                        <span className="text-[10.5px] text-light-on-surface-variant">
                          {r.company}
                          {r.rack ? ` · Rack ${r.rack}` : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-light-primary dark:text-dark-primary">
                        {r.batchNo}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                            expired
                              ? 'bg-light-error-container text-light-on-error-container'
                              : nearExp
                                ? 'bg-warning-container text-on-warning-container'
                                : 'text-light-on-surface dark:text-dark-on-surface'
                          }`}
                        >
                          {r.expiry}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-bold text-light-primary dark:text-dark-primary">
                        {r.avail}
                      </td>
                      <td className="py-2.5 px-2.5 text-right">{formatINR(r.purRate)}</td>
                      <td className="py-2.5 px-2.5 text-right">{formatINR(r.mrp)}</td>
                      <td className="py-2.5 px-2.5 text-right text-light-on-surface-variant">
                        {r.oldMrp > 0 ? formatINR(r.oldMrp) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-bold">
                        {formatINR(r.stockValue)}
                      </td>
                    </tr>
                  );
                })}
                {resolvedFilteredRows.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="py-8 text-center text-light-on-surface-variant"
                    >
                      No stock items match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
              {resolvedFilteredRows.length > 0 && (
                <tfoot className="bg-light-surface-container dark:bg-dark-surface-container font-bold border-t-2 border-light-outline-variant dark:border-dark-outline-variant">
                  <tr>
                    <td colSpan={4} className="py-2.5 px-2.5 text-right">
                      Total ({resolvedFilteredRows.length} {itemLabel}s)
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-light-primary dark:text-dark-primary">
                      {filteredTotalQty}
                    </td>
                    <td colSpan={3} />
                    <td className="py-2.5 px-2.5 text-right text-light-primary dark:text-dark-primary">
                      {formatINR(filteredTotalValue)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="px-3 py-2 text-[11px] text-light-on-surface-variant border-t border-light-outline-variant/60">
            Tap any row to view complete item details (HSN, GST %, Pack, Selling Rate, Supplier, Schedule, and Quick Stock Adjust).
          </p>
        </section>
      )}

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

      {/* Complete Stock Item Detail Modal */}
      <Modal
        open={Boolean(activeDetail)}
        title={activeDetail ? activeDetail.itemName : 'Stock Item Details'}
        subtitle={
          activeDetail
            ? `Batch: ${activeDetail.batchNo} · Exp: ${activeDetail.expiry}`
            : undefined
        }
        onClose={() => setDetailBatchId(null)}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          activeDetail && canCreateOrEdit ? (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const b = activeDetail.batch;
                  setDetailBatchId(null);
                  openStockModal(b, 'add');
                }}
                className="min-h-[46px] rounded-xl bg-success text-white text-[13px] font-bold inline-flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add_circle
                </span>
                <span>+ Add</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const b = activeDetail.batch;
                  setDetailBatchId(null);
                  openStockModal(b, 'reduce');
                }}
                className="min-h-[46px] rounded-xl bg-light-error text-white text-[13px] font-bold inline-flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  remove_circle
                </span>
                <span>− Reduce</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const b = activeDetail.batch;
                  const rk = activeDetail.rack;
                  setDetailBatchId(null);
                  openRackModal(b, rk);
                }}
                className="min-h-[46px] rounded-xl bg-light-secondary-container text-light-on-secondary-container text-[13px] font-bold inline-flex items-center justify-center gap-1"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  shelves
                </span>
                <span>Rack</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {activeDetail && (
          <div className="flex flex-col gap-3.5 pb-2 tabular-nums">
            {/* Hero Stock & Value Summary */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3.5 rounded-xl bg-light-primary/8 dark:bg-dark-primary/15 border border-light-primary/20">
                <span className="block text-[11.5px] font-semibold text-light-on-surface-variant">
                  Available Stock Qty
                </span>
                <span className="block font-headline text-[24px] font-bold text-light-primary dark:text-dark-primary mt-0.5">
                  {activeDetail.avail} Units
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
                <span className="block text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                  Total Stock Value (PTR)
                </span>
                <span className="block font-headline text-[22px] font-bold text-emerald-800 dark:text-emerald-200 mt-0.5">
                  {formatINR(activeDetail.stockValue)}
                </span>
              </div>
            </div>

            {/* Complete 14-Field Detail Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-[13px]">
              {[
                { label: itemNameLabel, value: activeDetail.itemName, full: true },
                { label: 'Batch Number', value: activeDetail.batchNo, mono: true },
                { label: 'Expiry Date', value: activeDetail.expiry },
                { label: 'Purchase Rate (PTR)', value: formatINR(activeDetail.purRate) },
                { label: 'Selling Rate', value: formatINR(activeDetail.sellingRate) },
                { label: 'MRP', value: formatINR(activeDetail.mrp) },
                {
                  label: 'Old MRP',
                  value: activeDetail.oldMrp > 0 ? formatINR(activeDetail.oldMrp) : '—',
                },
                { label: 'HSN Code', value: activeDetail.hsn, mono: true },
                { label: 'GST %', value: `${activeDetail.gstPercent}%` },
                { label: 'Pack', value: activeDetail.pack },
                { label: 'Company / Mfg', value: activeDetail.company },
                ...(isPharmacy
                  ? [
                      {
                        label: 'Drug Schedule',
                        value:
                          activeDetail.schedule === 'None'
                            ? 'None'
                            : activeDetail.schedule === 'OTC'
                              ? 'General / OTC'
                              : `Schedule ${activeDetail.schedule}`,
                      },
                    ]
                  : []),
                { label: 'Rack / Shelf', value: activeDetail.rack || 'Not Assigned', mono: true },
                { label: 'Supplier', value: activeDetail.supplier, full: !isPharmacy },
              ].map((row) => (
                <div
                  key={row.label}
                  className={`p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 ${
                    row.full ? 'col-span-2' : ''
                  }`}
                >
                  <span className="block text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {row.label}
                  </span>
                  <span
                    className={`block mt-0.5 font-semibold text-light-on-surface dark:text-dark-on-surface ${
                      row.mono ? 'font-mono' : ''
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            {/* Batch Audit Breakdown */}
            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-light-surface-container dark:bg-dark-surface-container text-center text-[12px]">
              <div>
                <span className="block text-[10.5px] text-light-on-surface-variant">Open + Purchase</span>
                <span className="font-bold">{activeDetail.batch.openPur}</span>
              </div>
              <div>
                <span className="block text-[10.5px] text-light-on-surface-variant">Sold + Free</span>
                <span className="font-bold">{activeDetail.batch.soldFree}</span>
              </div>
              <div>
                <span className="block text-[10.5px] text-light-on-surface-variant">Adjustments</span>
                <span className="font-bold">
                  {activeDetail.batch.returnsAdj > 0
                    ? `+${activeDetail.batch.returnsAdj}`
                    : activeDetail.batch.returnsAdj}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Read-Only Full Stock Statement Preview Modal */}
      <Modal
        open={stockPreviewOpen}
        title={isPharmacy ? 'Batch-Wise Stock Preview' : 'Product Stock Preview'}
        subtitle={`${activeFirm.name} · Read-Only Stock Statement`}
        onClose={() => setStockPreviewOpen(false)}
        fullScreenMobile
        maxWidthClass="max-w-4xl"
        stickyFooter={
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleDownloadStockPDF();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>PDF</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleDownloadStockExcel();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-emerald-600 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                table_view
              </span>
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                window.print();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                print
              </span>
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleShareStockPDF();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-[#16A34A] text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share PDF</span>
            </button>
          </div>
        }
      >
        <article className="print-only-sheet bg-white text-slate-900 border-2 border-slate-300 rounded-xl p-4 sm:p-5 flex flex-col gap-4 shadow-sm">
          <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-[#1E3A8A]">
            <div>
              <h3 className="font-headline text-[16px] font-bold uppercase text-[#1E3A8A]">
                {activeFirm.name}
              </h3>
              <p className="text-[11.5px] text-slate-600">{activeFirm.address}</p>
              <p className="font-mono text-[10.5px] text-slate-700 mt-0.5">
                GSTIN: {activeFirm.gstin || 'URP'}
                {isPharmacy && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2.5 py-1 rounded bg-[#1E3A8A] text-white text-[10.5px] font-bold uppercase">
                STOCK STATEMENT
              </span>
              <p className="text-[11px] text-slate-600 mt-1">
                FY: {activeFy === 'ALL' ? 'All Years' : activeFy}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11.5px] tabular-nums">
              <thead>
                <tr className="bg-[#EEF2FF] text-[#1E3A8A] border-y border-[#1E3A8A]/30">
                  <th className="py-2 px-2">#</th>
                  <th className="py-2 px-2">{itemNameLabel}</th>
                  <th className="py-2 px-2">Batch No</th>
                  <th className="py-2 px-2">Expiry</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Pur Rate</th>
                  <th className="py-2 px-2 text-right">MRP</th>
                  <th className="py-2 px-2 text-right">Old MRP</th>
                  <th className="py-2 px-2 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {resolvedFilteredRows.map((r, idx) => (
                  <tr key={r.batch.id}>
                    <td className="py-1.5 px-2">{idx + 1}</td>
                    <td className="py-1.5 px-2 font-semibold">{r.itemName}</td>
                    <td className="py-1.5 px-2 font-mono">{r.batchNo}</td>
                    <td className="py-1.5 px-2">{r.expiry}</td>
                    <td className="py-1.5 px-2 text-right font-bold">{r.avail}</td>
                    <td className="py-1.5 px-2 text-right">{formatINR(r.purRate)}</td>
                    <td className="py-1.5 px-2 text-right">{formatINR(r.mrp)}</td>
                    <td className="py-1.5 px-2 text-right">
                      {r.oldMrp > 0 ? formatINR(r.oldMrp) : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right font-bold">{formatINR(r.stockValue)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                  <td colSpan={4} className="py-2 px-2 text-right">
                    Total ({resolvedFilteredRows.length} Items)
                  </td>
                  <td className="py-2 px-2 text-right text-[#1E3A8A]">{filteredTotalQty}</td>
                  <td colSpan={3} />
                  <td className="py-2 px-2 text-right text-[#1E3A8A]">
                    {formatINR(filteredTotalValue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </article>
      </Modal>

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
                placeholder="e.g. R1-A, Shelf 2, Cold-2"
                className={`${INPUT_CLS} font-mono uppercase`}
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
