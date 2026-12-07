import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { DrugSchedule, FormMode, PurchaseLineItem, TaxMode } from '../types';
import { formatINR } from '../utils/formatters';
import { getFinancialYearFromDate } from '../utils/dateFyUtils';
import { parsePurchaseVoiceItems } from '../utils/voiceCommandUtils';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];
const DRUG_SCHEDULE_OPTIONS: Array<{ value: DrugSchedule | ''; label: string }> = [
  { value: '', label: 'None' },
  { value: 'OTC', label: 'OTC' },
  { value: 'H', label: 'Sch H' },
  { value: 'H1', label: 'Sch H1' },
  { value: 'X', label: 'Sch X' },
];

function computePurchaseLineTotals(item: PurchaseLineItem, taxMode: TaxMode) {
  const gross = Math.max(0, item.qty) * Math.max(0, item.purRate);
  const discPct = Math.min(100, Math.max(0, item.discountPercent || 0));
  const raw = gross * (1 - discPct / 100);
  const rate = Math.max(0, item.gstPercent);
  if (taxMode === 'incl') {
    const totalVal = raw;
    const taxableVal = rate > 0 ? totalVal / (1 + rate / 100) : totalVal;
    const gstAmt = totalVal - taxableVal;
    return { taxableVal, gstAmt, totalVal };
  }
  const taxableVal = raw;
  const gstAmt = taxableVal * (rate / 100);
  const totalVal = taxableVal + gstAmt;
  return { taxableVal, gstAmt, totalVal };
}

export const PurchaseEntryView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    availableFys,
    workspace,
    navigate,
    selectedSupplierId,
    scannedDraft,
    setScannedDraft,
    savePurchaseEntry,
    toggleQuickColumn,
    language,
    showToast,
  } = useApp();

  const formMode: FormMode = isPharmacy ? 'pharma' : 'general';
  const [taxMode, setTaxMode] = useState<TaxMode>('excl');
  const [supplierId, setSupplierId] = useState<string>(
    selectedSupplierId || workspace.suppliers[0]?.id || ''
  );
  const [purchaseNo, setPurchaseNo] = useState<string>(`PUR-${2092 + workspace.purchaseEntries.length}`);
  const [supplierInvNo, setSupplierInvNo] = useState<string>(
    workspace.purchaseEntries[0]?.supplierInvNo || `SUP/${activeFirm.initials}/001`
  );
  const [purchaseDate, setPurchaseDate] = useState<string>('05/12/2026');
  const [entryFy, setEntryFy] = useState<string>(activeFy === 'ALL' ? getFinancialYearFromDate('05/12/2026') : activeFy);
  const [showPurColBar, setShowPurColBar] = useState<boolean>(false);
  const [supPickerOpen, setSupPickerOpen] = useState<boolean>(false);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState<boolean>(false);
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [voiceModalOpen, setVoiceModalOpen] = useState<boolean>(false);

  const [items, setItems] = useState<PurchaseLineItem[]>(() => {
    const seed = workspace.purchaseEntries[0];
    return seed ? structuredClone(seed.items) : [];
  });

  const existingRackSuggestions = useMemo(() => {
    const set = new Set<string>();
    workspace.medicines.forEach((m) => {
      if (m.rackLocation?.trim()) set.add(m.rackLocation.trim());
    });
    workspace.batches.forEach((b) => {
      if (b.rackLocation?.trim()) set.add(b.rackLocation.trim());
    });
    return Array.from(set).sort();
  }, [workspace.medicines, workspace.batches]);

  // Sync firm-isolated state whenever user switches active firm
  useEffect(() => {
    setSupplierId(workspace.suppliers[0]?.id || '');
    setPurchaseNo(`PUR-${2092 + workspace.purchaseEntries.length}`);
    setSupplierInvNo(workspace.purchaseEntries[0]?.supplierInvNo || `SUP/${activeFirm.initials}/001`);
    const seed = workspace.purchaseEntries[0];
    setItems(seed ? structuredClone(seed.items) : []);
  }, [activeFirm.id]);

  // Load AI scanned draft if arriving from AI Document Scanner
  useEffect(() => {
    if (scannedDraft) {
      setSupplierInvNo(scannedDraft.supplierInvoiceNo || supplierInvNo);
      setPurchaseDate(scannedDraft.invoiceDate || purchaseDate);
      const matchedSup = workspace.suppliers.find((s) =>
        s.name.toLowerCase().includes(scannedDraft.supplierName.toLowerCase().split(' ')[0] || '')
      );
      if (matchedSup) setSupplierId(matchedSup.id);

      setItems(
        scannedDraft.lineItems.map((li, i) => {
          const matchedMed = workspace.medicines.find((m) =>
            m.name.toLowerCase().includes(li.medicineName.toLowerCase().split(' ')[0] || '')
          );
          return {
            id: `scan-${Date.now()}-${i}`,
            medicineId: matchedMed?.id || `med-scan-${i}`,
            medicineName: li.medicineName,
            mfg: li.manufacturer || matchedMed?.manufacturer || (isPharmacy ? 'Pharma' : 'Supplier'),
            pack: li.pack || matchedMed?.pack || (isPharmacy ? '1x10' : '1 Pc'),
            batchNo: li.batchNo || '',
            expiry: li.expiry || '',
            hsn: li.hsnCode || matchedMed?.hsn || (isPharmacy ? '30049099' : ''),
            mrp: li.mrp || matchedMed?.mrp || 0,
            purRate: li.purchaseRate || 0,
            discountPercent: li.discountPercent || 0,
            qty: li.qty || 1,
            freeQty: li.freeQty || 0,
            gstPercent: li.gstPercent ?? matchedMed?.gstPercent ?? (isPharmacy ? 12 : 18),
            schedule: isPharmacy ? matchedMed?.schedule || '' : '',
            rackLocation: li.rackLocation || matchedMed?.rackLocation || '',
          };
        })
      );
      setScannedDraft(null);
      showToast('Verified AI scan loaded into Purchase Entry');
    }
  }, [scannedDraft]);

  const supplier = useMemo(
    () => workspace.suppliers.find((s) => s.id === supplierId) || workspace.suppliers[0],
    [workspace.suppliers, supplierId]
  );

  const purCols = workspace.columnProfiles.purchase || [];
  const isColVisible = (colId: string) => {
    const col = purCols.find((c) => c.id === colId);
    if (col) return col.visible;
    if (colId === 'batchExpiry' || colId === 'drugSchedule') return isPharmacy;
    return true;
  };

  const summary = useMemo(() => {
    let totalUnits = 0;
    let taxableValue = 0;
    let totalGst = 0;
    let netTotal = 0;
    for (const it of items) {
      totalUnits += it.qty + it.freeQty;
      const line = computePurchaseLineTotals(it, taxMode);
      taxableValue += line.taxableVal;
      totalGst += line.gstAmt;
      netTotal += line.totalVal;
    }
    return { totalUnits, taxableValue, totalGst, netTotal };
  }, [items, taxMode]);

  const addPurchaseRow = (medId?: string) => {
    const med = medId ? workspace.medicines.find((m) => m.id === medId) : undefined;
    if (med) {
      setItems((prev) => [
        ...prev,
        {
          id: `pli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          medicineId: med.id,
          medicineName: med.name,
          mfg: med.manufacturer,
          pack: med.pack,
          batchNo: '',
          expiry: '',
          hsn: med.hsn,
          mrp: med.mrp,
          purRate: med.purRate,
          discountPercent: 0,
          qty: 50,
          freeQty: 0,
          gstPercent: med.gstPercent,
          schedule: isPharmacy ? med.schedule : '',
          rackLocation: med.rackLocation || '',
        },
      ]);
      return;
    }
    // Add a clean manual/hybrid editable row (Batch, Expiry & Rack optional)
    setItems((prev) => [
      ...prev,
      {
        id: `pli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        medicineId: `med-manual-${Date.now()}`,
        medicineName: '',
        mfg: '',
        pack: isPharmacy ? '1x10' : '1 Pc',
        batchNo: '',
        expiry: '',
        hsn: isPharmacy ? '30049099' : '',
        mrp: 0,
        purRate: 0,
        discountPercent: 0,
        qty: 1,
        freeQty: 0,
        gstPercent: isPharmacy ? 5 : 18,
        schedule: '',
        rackLocation: '',
      },
    ]);
  };

  const handleMedicineNameChange = (rowId: string, rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    setItems((prev) =>
      prev.map((x) => {
        if (x.id !== rowId) return x;
        if (matched) {
          return {
            ...x,
            medicineId: matched.id,
            medicineName: matched.name,
            mfg: matched.manufacturer,
            pack: matched.pack,
            hsn: matched.hsn,
            mrp: matched.mrp,
            purRate: matched.purRate,
            gstPercent: matched.gstPercent,
            schedule: isPharmacy ? matched.schedule : x.schedule,
            rackLocation: x.rackLocation || matched.rackLocation || '',
          };
        }
        return { ...x, medicineName: rawName };
      })
    );
  };

  const handleBarcodeLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const med = workspace.medicines.find(
      (m) => m.barcode === barcodeInput.trim() || m.code.toLowerCase() === barcodeInput.trim().toLowerCase()
    );
    if (med) {
      addPurchaseRow(med.id);
      setBarcodeInput('');
      setBarcodeModalOpen(false);
      showToast(`Added ${med.name} via barcode`);
    } else {
      showToast('Barcode not found in Medicine Master — try 8901234567890');
    }
  };

  const handleVoiceApply = (transcript: string) => {
    const parsedItems = parsePurchaseVoiceItems(transcript, workspace.medicines, isPharmacy);
    if (parsedItems.length === 0) {
      showToast('Could not detect any items from speech — try speaking item name & qty');
      return;
    }
    setItems((prev) => [...prev, ...parsedItems]);
    setVoiceModalOpen(false);
    showToast(
      parsedItems.length === 1
        ? `Voice added ${parsedItems[0].qty} × ${parsedItems[0].medicineName}`
        : `Voice added ${parsedItems.length} items to Purchase Entry`
    );
  };

  const handleSavePurchase = () => {
    if (items.length === 0) {
      showToast('Add at least one purchase item');
      return;
    }
    const cleanedItems = items.map((it, idx) => ({
      ...it,
      medicineName: it.medicineName.trim() || `${itemLabel} ${idx + 1}`,
      mfg: it.mfg.trim() || (isPharmacy ? 'Pharma Mfg' : 'General Mfg'),
      pack: it.pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
      batchNo: it.batchNo.trim(),
      expiry: it.expiry.trim(),
      rackLocation: it.rackLocation?.trim() || undefined,
    }));
    savePurchaseEntry({
      purchaseNo,
      supplierInvNo,
      date: purchaseDate,
      fy: entryFy || getFinancialYearFromDate(purchaseDate),
      formMode,
      taxMode,
      supplierId: supplier?.id || 'sup-general',
      supplierName: supplier?.name || 'General Supplier',
      supplierGstin: supplier?.gstin || '',
      supplierDl: isPharmacy ? supplier?.drugLicence || '' : '',
      items: cleanedItems,
      taxableValue: summary.taxableValue,
      gstInput: summary.totalGst,
      netTotal: summary.netTotal,
    });
    navigate('batch-stock');
  };

  return (
    <LayoutShell
      title="Purchase Entry"
      subtitle="Updates Batch Stock & GST Input"
      backTo="dashboard"
      headerRight={
        <span className="px-2.5 py-1 rounded-full bg-light-secondary text-light-on-secondary text-label-sm font-mono">
          {purchaseNo}
        </span>
      }
      stickyFooter={
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net Purchase Total
            </span>
            <span className="font-headline text-headline-md text-light-primary dark:text-dark-primary tabular-nums">
              {formatINR(summary.netTotal)}
            </span>
          </div>
          <button
            type="button"
            onClick={handleSavePurchase}
            className="px-6 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-label-lg"
          >
            Save &amp; Post Stock
          </button>
        </div>
      }
    >
      {/* AI Scan / Voice / Barcode Quick Entry Bar */}
      <section className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => navigate('ai-scanner')}
          className="p-3 rounded-lg bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container flex flex-col items-center gap-1 hover:opacity-90"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            document_scanner
          </span>
          <span className="text-label-sm font-semibold">AI Scan Bill</span>
        </button>
        <button
          type="button"
          onClick={() => setVoiceModalOpen(true)}
          className="p-3 rounded-lg border bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:bg-light-surface-container flex flex-col items-center gap-1 transition-colors"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            mic
          </span>
          <span className="text-label-sm font-semibold">Voice Command</span>
        </button>
        <button
          type="button"
          onClick={() => setBarcodeModalOpen(true)}
          className="p-3 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary flex flex-col items-center gap-1 hover:bg-light-surface-container"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            qr_code_scanner
          </span>
          <span className="text-label-sm font-semibold">Barcode</span>
        </button>
      </section>

      {/* Clean GST Tax Mode Selector */}
      <section aria-label="GST Tax Mode" className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
        <div className="min-w-0">
          <p className="text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface">
            GST Tax Calculation Mode
          </p>
          <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {taxMode === 'incl'
              ? 'Purchase rates already include GST (reverse tax split)'
              : 'GST is added on top of net purchase rate'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shrink-0">
          {(
            [
              { id: 'excl' as TaxMode, label: 'Excluding GST' },
              { id: 'incl' as TaxMode, label: 'Including GST' },
            ] as const
          ).map((mode) => {
            const active = taxMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setTaxMode(mode.id)}
                className={`py-1.5 px-3 rounded-sm text-label-sm font-body font-semibold text-center transition-colors ${
                  active
                    ? 'bg-light-secondary text-light-on-secondary dark:bg-dark-secondary dark:text-dark-on-secondary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Supplier & Bill Metadata */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setSupPickerOpen(true)}
          className="flex items-center justify-between text-left"
        >
          <div>
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supplier / Stockist
            </span>
            <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface">
              {supplier?.name || 'Select Supplier'}
            </p>
            <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              GSTIN: {supplier?.gstin || 'URP'}
              {isPharmacy && supplier?.drugLicence ? ` · DL: ${supplier.drugLicence}` : ''}
            </p>
          </div>
          <span className="material-symbols-outlined text-light-on-surface-variant" aria-hidden="true">
            expand_more
          </span>
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supplier Inv No
            </span>
            <input
              type="text"
              value={supplierInvNo}
              onChange={(e) => setSupplierInvNo(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Purchase Date
            </span>
            <input
              type="text"
              value={purchaseDate}
              onChange={(e) => {
                setPurchaseDate(e.target.value);
                setEntryFy(getFinancialYearFromDate(e.target.value));
              }}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Financial Year
            </span>
            <select
              value={entryFy}
              onChange={(e) => setEntryFy(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm"
            >
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* Auto-suggest Datalist for Hybrid Auto-Select + Manual Medicine Typing */}
      <datalist id="purchase-med-suggestions">
        {workspace.medicines.map((m) => (
          <option key={m.id} value={m.name}>
            {m.manufacturer} · {m.pack} · GST {m.gstPercent}%{m.rackLocation ? ` · Rack ${m.rackLocation}` : ''}
          </option>
        ))}
      </datalist>
      <datalist id="purchase-rack-suggestions">
        {existingRackSuggestions.map((rack) => (
          <option key={rack} value={rack} />
        ))}
      </datalist>

      {/* Purchase Items Table */}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-body text-label-md">
              {isPharmacy ? `Medicine Items (${items.length})` : `Product Items (${items.length})`}
            </h2>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tax Mode: <strong>{taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}</strong> · Batch &amp; Expiry are optional
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => addPurchaseRow()}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold shadow-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_circle
              </span>
              <span>+ Add Row</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPurColBar((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-body"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_box
              </span>
              <span>+ Col</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('column-manager')}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary text-label-sm font-body"
            >
              Customize
            </button>
          </div>
        </div>

        {showPurColBar && (
          <div className="p-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-1.5">
            <span className="text-label-sm text-light-on-surface-variant mr-1">Toggle (+/-):</span>
            {purCols
              .filter((c) => !c.mandatory)
              .map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggleQuickColumn('purchase', col.id)}
                  className={`px-2 py-0.5 rounded-full text-label-sm ${
                    col.visible
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'bg-white dark:bg-dark-surface-container-high border border-dashed border-light-secondary text-light-secondary'
                  }`}
                >
                  {col.visible ? '−' : '+'} {col.label}
                </button>
              ))}
          </div>
        )}

        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
          <table className="w-full text-left border-collapse text-body-sm tabular-nums">
            <thead className="bg-light-primary text-light-on-primary">
              <tr>
                <th className="px-2.5 py-2 whitespace-nowrap min-w-[170px]">
                  {itemNameLabel}
                </th>
                {isColVisible('pack') && <th className="px-2.5 py-2 whitespace-nowrap">Pack</th>}
                {isColVisible('batchExpiry') && (
                  <>
                    <th className="px-2.5 py-2 whitespace-nowrap">Batch (Opt)</th>
                    <th className="px-2.5 py-2 whitespace-nowrap">Expiry (Opt)</th>
                  </>
                )}
                {isColVisible('drugSchedule') && (
                  <th className="px-2.5 py-2 whitespace-nowrap">Drug Sch (Opt)</th>
                )}
                {isColVisible('hsn') && <th className="px-2.5 py-2 whitespace-nowrap">HSN Code</th>}
                {isColVisible('rackLocation') && <th className="px-2.5 py-2 whitespace-nowrap">Rack / Shelf (Opt)</th>}
                {isColVisible('serialNo') && <th className="px-2.5 py-2 whitespace-nowrap">Serial No</th>}
                {isColVisible('mrp') && <th className="px-2.5 py-2 whitespace-nowrap text-right">MRP</th>}
                <th className="px-2.5 py-2 whitespace-nowrap text-right">
                  {taxMode === 'incl' ? 'Pur Rate (Incl)' : 'Pur Rate'}
                </th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Disc%</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Qty</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Free</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">GST%</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">GST Amt</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Total Value</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {items.map((it) => {
                const { gstAmt, totalVal } = computePurchaseLineTotals(it, taxMode);
                const hasCustomGst = !GST_RATE_OPTIONS.includes(it.gstPercent);
                return (
                  <tr key={it.id}>
                    <td className="px-2 py-2 min-w-[175px]">
                      <input
                        type="text"
                        list="purchase-med-suggestions"
                        value={it.medicineName}
                        onChange={(e) => handleMedicineNameChange(it.id, e.target.value)}
                        placeholder={`Type or select ${itemLabel.toLowerCase()}...`}
                        className="w-full px-2 py-1 rounded border border-light-outline-variant/80 bg-white/70 dark:bg-dark-surface font-medium text-body-sm"
                      />
                      <div className="flex items-center gap-1 mt-1">
                        <input
                          type="text"
                          value={it.mfg}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, mfg: e.target.value } : x))
                            )
                          }
                          placeholder="Mfg / Brand"
                          className="w-28 px-1.5 py-0.5 rounded border border-light-outline-variant/50 bg-transparent text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        />
                      </div>
                    </td>
                    {isColVisible('pack') && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={it.pack}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, pack: e.target.value } : x))
                            )
                          }
                          placeholder={isPharmacy ? '1x10' : '1 Pc'}
                          className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-body-sm"
                        />
                      </td>
                    )}
                    {isColVisible('batchExpiry') && (
                      <>
                        <td className="px-2 py-2 font-mono text-mono-sm">
                          <input
                            type="text"
                            value={it.batchNo}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, batchNo: e.target.value } : x))
                              )
                            }
                            placeholder="Optional"
                            className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent font-mono text-mono-sm"
                          />
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <input
                            type="text"
                            value={it.expiry}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, expiry: e.target.value } : x))
                              )
                            }
                            placeholder="Optional"
                            className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-body-sm"
                          />
                        </td>
                      </>
                    )}
                    {isColVisible('drugSchedule') && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        <select
                          aria-label="Drug Schedule"
                          value={it.schedule || ''}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) =>
                                x.id === it.id ? { ...x, schedule: e.target.value as DrugSchedule | '' } : x
                              )
                            )
                          }
                          className="w-20 px-1 py-1 rounded border border-light-outline-variant/80 bg-white dark:bg-dark-surface text-body-sm"
                        >
                          {DRUG_SCHEDULE_OPTIONS.map((opt) => (
                            <option key={opt.label} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    {isColVisible('hsn') && (
                      <td className="px-2 py-2 font-mono text-mono-sm">
                        <input
                          type="text"
                          value={it.hsn}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, hsn: e.target.value } : x))
                            )
                          }
                          placeholder="HSN"
                          className="w-24 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent font-mono text-mono-sm"
                        />
                      </td>
                    )}
                    {isColVisible('rackLocation') && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          list="purchase-rack-suggestions"
                          value={it.rackLocation || ''}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) =>
                                x.id === it.id ? { ...x, rackLocation: e.target.value.toUpperCase() } : x
                              )
                            )
                          }
                          placeholder="e.g. R1-A"
                          className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent font-mono text-mono-sm uppercase"
                        />
                      </td>
                    )}
                    {isColVisible('serialNo') && (
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={it.serialNo || ''}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, serialNo: e.target.value } : x))
                            )
                          }
                          placeholder="S/N"
                          className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-mono-sm"
                        />
                      </td>
                    )}
                    {isColVisible('mrp') && (
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={it.mrp}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, mrp: Math.max(0, Number(e.target.value)) } : x))
                            )
                          }
                          className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                        />
                      </td>
                    )}
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={it.purRate}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, purRate: Math.max(0, Number(e.target.value)) } : x))
                          )
                        }
                        className="w-20 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                      />
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={100}
                        value={it.discountPercent ?? 0}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) =>
                              x.id === it.id
                                ? { ...x, discountPercent: Math.min(100, Math.max(0, Number(e.target.value))) }
                                : x
                            )
                          )
                        }
                        className="w-14 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right"
                      />
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        value={it.qty}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x))
                          )
                        }
                        className="w-16 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right font-semibold"
                      />
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={0}
                        value={it.freeQty}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, freeQty: Math.max(0, Number(e.target.value)) } : x))
                          )
                        }
                        className="w-14 px-1.5 py-1 rounded border border-light-outline-variant/70 bg-transparent text-right text-light-secondary dark:text-dark-secondary"
                      />
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      <select
                        aria-label="GST Rate"
                        value={it.gstPercent}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, gstPercent: Number(e.target.value) } : x))
                          )
                        }
                        className="w-16 px-1 py-1 rounded border border-light-outline-variant/80 bg-white dark:bg-dark-surface text-right text-body-sm font-medium"
                      >
                        {GST_RATE_OPTIONS.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}%
                          </option>
                        ))}
                        {hasCustomGst && <option value={it.gstPercent}>{it.gstPercent}%</option>}
                      </select>
                    </td>
                    <td className="px-2.5 py-2 text-right font-medium text-light-secondary dark:text-dark-secondary whitespace-nowrap">
                      {gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">
                      {totalVal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                        className="text-light-error"
                        aria-label="Remove item"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={15} className="px-4 py-6 text-center text-light-on-surface-variant">
                    No purchase rows yet. Tap <strong>+ Add Row</strong> below to enter an item manually or pick from suggestions.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Prominent Full-Width Bottom + Add Row Button */}
        <button
          type="button"
          onClick={() => addPurchaseRow()}
          className="w-full py-2.5 px-4 rounded-lg border-2 border-dashed border-light-secondary dark:border-dark-secondary bg-light-secondary-container/30 dark:bg-dark-secondary-container/20 text-light-primary dark:text-dark-primary font-body text-label-lg font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-secondary-container/60 transition-colors"
        >
          <span className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary" aria-hidden="true">
            add_circle
          </span>
          <span>+ Add {itemLabel} Row</span>
        </button>
      </section>

      {/* Linked Database Sync Summary */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-label-sm text-light-primary dark:text-dark-primary font-semibold">
            Linked ERP Posting ({taxMode === 'incl' ? 'Including GST' : 'Excluding GST'})
          </span>
          <span className="text-label-sm text-light-on-surface-variant tabular-nums">
            Taxable: {formatINR(summary.taxableValue)}
          </span>
        </div>
        <div className="flex flex-wrap gap-3 text-body-sm font-medium tabular-nums">
          <span className="text-success dark:text-dark-secondary">
            {isPharmacy ? 'Batch Stock' : 'Stock'} +{summary.totalUnits}
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-light-secondary dark:text-dark-secondary">
            GST Input +{formatINR(summary.totalGst)}
          </span>
          <span aria-hidden="true">·</span>
          <span>Supplier Ledger Cr</span>
        </div>
      </section>

      {/* Supplier Picker Modal */}
      <Modal open={supPickerOpen} title="Select Supplier / Stockist" onClose={() => setSupPickerOpen(false)}>
        <div className="flex flex-col gap-2">
          {workspace.suppliers.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSupplierId(s.id);
                setSupPickerOpen(false);
              }}
              className="p-3 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-left flex items-center justify-between"
            >
              <div>
                <p className="text-title-md">{s.name}</p>
                <p className="text-body-sm text-light-on-surface-variant">{s.location} · {s.termsDays}d</p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">GSTIN: {s.gstin}</p>
              </div>
              <span className="font-headline text-label-lg tabular-nums">{formatINR(s.currentBalance, false)}</span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Barcode Quick Lookup Modal */}
      <Modal open={barcodeModalOpen} title="Barcode Quick Lookup" onClose={() => setBarcodeModalOpen(false)}>
        <form onSubmit={handleBarcodeLookup} className="flex flex-col gap-3">
          <p className="text-body-sm text-light-on-surface-variant">
            Enter or scan medicine barcode / item code (e.g. <span className="font-mono">8901234567890</span> or <span className="font-mono">MED148</span>).
          </p>
          <input
            type="text"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            placeholder="8901234567890"
            className="px-3 py-2 rounded-md border border-light-outline-variant font-mono text-mono-md bg-white dark:bg-dark-surface"
          />
          <button type="submit" className="py-2.5 rounded-md bg-light-primary text-light-on-primary text-label-lg">
            Lookup &amp; Add Row
          </button>
        </form>
      </Modal>

      {/* Continuous Multi-Item Voice Command Modal */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title="Voice Purchase Entry"
        subtitle="Speak one or multiple items continuously with batch, expiry, qty, rate & rack."
        placeholder='e.g. "Paracetamol 500 batch A12 expiry 08/28 qty 10 rate 45 rack R2"'
        submitLabel="Parse & Add Items to Purchase"
        defaultLang={language === 'hi' ? 'hi-IN' : 'en-IN'}
        examplePhrases={
          isPharmacy
            ? [
                'Paracetamol 500 batch A12 expiry 08/28 qty 10 rate 45 rack R2',
                'Azithral 500 batch AZ99 expiry 09/28 qty 50 free 5 rate 89 rack A1, next Pan 40 qty 30 rate 74 rack B2',
              ]
            : [
                'Bosch Brake Pad qty 15 rate 480 rack S1-A',
                'Engine Oil 5W30 qty 20 rate 620 rack A3, next Oil Filter qty 30 rate 140 rack B1',
              ]
        }
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceApply}
      />
    </LayoutShell>
  );
};
