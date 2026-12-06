import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { FormMode, PurchaseLineItem } from '../types';
import { formatINR } from '../utils/formatters';

export const PurchaseEntryView: React.FC = () => {
  const {
    workspace,
    navigate,
    selectedSupplierId,
    scannedDraft,
    setScannedDraft,
    savePurchaseEntry,
    toggleQuickColumn,
    showToast,
  } = useApp();

  const [formMode, setFormMode] = useState<FormMode>('pharma');
  const [supplierId, setSupplierId] = useState<string>(
    selectedSupplierId || workspace.suppliers[0]?.id || ''
  );
  const [purchaseNo] = useState<string>(`PUR-${2092 + workspace.purchaseEntries.length}`);
  const [supplierInvNo, setSupplierInvNo] = useState<string>('CPL/MH/88412');
  const [purchaseDate, setPurchaseDate] = useState<string>('05/12/2026');
  const [showPurColBar, setShowPurColBar] = useState<boolean>(false);
  const [supPickerOpen, setSupPickerOpen] = useState<boolean>(false);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState<boolean>(false);
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [voiceModalOpen, setVoiceModalOpen] = useState<boolean>(false);
  const [voiceCommand, setVoiceCommand] = useState<string>('Add Azithral 500mg 100 strips batch AZ9910');

  const [items, setItems] = useState<PurchaseLineItem[]>(() => {
    const seed = workspace.purchaseEntries[0];
    return seed ? structuredClone(seed.items) : [];
  });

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
        scannedDraft.lineItems.map((li, i) => ({
          id: `scan-${Date.now()}-${i}`,
          medicineId:
            workspace.medicines.find((m) =>
              m.name.toLowerCase().includes(li.medicineName.toLowerCase().split(' ')[0] || '')
            )?.id || `med-scan-${i}`,
          medicineName: li.medicineName,
          mfg: li.manufacturer || 'Pharma',
          pack: li.pack || '1x10',
          batchNo: li.batchNo || 'NEW01',
          expiry: li.expiry || '09/2028',
          hsn: li.hsnCode || '30049099',
          mrp: li.mrp || 0,
          purRate: li.purchaseRate || 0,
          qty: li.qty || 1,
          freeQty: li.freeQty || 0,
          gstPercent: li.gstPercent || 12,
        }))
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
    return col ? col.visible : true;
  };

  const summary = useMemo(() => {
    let totalUnits = 0;
    let totalGst = 0;
    let netTotal = 0;
    for (const it of items) {
      totalUnits += it.qty + it.freeQty;
      const base = it.qty * it.purRate;
      const gst = base * (it.gstPercent / 100);
      totalGst += gst;
      netTotal += base + gst;
    }
    return { totalUnits, totalGst, netTotal };
  }, [items]);

  const addPurchaseRow = (medId?: string) => {
    const med =
      workspace.medicines.find((m) => m.id === medId) || workspace.medicines[0];
    if (!med) return;
    setItems((prev) => [
      ...prev,
      {
        id: `pli-${Date.now()}`,
        medicineId: med.id,
        medicineName: med.name,
        mfg: med.manufacturer,
        pack: med.pack,
        batchNo: `B${Math.floor(1000 + Math.random() * 8999)}`,
        expiry: '08/2028',
        hsn: med.hsn,
        mrp: med.mrp,
        purRate: med.purRate,
        qty: 50,
        freeQty: 5,
        gstPercent: med.gstPercent,
      },
    ]);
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

  const handleVoiceParse = (e: React.FormEvent) => {
    e.preventDefault();
    const text = voiceCommand.toLowerCase();
    const med =
      workspace.medicines.find((m) => text.includes(m.name.toLowerCase().split(' ')[0])) ||
      workspace.medicines[0];
    const qtyMatch = voiceCommand.match(/(\d+)\s*(strips|qty|boxes|tabs)?/i);
    const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : 50;
    const batchMatch = voiceCommand.match(/batch\s+([A-Z0-9]+)/i);
    if (med) {
      setItems((prev) => [
        ...prev,
        {
          id: `vli-${Date.now()}`,
          medicineId: med.id,
          medicineName: med.name,
          mfg: med.manufacturer,
          pack: med.pack,
          batchNo: batchMatch ? batchMatch[1].toUpperCase() : 'V9901',
          expiry: '10/2028',
          hsn: med.hsn,
          mrp: med.mrp,
          purRate: med.purRate,
          qty,
          freeQty: 0,
          gstPercent: med.gstPercent,
        },
      ]);
      setVoiceModalOpen(false);
      showToast(`Voice entry added ${qty} × ${med.name}`);
    }
  };

  const handleSavePurchase = () => {
    if (items.length === 0) {
      showToast('Add at least one purchase item');
      return;
    }
    savePurchaseEntry({
      purchaseNo,
      supplierInvNo,
      date: purchaseDate,
      formMode,
      supplierId: supplier?.id || 'sup-cipla',
      supplierName: supplier?.name || 'Cipla Healthcare Depot',
      supplierGstin: supplier?.gstin || '',
      supplierDl: supplier?.drugLicence || '',
      items,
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
          className="p-2.5 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container flex flex-col items-center gap-1 hover:opacity-90"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            document_scanner
          </span>
          <span className="text-label-sm">AI Scan Bill</span>
        </button>
        <button
          type="button"
          onClick={() => setVoiceModalOpen(true)}
          className="p-2.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary flex flex-col items-center gap-1 hover:bg-light-surface-container"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            mic
          </span>
          <span className="text-label-sm">Voice Entry</span>
        </button>
        <button
          type="button"
          onClick={() => setBarcodeModalOpen(true)}
          className="p-2.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary flex flex-col items-center gap-1 hover:bg-light-surface-container"
        >
          <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
            qr_code_scanner
          </span>
          <span className="text-label-sm">Barcode</span>
        </button>
      </section>

      {/* Multipurpose 3-Form Architecture Selector */}
      <section aria-label="Purchase Form Type" className="flex flex-col gap-1">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          {[
            { id: 'pharma' as FormMode, label: 'Form 1: Pharmacy' },
            { id: 'surgical' as FormMode, label: 'Form 2: Supply' },
            { id: 'general' as FormMode, label: 'Form 3: General' },
          ].map((tab) => {
            const active = formMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFormMode(tab.id)}
                className={`py-1.5 px-1 rounded-sm text-label-sm font-body text-center ${
                  active
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {tab.label}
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
              GSTIN: {supplier?.gstin} · DL: {supplier?.drugLicence}
            </p>
          </div>
          <span className="material-symbols-outlined text-light-on-surface-variant" aria-hidden="true">
            expand_more
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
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
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm"
            />
          </label>
        </div>
      </section>

      {/* Purchase Items Table */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-body text-label-md">
            {formMode === 'pharma' ? `Medicine Items (${items.length})` : `Product / Item List (${items.length})`}
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => addPurchaseRow()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-light-primary text-light-on-primary text-label-sm"
            >
              + Row
            </button>
            <button
              type="button"
              onClick={() => setShowPurColBar((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-light-secondary-container text-light-on-secondary-container text-label-sm font-body"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_box
              </span>
              <span>+ Add Column</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('column-manager')}
              className="px-2.5 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary text-label-sm font-body"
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
                <th className="px-2.5 py-2 whitespace-nowrap">
                  {formMode === 'pharma' ? 'Medicine Name' : 'Product / Item Name'}
                </th>
                {isColVisible('batchExpiry') && (
                  <>
                    <th className="px-2.5 py-2 whitespace-nowrap">Batch</th>
                    <th className="px-2.5 py-2 whitespace-nowrap">Exp</th>
                  </>
                )}
                {isColVisible('hsn') && <th className="px-2.5 py-2 whitespace-nowrap">HSN</th>}
                {isColVisible('serialNo') && <th className="px-2.5 py-2 whitespace-nowrap">Serial No</th>}
                {isColVisible('mrp') && <th className="px-2.5 py-2 whitespace-nowrap text-right">MRP</th>}
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Pur Rate</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Qty+Free</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">GST%</th>
                <th className="px-2.5 py-2 whitespace-nowrap text-right">Amount</th>
                <th className="px-2 py-2"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              {items.map((it) => {
                const lineAmt = it.qty * it.purRate * (1 + it.gstPercent / 100);
                return (
                  <tr key={it.id}>
                    <td className="px-2.5 py-2 whitespace-nowrap font-medium">
                      {it.medicineName}
                      <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {it.mfg} · {it.pack}
                      </span>
                    </td>
                    {isColVisible('batchExpiry') && (
                      <>
                        <td className="px-2.5 py-2 font-mono text-mono-sm">
                          <input
                            type="text"
                            value={it.batchNo}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, batchNo: e.target.value } : x))
                              )
                            }
                            className="w-20 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent font-mono text-mono-sm"
                          />
                        </td>
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <input
                            type="text"
                            value={it.expiry}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, expiry: e.target.value } : x))
                              )
                            }
                            className="w-16 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-body-sm"
                          />
                        </td>
                      </>
                    )}
                    {isColVisible('hsn') && <td className="px-2.5 py-2 font-mono text-mono-sm">{it.hsn}</td>}
                    {isColVisible('serialNo') && (
                      <td className="px-2.5 py-2">
                        <input
                          type="text"
                          value={it.serialNo || ''}
                          onChange={(e) =>
                            setItems((prev) =>
                              prev.map((x) => (x.id === it.id ? { ...x, serialNo: e.target.value } : x))
                            )
                          }
                          placeholder="S/N"
                          className="w-20 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-mono-sm"
                        />
                      </td>
                    )}
                    {isColVisible('mrp') && <td className="px-2.5 py-2 text-right">{it.mrp.toFixed(2)}</td>}
                    <td className="px-2.5 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={it.purRate}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, purRate: Number(e.target.value) } : x))
                          )
                        }
                        className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                      />
                    </td>
                    <td className="px-2.5 py-2 text-right whitespace-nowrap">
                      <input
                        type="number"
                        min={1}
                        value={it.qty}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x) => (x.id === it.id ? { ...x, qty: Math.max(0, Number(e.target.value)) } : x))
                          )
                        }
                        className="w-14 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                      />
                      <span className="text-light-secondary"> + {it.freeQty}</span>
                    </td>
                    <td className="px-2.5 py-2 text-right">{it.gstPercent}%</td>
                    <td className="px-2.5 py-2 text-right font-semibold">
                      {lineAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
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
            </tbody>
          </table>
        </div>
      </section>

      {/* Linked Database Sync Summary */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5">
        <span className="text-label-sm text-light-primary dark:text-dark-primary font-semibold">
          Linked ERP Posting
        </span>
        <div className="flex flex-wrap gap-3 text-body-sm font-medium tabular-nums">
          <span className="text-success dark:text-dark-secondary">Batch Stock +{summary.totalUnits}</span>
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

      {/* Voice Dictation Helper Modal */}
      <Modal open={voiceModalOpen} title="Voice Dictation Quick Entry" onClose={() => setVoiceModalOpen(false)}>
        <form onSubmit={handleVoiceParse} className="flex flex-col gap-3">
          <p className="text-body-sm text-light-on-surface-variant">
            Dictate or type a quick medicine purchase phrase to auto-parse item, quantity, and batch.
          </p>
          <input
            type="text"
            value={voiceCommand}
            onChange={(e) => setVoiceCommand(e.target.value)}
            className="px-3 py-2 rounded-md border border-light-outline-variant text-body-md bg-white dark:bg-dark-surface"
          />
          <button type="submit" className="py-2.5 rounded-md bg-light-secondary text-light-on-secondary text-label-lg">
            Parse &amp; Add to Bill
          </button>
        </form>
      </Modal>
    </LayoutShell>
  );
};
