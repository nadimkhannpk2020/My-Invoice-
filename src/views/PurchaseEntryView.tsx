import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import {
  InlineModalVoiceBar,
  VoiceItemFieldKey,
  VoiceParsedUpdate,
} from '../components/InlineModalVoiceBar';
import { ItemStockLiveStrip } from '../components/ItemStockLiveStrip';
import { BatchStockItem, DrugSchedule, FormMode, PurchaseEntryRecord, PurchaseLineItem, TaxMode } from '../types';
import { formatINR } from '../utils/formatters';
import { getFinancialYearFromDate } from '../utils/dateFyUtils';
import { parsePurchaseVoiceItems } from '../utils/voiceCommandUtils';
import { downloadPDFBlob, generatePurchasePDFBlob, shareFileNatively } from '../utils/pdfShareUtils';
import { triggerActionFeedback, triggerHaptic } from '../utils/haptics';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];
const DRUG_SCHEDULE_OPTIONS: Array<{ value: DrugSchedule; label: string }> = [
  { value: 'None', label: 'None (Do Not Print)' },
  { value: 'OTC', label: 'General / OTC' },
  { value: 'H', label: 'Schedule H' },
  { value: 'H1', label: 'Schedule H1' },
  { value: 'X', label: 'Schedule X' },
];

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

function computePurchaseLineTotals(item: PurchaseLineItem, taxMode: TaxMode) {
  const gross = Math.max(0, item.qty) * Math.max(0, item.purRate);
  const genPct = Math.min(100, Math.max(0, item.discountPercent || 0));
  const gDisc = gross * (genPct / 100);
  const afterGen = gross - gDisc;
  const splPct = Math.min(100, Math.max(0, item.specialDiscPercent || 0));
  const sDisc = splPct > 0 ? afterGen * (splPct / 100) : 0;
  const afterDisc = afterGen - sDisc;
  const rate = Math.max(0, item.gstPercent || 0);
  if (taxMode === 'incl') {
    const totalVal = afterDisc;
    const taxableVal = rate > 0 ? totalVal / (1 + rate / 100) : totalVal;
    const gstAmt = totalVal - taxableVal;
    return { gross, gDisc, sDisc, taxableVal, gstAmt, totalVal };
  }
  const taxableVal = afterDisc;
  const gstAmt = taxableVal * (rate / 100);
  const totalVal = taxableVal + gstAmt;
  return { gross, gDisc, sDisc, taxableVal, gstAmt, totalVal };
}

export const PurchaseEntryView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    availableFys,
    addCustomFy,
    workspace,
    navigate,
    selectedSupplierId,
    editingPurchaseId,
    setEditingPurchaseId,
    scannedDraft,
    setScannedDraft,
    savePurchaseEntry,
    toggleQuickColumn,
    addCustomColumn,
    removeCustomColumn,
    canCreateOrEdit,
    language,
    showToast,
  } = useApp();

  const getNextUniqueSupplierInvNo = (initials: string, entries: PurchaseEntryRecord[]): string => {
    const used = new Set(entries.map((p) => p.supplierInvNo.trim().toLowerCase()));
    let num = entries.length + 1;
    let candidate = `SUP/${initials}/${String(num).padStart(3, '0')}`;
    while (used.has(candidate.toLowerCase())) {
      num += 1;
      candidate = `SUP/${initials}/${String(num).padStart(3, '0')}`;
    }
    return candidate;
  };

  const formMode: FormMode = isPharmacy ? 'pharma' : 'general';
  const [taxMode, setTaxMode] = useState<TaxMode>('excl');
  const [supplierId, setSupplierId] = useState<string>('');
  const [purchaseNo, setPurchaseNo] = useState<string>(`PUR-${2092 + workspace.purchaseEntries.length}`);
  const [supplierInvNo, setSupplierInvNo] = useState<string>(() =>
    getNextUniqueSupplierInvNo(activeFirm.initials, workspace.purchaseEntries)
  );
  const [purchaseDate, setPurchaseDate] = useState<string>('05/12/2026');
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [entryFy, setEntryFy] = useState<string>(
    activeFy === 'ALL' ? getFinancialYearFromDate('05/12/2026') : activeFy
  );
  const [showPurColBar, setShowPurColBar] = useState<boolean>(false);
  const [supPickerOpen, setSupPickerOpen] = useState<boolean>(false);
  const [barcodeModalOpen, setBarcodeModalOpen] = useState<boolean>(false);
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [voiceModalOpen, setVoiceModalOpen] = useState<boolean>(false);
  const [customFyModalOpen, setCustomFyModalOpen] = useState<boolean>(false);
  const [customFyInput, setCustomFyInput] = useState<string>('');
  const [orderNo, setOrderNo] = useState<string>('');
  const [orderDate, setOrderDate] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');

  // Clean & Blank State: never pre-fill demo line items on a new Purchase Entry
  const [items, setItems] = useState<PurchaseLineItem[]>([]);

  // Spacious Add / Edit Item Bottom-Sheet Modal state
  const [itemModalOpen, setItemModalOpen] = useState<boolean>(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [draftItem, setDraftItem] = useState<PurchaseLineItem | null>(null);
  const [voiceHighlightFields, setVoiceHighlightFields] = useState<VoiceItemFieldKey[]>([]);
  const [customColModalOpen, setCustomColModalOpen] = useState<boolean>(false);
  const [newCustomColLabel, setNewCustomColLabel] = useState<string>('');

  const fieldCls = (key: VoiceItemFieldKey, extra = '') =>
    `${INPUT_CLS} ${extra} ${
      voiceHighlightFields.includes(key)
        ? '!border-emerald-500 !ring-2 !ring-emerald-400/70 !bg-emerald-50/70 dark:!bg-emerald-950/35 transition-all'
        : ''
    }`;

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

  // Sync firm-isolated state whenever user switches active firm (unless hydrating an edit)
  useEffect(() => {
    if (editingPurchaseId) return;
    setSupplierId('');
    setPurchaseNo(`PUR-${2092 + workspace.purchaseEntries.length}`);
    setSupplierInvNo(getNextUniqueSupplierInvNo(activeFirm.initials, workspace.purchaseEntries));
    setOrderNo('');
    setOrderDate('');
    setRemarks('');
    setItems([]);
    setItemModalOpen(false);
    setEditingItemId(null);
    setDraftItem(null);
  }, [activeFirm.id]);

  // Hydrate existing Purchase Entry when editing from Purchase Register / Reports
  useEffect(() => {
    if (!editingPurchaseId) return;
    const existing = workspace.purchaseEntries.find((p) => p.id === editingPurchaseId);
    if (!existing) return;
    setPurchaseNo(existing.purchaseNo);
    setSupplierInvNo(existing.supplierInvNo);
    setPurchaseDate(existing.date);
    setEntryFy(existing.fy || getFinancialYearFromDate(existing.date));
    setTaxMode(existing.taxMode || 'excl');
    setSupplierId(existing.supplierId);
    setOrderNo(existing.orderNo || '');
    setOrderDate(existing.orderDate || '');
    setRemarks(existing.remarks || '');
    setItems(structuredClone(existing.items));
    setItemModalOpen(false);
    setEditingItemId(null);
    setDraftItem(null);
  }, [editingPurchaseId, activeFirm.id]);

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
            specialDiscPercent: 0,
            qty: li.qty || 1,
            freeQty: li.freeQty || 0,
            gstPercent: li.gstPercent ?? matchedMed?.gstPercent ?? (isPharmacy ? 12 : 18),
            schedule: isPharmacy ? matchedMed?.schedule || 'None' : 'None',
            rackLocation: li.rackLocation || matchedMed?.rackLocation || '',
          };
        })
      );
      setScannedDraft(null);
      showToast('Verified AI scan loaded into Purchase Entry');
    }
  }, [scannedDraft]);

  const supplier = useMemo(
    () => (supplierId ? workspace.suppliers.find((s) => s.id === supplierId) || null : null),
    [workspace.suppliers, supplierId]
  );

  const purCols = workspace.columnProfiles.purchase || [];
  const customPurchaseCols = useMemo(
    () => purCols.filter((c) => c.visible && c.isCustom),
    [purCols]
  );

  const isColVisible = (colId: string) => {
    const col = purCols.find((c) => c.id === colId);
    if (col) return col.visible;
    if (colId === 'batchExpiry' || colId === 'drugSchedule') return isPharmacy;
    return true;
  };

  const summary = useMemo(() => {
    let totalUnits = 0;
    let genDiscountAmt = 0;
    let splDiscountAmt = 0;
    let taxableValue = 0;
    let totalGst = 0;
    let netTotal = 0;
    for (const it of items) {
      totalUnits += it.qty + it.freeQty;
      const line = computePurchaseLineTotals(it, taxMode);
      genDiscountAmt += line.gDisc;
      splDiscountAmt += line.sDisc;
      taxableValue += line.taxableVal;
      totalGst += line.gstAmt;
      netTotal += line.totalVal;
    }
    return { totalUnits, genDiscountAmt, splDiscountAmt, taxableValue, totalGst, netTotal };
  }, [items, taxMode]);

  const draftTotals = useMemo(
    () =>
      draftItem
        ? computePurchaseLineTotals(draftItem, taxMode)
        : { gross: 0, gDisc: 0, sDisc: 0, taxableVal: 0, gstAmt: 0, totalVal: 0 },
    [draftItem, taxMode]
  );

  const openAddItemModal = (medId?: string) => {
    const med = medId ? workspace.medicines.find((m) => m.id === medId) : undefined;
    const latestBatch = med
      ? workspace.batches.find((b) => b.medicineId === med.id)
      : undefined;
    const newId = `pli-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const nextDraft: PurchaseLineItem = med
      ? {
          id: newId,
          medicineId: med.id,
          medicineName: med.name,
          mfg: med.manufacturer,
          pack: med.pack,
          batchNo: latestBatch?.batchNo || '',
          expiry: latestBatch?.expiry || '',
          hsn: med.hsn,
          oldMrp: latestBatch?.oldMrp ?? med.oldMrp ?? 0,
          mrp: latestBatch?.mrp ?? med.mrp,
          purRate: latestBatch?.ptr ?? med.purRate,
          discountPercent: 0,
          specialDiscPercent: 0,
          qty: 0,
          freeQty: 0,
          gstPercent: latestBatch?.gstPercent ?? med.gstPercent,
          schedule: isPharmacy ? med.schedule || 'None' : 'None',
          rackLocation: latestBatch?.rackLocation || med.rackLocation || '',
          customValues: {},
        }
      : {
          id: newId,
          medicineId: `med-manual-${Date.now()}`,
          medicineName: '',
          mfg: '',
          pack: '',
          batchNo: '',
          expiry: '',
          hsn: '',
          oldMrp: 0,
          mrp: 0,
          purRate: 0,
          discountPercent: 0,
          specialDiscPercent: 0,
          qty: 0,
          freeQty: 0,
          gstPercent: isPharmacy ? 5 : 18,
          schedule: 'None',
          rackLocation: '',
          customValues: {},
        };

    setEditingItemId(null);
    setDraftItem(nextDraft);
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: PurchaseLineItem) => {
    if (!canCreateOrEdit) return;
    setEditingItemId(item.id);
    setDraftItem({
      ...structuredClone(item),
      specialDiscPercent: item.specialDiscPercent ?? 0,
      customValues: { ...(item.customValues || {}) },
    });
    setItemModalOpen(true);
  };

  const closeItemModal = () => {
    setItemModalOpen(false);
    setEditingItemId(null);
    setDraftItem(null);
  };

  const updateDraft = (patch: Partial<PurchaseLineItem>) => {
    setDraftItem((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleDraftMedicineNameChange = (rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    setDraftItem((prev) => {
      if (!prev) return prev;
      if (matched) {
        const matchedBatch = workspace.batches.find((b) => b.medicineId === matched.id);
        return {
          ...prev,
          medicineId: matched.id,
          medicineName: matched.name,
          mfg: matched.manufacturer,
          pack: matched.pack,
          batchNo: matchedBatch?.batchNo || prev.batchNo || '',
          expiry: matchedBatch?.expiry || prev.expiry || '',
          hsn: matched.hsn,
          oldMrp: matchedBatch?.oldMrp ?? matched.oldMrp ?? prev.oldMrp ?? 0,
          mrp: matchedBatch?.mrp ?? matched.mrp,
          purRate: matchedBatch?.ptr ?? matched.purRate,
          gstPercent: matchedBatch?.gstPercent ?? matched.gstPercent,
          schedule: isPharmacy ? matched.schedule : prev.schedule,
          rackLocation: prev.rackLocation || matchedBatch?.rackLocation || matched.rackLocation || '',
        };
      }
      return { ...prev, medicineName: rawName };
    });
  };

  const handleSelectBatchForPurchaseDraft = (batch: BatchStockItem) => {
    const matchedMed = workspace.medicines.find(
      (m) => m.id === batch.medicineId || m.name.toLowerCase() === batch.medicineName.toLowerCase()
    );
    updateDraft({
      medicineId: batch.medicineId || matchedMed?.id || draftItem?.medicineId || '',
      medicineName: batch.medicineName,
      mfg: batch.manufacturer || matchedMed?.manufacturer || draftItem?.mfg || '',
      pack: batch.pack || matchedMed?.pack || draftItem?.pack || '',
      batchNo: batch.batchNo || '',
      expiry: batch.expiry || '',
      hsn: batch.hsn || matchedMed?.hsn || draftItem?.hsn || '',
      mrp: batch.mrp ?? matchedMed?.mrp ?? 0,
      oldMrp: batch.oldMrp ?? matchedMed?.oldMrp ?? 0,
      purRate: batch.ptr ?? matchedMed?.purRate ?? 0,
      gstPercent: batch.gstPercent ?? matchedMed?.gstPercent ?? draftItem?.gstPercent ?? (isPharmacy ? 5 : 18),
      schedule: isPharmacy ? batch.schedule || matchedMed?.schedule || 'None' : 'None',
      rackLocation: batch.rackLocation || matchedMed?.rackLocation || draftItem?.rackLocation || '',
    });
    triggerHaptic('tap');
    showToast(`Auto-filled Batch ${batch.batchNo || 'N/A'} (${batch.avail} avail)`);
  };

  const handleInModalVoiceApply = (updates: VoiceParsedUpdate[]) => {
    if (updates.length === 0) return;
    const touchedFields: VoiceItemFieldKey[] = updates.map((u) => u.field);
    setDraftItem((prev) => {
      if (!prev) return prev;
      let next: PurchaseLineItem = { ...prev };
      for (const u of updates) {
        switch (u.field) {
          case 'name': {
            const matched = workspace.medicines.find(
              (m) => m.name.toLowerCase() === u.value.trim().toLowerCase()
            );
            if (matched) {
              next = {
                ...next,
                medicineId: matched.id,
                medicineName: matched.name,
                mfg: next.mfg || matched.manufacturer,
                pack: next.pack || matched.pack,
                hsn: next.hsn || matched.hsn,
                oldMrp: next.oldMrp || matched.oldMrp || 0,
                mrp: next.mrp || matched.mrp,
                purRate: next.purRate || matched.purRate,
                gstPercent: matched.gstPercent,
                rackLocation: next.rackLocation || matched.rackLocation || '',
              };
            } else {
              next.medicineName = u.value;
            }
            break;
          }
          case 'manufacturer':
            next.mfg = u.value;
            break;
          case 'batch':
            next.batchNo = u.value.toUpperCase();
            break;
          case 'expiry':
            next.expiry = u.value;
            break;
          case 'pack':
            next.pack = u.value;
            break;
          case 'hsn':
            next.hsn = u.value;
            break;
          case 'mrp':
            next.mrp = Math.max(0, Number(u.value) || 0);
            break;
          case 'oldMrp':
            next.oldMrp = Math.max(0, Number(u.value) || 0);
            break;
          case 'rate':
            next.purRate = Math.max(0, Number(u.value) || 0);
            break;
          case 'qty':
            next.qty = Math.max(0, Number(u.value) || 0);
            break;
          case 'freeQty':
            next.freeQty = Math.max(0, Number(u.value) || 0);
            break;
          case 'discountPercent':
            next.discountPercent = Math.min(100, Math.max(0, Number(u.value) || 0));
            break;
          case 'specialDiscountPercent':
            next.specialDiscPercent = Math.min(100, Math.max(0, Number(u.value) || 0));
            break;
          case 'gstPercent':
            next.gstPercent = Math.max(0, Number(u.value) || 0);
            break;
          case 'rackLocation':
            next.rackLocation = u.value.toUpperCase();
            break;
          case 'schedule': {
            const mapped: DrugSchedule =
              u.value === 'Sch H1'
                ? 'H1'
                : u.value === 'Sch H'
                  ? 'H'
                  : u.value === 'Sch X'
                    ? 'X'
                    : u.value === 'OTC'
                      ? 'OTC'
                      : 'None';
            next.schedule = mapped;
            break;
          }
        }
      }
      return next;
    });
    setVoiceHighlightFields(touchedFields);
    window.setTimeout(() => {
      setVoiceHighlightFields((curr) => curr.filter((k) => !touchedFields.includes(k)));
    }, 2200);
  };

  const handleSaveDraftItem = () => {
    if (!draftItem) return;
    if (!draftItem.medicineName.trim()) {
      showToast(`Please enter ${itemLabel.toLowerCase()} name`);
      return;
    }
    const cleaned: PurchaseLineItem = {
      ...draftItem,
      medicineName: draftItem.medicineName.trim(),
      mfg: draftItem.mfg.trim(),
      pack: draftItem.pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
      batchNo: draftItem.batchNo.trim(),
      expiry: draftItem.expiry.trim(),
      hsn: draftItem.hsn.trim(),
      rackLocation: draftItem.rackLocation?.trim() || '',
      discountPercent: Math.min(100, Math.max(0, draftItem.discountPercent || 0)),
      specialDiscPercent: Math.min(100, Math.max(0, draftItem.specialDiscPercent || 0)),
    };

    if (editingItemId) {
      setItems((prev) => prev.map((x) => (x.id === editingItemId ? cleaned : x)));
      showToast(`Updated ${cleaned.medicineName}`);
    } else {
      setItems((prev) => [...prev, cleaned]);
      showToast(`Added ${cleaned.medicineName}`);
    }
    closeItemModal();
  };

  const handleBarcodeLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const med = workspace.medicines.find(
      (m) =>
        m.barcode === barcodeInput.trim() ||
        m.code.toLowerCase() === barcodeInput.trim().toLowerCase()
    );
    if (med) {
      setBarcodeInput('');
      setBarcodeModalOpen(false);
      openAddItemModal(med.id);
      showToast(`Loaded ${med.name} via barcode`);
    } else {
      showToast('Barcode not found in Medicine Master — try 8901234567890');
    }
  };

  const handleVoiceApply = (transcript: string) => {
    const parsedItems = parsePurchaseVoiceItems(transcript, workspace.medicines, isPharmacy).map(
      (item) => ({ ...item, specialDiscPercent: 0 })
    );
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

  const buildPurchasePayload = (): Omit<PurchaseEntryRecord, 'id'> => {
    const cleanedItems = items.map((it, idx) => ({
      ...it,
      medicineName: it.medicineName.trim() || `${itemLabel} ${idx + 1}`,
      mfg: it.mfg.trim() || (isPharmacy ? 'Pharma Mfg' : 'General Mfg'),
      pack: it.pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
      batchNo: it.batchNo.trim(),
      expiry: it.expiry.trim(),
      rackLocation: it.rackLocation?.trim() || undefined,
      discountPercent: Math.min(100, Math.max(0, it.discountPercent || 0)),
      specialDiscPercent: Math.min(100, Math.max(0, it.specialDiscPercent || 0)),
    }));
    return {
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
      genDiscountAmt: summary.genDiscountAmt,
      splDiscountAmt: summary.splDiscountAmt,
      taxableValue: summary.taxableValue,
      gstInput: summary.totalGst,
      netTotal: summary.netTotal,
      orderNo: orderNo.trim() || undefined,
      orderDate: orderDate.trim() || undefined,
      remarks: remarks.trim() || undefined,
    };
  };

  const handleOpenPreviewOnly = () => {
    if (items.length === 0) {
      showToast('Add at least one purchase item to preview');
      return;
    }
    setPreviewOpen(true);
  };

  const handleDownloadPreviewPDF = async () => {
    try {
      const draftRecord: PurchaseEntryRecord = {
        id: editingPurchaseId || '__preview_purchase__',
        ...buildPurchasePayload(),
      };
      const blob = generatePurchasePDFBlob(activeFirm, draftRecord);
      const filename = `${(supplierInvNo || purchaseNo).replace(/[^\w-]/g, '_')}_Purchase.pdf`;
      await downloadPDFBlob(filename, blob);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast('Unable to generate Purchase PDF');
    }
  };

  const handleSharePreviewPDF = async () => {
    try {
      const draftRecord: PurchaseEntryRecord = {
        id: editingPurchaseId || '__preview_purchase__',
        ...buildPurchasePayload(),
      };
      const blob = generatePurchasePDFBlob(activeFirm, draftRecord);
      const filename = `${(supplierInvNo || purchaseNo).replace(/[^\w-]/g, '_')}_Purchase.pdf`;
      const result = await shareFileNatively(
        filename,
        blob,
        `Purchase Bill ${supplierInvNo || purchaseNo}`,
        `${activeFirm.name} · Purchase ${supplierInvNo || purchaseNo}`
      );
      showToast(result === 'shared' ? 'Shared Purchase PDF' : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Purchase PDF');
    }
  };

  const handleSavePurchase = () => {
    if (items.length === 0) {
      showToast('Add at least one purchase item');
      return;
    }
    const saved = savePurchaseEntry(buildPurchasePayload(), editingPurchaseId);
    if (!saved) return;
    setPreviewOpen(false);
    setEditingPurchaseId(null);
    navigate('batch-stock');
  };

  return (
    <LayoutShell
      title={editingPurchaseId ? 'Edit Purchase Entry' : 'Purchase Entry'}
      subtitle="Updates Batch Stock & GST Input on Save"
      backTo="dashboard"
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleOpenPreviewOnly();
            }}
            className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-white text-light-primary text-[12.5px] font-bold shadow-sm hover:bg-white/95"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              visibility
            </span>
            <span>Preview</span>
          </button>
          <span className="px-2.5 py-1 rounded-full bg-light-secondary text-light-on-secondary text-label-sm font-mono">
            {purchaseNo}
          </span>
        </div>
      }
      stickyFooter={
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Net Purchase Total
            </span>
            <span className="font-headline text-[18px] sm:text-headline-md font-bold text-light-primary dark:text-dark-primary tabular-nums truncate block">
              {formatINR(summary.netTotal)}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleOpenPreviewOnly();
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-body text-[13px] font-bold inline-flex items-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                visibility
              </span>
              <span>Preview</span>
            </button>
            {canCreateOrEdit && (
              <button
                type="button"
                onClick={(e) => {
                  triggerActionFeedback(e);
                  handleSavePurchase();
                }}
                className="min-h-[46px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-[13px] font-bold shadow-sm inline-flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  save
                </span>
                <span>{editingPurchaseId ? 'Update Stock' : 'Save & Post'}</span>
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* AI Scan / Voice / Barcode Quick Entry Bar */}
      {canCreateOrEdit && (
        <section className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => navigate('ai-scanner')}
            className="p-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container flex flex-col items-center gap-1 hover:opacity-90"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              document_scanner
            </span>
            <span className="text-label-sm font-semibold">AI Scan Bill</span>
          </button>
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            className="p-3 rounded-xl border bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:bg-light-surface-container flex flex-col items-center gap-1 transition-colors"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              mic
            </span>
            <span className="text-label-sm font-semibold">Voice Command</span>
          </button>
          <button
            type="button"
            onClick={() => setBarcodeModalOpen(true)}
            className="p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary flex flex-col items-center gap-1 hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              qr_code_scanner
            </span>
            <span className="text-label-sm font-semibold">Barcode</span>
          </button>
        </section>
      )}

      {/* Clean GST Tax Mode Selector */}
      <section
        aria-label="GST Tax Mode"
        className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant"
      >
        <div className="min-w-0">
          <p className="text-label-md font-semibold text-light-on-surface dark:text-dark-on-surface">
            GST Tax Calculation Mode
          </p>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {taxMode === 'incl'
              ? 'Purchase rates already include GST (reverse tax split)'
              : 'GST is added on top of net purchase rate'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shrink-0">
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
                className={`py-2 px-3 rounded-md text-label-sm font-body font-semibold text-center transition-colors ${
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
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-4">
        <button
          type="button"
          onClick={() => setSupPickerOpen(true)}
          className="flex items-center justify-between p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-left hover:border-light-primary transition-colors"
        >
          <div className="min-w-0">
            <span className={LABEL_CLS}>Supplier / Stockist</span>
            <p className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate mt-0.5">
              {supplier?.name || 'Select Supplier / Stockist...'}
            </p>
            {supplier ? (
              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                GSTIN: {supplier.gstin || 'URP'}
                {isPharmacy && supplier.drugLicence ? ` · DL: ${supplier.drugLicence}` : ''}
              </p>
            ) : (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tap to choose a supplier / stockist
              </p>
            )}
          </div>
          <span className="material-symbols-outlined text-light-on-surface-variant shrink-0" aria-hidden="true">
            expand_more
          </span>
        </button>

        <label className="flex flex-col gap-1.5">
          <span className={LABEL_CLS}>Supplier Invoice No</span>
          <input
            type="text"
            value={supplierInvNo}
            onChange={(e) => setSupplierInvNo(e.target.value)}
            className={`${INPUT_CLS} font-mono`}
          />
        </label>

        <div className="grid grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Purchase Date</span>
            <input
              type="text"
              value={purchaseDate}
              onChange={(e) => {
                setPurchaseDate(e.target.value);
                setEntryFy(getFinancialYearFromDate(e.target.value));
              }}
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Financial Year</span>
            <select
              value={entryFy}
              onChange={(e) => {
                if (e.target.value === '__ADD_CUSTOM_FY__') {
                  setCustomFyInput('');
                  setCustomFyModalOpen(true);
                  return;
                }
                setEntryFy(e.target.value);
              }}
              className={INPUT_CLS}
            >
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
              <option value="__ADD_CUSTOM_FY__">+ Add Custom Financial Year...</option>
            </select>
          </label>
        </div>

        {/* Optional Order Number, Order Date & Remarks */}
        <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
          <span className="text-[13px] font-semibold text-light-primary dark:text-dark-primary">
            Order Reference &amp; Remarks <span className="font-normal opacity-75">(Optional)</span>
          </span>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Order No.</span>
              <input
                type="text"
                value={orderNo}
                onChange={(e) => setOrderNo(e.target.value)}
                placeholder="e.g. PO-2026-08"
                className={`${INPUT_CLS} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Order Date</span>
              <input
                type="text"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                placeholder="DD/MM/YYYY"
                className={INPUT_CLS}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Remarks</span>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional purchase / delivery note"
              className={INPUT_CLS}
            />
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

      {/* Purchase Items List */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-body text-title-sm font-semibold">
              {isPharmacy ? `Medicine Items (${items.length})` : `Product Items (${items.length})`}
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tax Mode: <strong>{taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}</strong> · Tap any item to edit
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => openAddItemModal()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-light-secondary text-light-on-secondary text-label-md font-semibold shadow-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_circle
              </span>
              <span>Add Item</span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setNewCustomColLabel('');
                setCustomColModalOpen(true);
              }}
              className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-xl bg-light-primary text-light-on-primary text-label-sm font-body font-bold shadow-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                view_column
              </span>
              <span>+ Custom Column</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPurColBar((s) => !s)}
              className="inline-flex items-center gap-1 min-h-[40px] px-2.5 py-2 rounded-xl bg-light-secondary-container text-light-on-secondary-container text-label-sm font-body font-semibold"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_box
              </span>
              <span>Toggle Cols</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('column-manager')}
              className="min-h-[40px] px-2.5 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary text-label-sm font-body font-semibold"
            >
              Customize
            </button>
          </div>
        </div>

        {showPurColBar && (
          <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-1.5">
            <span className="text-label-sm text-light-on-surface-variant mr-1">Toggle (+/-):</span>
            {purCols
              .filter((c) => !c.mandatory)
              .map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggleQuickColumn('purchase', col.id)}
                  className={`px-2.5 py-1 rounded-full text-label-sm ${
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

        {/* Clean Readable Purchase Item Summary Cards */}
        <div className="flex flex-col gap-3">
          {items.map((it, idx) => {
            const { gstAmt, totalVal } = computePurchaseLineTotals(it, taxMode);
            const metaTags: string[] = [];
            if (it.mfg) metaTags.push(it.mfg);
            if (isColVisible('batchExpiry') && it.batchNo) metaTags.push(`Batch: ${it.batchNo}`);
            if (isColVisible('batchExpiry') && it.expiry) metaTags.push(`Exp: ${it.expiry}`);
            if (isColVisible('pack') && it.pack) metaTags.push(`Pack: ${it.pack}`);
            if (isColVisible('rackLocation') && it.rackLocation) metaTags.push(`Rack: ${it.rackLocation}`);
            if (isColVisible('hsn') && it.hsn) metaTags.push(`HSN: ${it.hsn}`);
            if (isColVisible('drugSchedule') && it.schedule && it.schedule !== 'None') {
              metaTags.push(`Sch ${it.schedule}`);
            }
            if (isColVisible('serialNo') && it.serialNo) metaTags.push(`S/N: ${it.serialNo}`);
            customPurchaseCols.forEach((cc) => {
              const val = it.customValues?.[cc.id]?.trim();
              if (val) metaTags.push(`${cc.label}: ${val}`);
            });

            return (
              <article
                key={it.id}
                className="rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary/60 transition-colors"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => openEditItemModal(it)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openEditItemModal(it);
                    }
                  }}
                  className="p-4 flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-light-primary/10 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-mono text-label-sm font-bold shrink-0">
                        {idx + 1}
                      </span>
                      <h3 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                        {it.medicineName || `Tap to enter ${itemLabel.toLowerCase()}...`}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      <span>
                        Qty: <strong className="text-light-on-surface dark:text-dark-on-surface">{it.qty}</strong>
                        {it.freeQty > 0 ? `+${it.freeQty} Free` : ''}
                      </span>
                      <span>·</span>
                      <span>
                        Rate:{' '}
                        <strong className="text-light-on-surface dark:text-dark-on-surface">
                          {formatINR(it.purRate)}
                        </strong>
                      </span>
                      {isColVisible('oldMrp') && (it.oldMrp ?? 0) > 0 && (
                        <>
                          <span>·</span>
                          <span className="line-through opacity-75">Old MRP: {formatINR(it.oldMrp || 0)}</span>
                        </>
                      )}
                      {isColVisible('mrp') && it.mrp > 0 && (
                        <>
                          <span>·</span>
                          <span>MRP: {formatINR(it.mrp)}</span>
                        </>
                      )}
                      {(it.discountPercent ?? 0) > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-light-secondary dark:text-dark-secondary font-medium">
                            Gen {it.discountPercent}%
                          </span>
                        </>
                      )}
                      {(it.specialDiscPercent ?? 0) > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-light-secondary dark:text-dark-secondary font-medium">
                            Spl {it.specialDiscPercent}%
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>GST {it.gstPercent}%</span>
                    </div>

                    {metaTags.length > 0 && (
                      <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {metaTags.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0 tabular-nums">
                    <div className="text-right">
                      <span className="block font-headline text-title-md text-light-primary dark:text-dark-primary">
                        {formatINR(totalVal)}
                      </span>
                      <span className="block text-[11px] text-light-secondary dark:text-dark-secondary">
                        GST {formatINR(gstAmt)}
                      </span>
                    </div>
                    {canCreateOrEdit && (
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditItemModal(it)}
                          className="inline-flex items-center gap-1 min-h-[34px] px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary text-label-sm font-semibold hover:opacity-90"
                        >
                          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                            edit
                          </span>
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-error dark:text-dark-error hover:bg-light-error-container/30"
                          aria-label="Remove item"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {items.length === 0 && (
            <div className="p-6 rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              No purchase items yet. Tap <strong>+ Add {itemLabel}</strong> below to open the spacious entry sheet.
            </div>
          )}
        </div>

        {/* Prominent Full-Width Bottom + Add Item Button */}
        {canCreateOrEdit && (
          <button
            type="button"
            onClick={() => openAddItemModal()}
            className="w-full min-h-[52px] py-3 px-4 rounded-xl border-2 border-dashed border-light-secondary dark:border-dark-secondary bg-light-secondary-container/30 dark:bg-dark-secondary-container/20 text-light-primary dark:text-dark-primary font-body text-label-lg font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-secondary-container/60 transition-colors"
          >
            <span
              className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary"
              aria-hidden="true"
            >
              add_circle
            </span>
            <span>+ Add {itemLabel}</span>
          </button>
        )}
      </section>

      {/* Linked Database Sync Summary */}
      <section className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-label-md text-light-primary dark:text-dark-primary font-semibold">
            Linked ERP Posting ({taxMode === 'incl' ? 'Including GST' : 'Excluding GST'})
          </span>
          <span className="text-label-md text-light-on-surface-variant tabular-nums">
            Taxable: {formatINR(summary.taxableValue)}
          </span>
        </div>
        {(summary.genDiscountAmt > 0 || summary.splDiscountAmt > 0) && (
          <div className="flex flex-wrap gap-3 text-body-sm text-light-secondary dark:text-dark-secondary tabular-nums">
            {summary.genDiscountAmt > 0 && (
              <span>General Disc: -{formatINR(summary.genDiscountAmt)}</span>
            )}
            {summary.splDiscountAmt > 0 && (
              <span>Special Disc: -{formatINR(summary.splDiscountAmt)}</span>
            )}
          </div>
        )}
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

      {/* Spacious Full-Screen / Bottom-Sheet Add / Edit Purchase Item Modal */}
      <Modal
        open={itemModalOpen && Boolean(draftItem)}
        title={editingItemId ? `Edit ${itemLabel}` : `Add ${itemLabel}`}
        subtitle={`Purchase Entry · ${taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}`}
        onClose={closeItemModal}
        fullScreenMobile
        maxWidthClass="max-w-xl"
        stickyFooter={
          draftItem && (
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 tabular-nums">
                <span className="block text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Amount
                </span>
                <span className="block font-headline text-headline-sm font-bold text-light-primary dark:text-dark-primary truncate">
                  {formatINR(draftTotals.totalVal)}
                </span>
                <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  Taxable {formatINR(draftTotals.taxableVal)} · GST {formatINR(draftTotals.gstAmt)}
                  {draftTotals.sDisc > 0 ? ` · Spl -${formatINR(draftTotals.sDisc)}` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSaveDraftItem}
                className="min-h-[50px] px-7 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-title-sm font-bold shadow-sm hover:opacity-95 shrink-0"
              >
                {editingItemId ? 'Save' : 'Add'}
              </button>
            </div>
          )
        }
      >
        {draftItem && (
          <div className="flex flex-col gap-4 pb-2">
            {/* Compact In-Modal Floating Any-Order Voice Entry Bar */}
            <InlineModalVoiceBar
              mode="purchase"
              onApplyFields={handleInModalVoiceApply}
            />

            {/* Full-Width Medicine / Product Name */}
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>{itemNameLabel} *</span>
              <input
                type="text"
                list="purchase-med-suggestions"
                value={draftItem.medicineName}
                onChange={(e) => handleDraftMedicineNameChange(e.target.value)}
                placeholder={`Type or select ${itemLabel.toLowerCase()}...`}
                className={fieldCls('name', 'font-semibold')}
              />
            </label>

            {/* Live Total Available Stock + FEFO Batch-Wise Breakdown (One-Tap Select) */}
            <ItemStockLiveStrip
              itemName={draftItem.medicineName}
              medicineId={draftItem.medicineId}
              selectedBatchNo={draftItem.batchNo}
              batches={workspace.batches}
              isPharmacy={isPharmacy}
              onSelectBatch={handleSelectBatchForPurchaseDraft}
            />

            {/* Full-Width Manufacturer / Brand */}
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Manufacturer / Brand</span>
              <input
                type="text"
                value={draftItem.mfg}
                onChange={(e) => updateDraft({ mfg: e.target.value })}
                placeholder={isPharmacy ? 'e.g. Micro Labs / Cipla' : 'e.g. Bosch / Stanley'}
                className={fieldCls('manufacturer')}
              />
            </label>

            {/* Batch No + Expiry Date */}
            {isColVisible('batchExpiry') && (
              <div className="grid grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Batch No (Optional)</span>
                  <input
                    type="text"
                    value={draftItem.batchNo}
                    onChange={(e) => updateDraft({ batchNo: e.target.value })}
                    placeholder="Optional"
                    className={fieldCls('batch', 'font-mono')}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Expiry Date (Optional)</span>
                  <input
                    type="text"
                    value={draftItem.expiry}
                    onChange={(e) => updateDraft({ expiry: e.target.value })}
                    placeholder="MM/YYYY"
                    className={fieldCls('expiry')}
                  />
                </label>
              </div>
            )}

            {/* Pack + HSN Code */}
            {(isColVisible('pack') || isColVisible('hsn')) && (
              <div className="grid grid-cols-2 gap-3.5">
                {isColVisible('pack') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Pack / Unit</span>
                    <input
                      type="text"
                      value={draftItem.pack}
                      onChange={(e) => updateDraft({ pack: e.target.value })}
                      placeholder={isPharmacy ? '1x10' : '1 Pc'}
                      className={fieldCls('pack')}
                    />
                  </label>
                )}
                {isColVisible('hsn') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>HSN Code</span>
                    <input
                      type="text"
                      value={draftItem.hsn}
                      onChange={(e) => updateDraft({ hsn: e.target.value })}
                      placeholder="HSN"
                      className={fieldCls('hsn', 'font-mono')}
                    />
                  </label>
                )}
              </div>
            )}

            {/* Old MRP (Optional) + Current MRP */}
            {(isColVisible('oldMrp') || isColVisible('mrp')) && (
              <div className={`grid ${isColVisible('oldMrp') && isColVisible('mrp') ? 'grid-cols-2' : 'grid-cols-1'} gap-3.5`}>
                {isColVisible('oldMrp') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Old MRP (₹) <span className="opacity-70 font-normal">(Opt)</span></span>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draftItem.oldMrp || ''}
                      onChange={(e) => updateDraft({ oldMrp: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="Optional"
                      className={fieldCls('oldMrp', 'tabular-nums')}
                    />
                  </label>
                )}
                {isColVisible('mrp') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>MRP (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draftItem.mrp || ''}
                      onChange={(e) => updateDraft({ mrp: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="0.00"
                      className={fieldCls('mrp', 'font-semibold tabular-nums')}
                    />
                  </label>
                )}
              </div>
            )}

            {/* Full-Width Purchase Rate */}
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                {taxMode === 'incl' ? 'Purchase Rate — Incl. GST (₹) *' : 'Purchase Rate (₹) *'}
              </span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={draftItem.purRate || ''}
                onChange={(e) => updateDraft({ purRate: Math.max(0, Number(e.target.value) || 0) })}
                placeholder="0.00"
                className={fieldCls('rate', 'font-bold tabular-nums')}
              />
            </label>

            {/* Qty + Free Qty */}
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Qty *</span>
                <input
                  type="number"
                  min={0}
                  value={draftItem.qty || ''}
                  onChange={(e) => updateDraft({ qty: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="0"
                  className={fieldCls('qty', 'font-bold tabular-nums')}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Free Qty</span>
                <input
                  type="number"
                  min={0}
                  value={draftItem.freeQty || ''}
                  onChange={(e) => updateDraft({ freeQty: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="0"
                  className={fieldCls('freeQty', 'text-light-secondary dark:text-dark-secondary tabular-nums')}
                />
              </label>
            </div>

            {/* Gen Disc % + Special Disc % (Optional, defaults blank/0) */}
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Gen Disc %</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={draftItem.discountPercent || ''}
                  onChange={(e) =>
                    updateDraft({
                      discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  placeholder="0"
                  className={fieldCls('discountPercent', 'tabular-nums')}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Special Disc % (Opt)</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={draftItem.specialDiscPercent || ''}
                  onChange={(e) =>
                    updateDraft({
                      specialDiscPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    })
                  }
                  placeholder="0"
                  className={fieldCls('specialDiscountPercent', 'tabular-nums')}
                />
              </label>
            </div>

            {/* GST % + Rack Location */}
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>GST %</span>
                <select
                  aria-label="GST Rate"
                  value={draftItem.gstPercent}
                  onChange={(e) => updateDraft({ gstPercent: Number(e.target.value) })}
                  className={fieldCls('gstPercent', 'font-semibold')}
                >
                  {GST_RATE_OPTIONS.map((rate) => (
                    <option key={rate} value={rate}>
                      {rate}%
                    </option>
                  ))}
                  {!GST_RATE_OPTIONS.includes(draftItem.gstPercent) && (
                    <option value={draftItem.gstPercent}>{draftItem.gstPercent}%</option>
                  )}
                </select>
              </label>
              {isColVisible('rackLocation') && (
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Rack Location (Opt)</span>
                  <input
                    type="text"
                    list="purchase-rack-suggestions"
                    value={draftItem.rackLocation || ''}
                    onChange={(e) => updateDraft({ rackLocation: e.target.value.toUpperCase() })}
                    placeholder="e.g. R1-A"
                    className={fieldCls('rackLocation', 'font-mono uppercase')}
                  />
                </label>
              )}
            </div>

            {/* Optional Drug Schedule & Serial No */}
            {(isColVisible('drugSchedule') || isColVisible('serialNo')) && (
              <div className="grid grid-cols-2 gap-3.5">
                {isColVisible('drugSchedule') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Drug Schedule (Opt)</span>
                    <select
                      aria-label="Drug Schedule"
                      value={draftItem.schedule || 'None'}
                      onChange={(e) => updateDraft({ schedule: e.target.value as DrugSchedule })}
                      className={fieldCls('schedule')}
                    >
                      {DRUG_SCHEDULE_OPTIONS.map((opt) => (
                        <option key={opt.label} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {isColVisible('serialNo') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Serial No</span>
                    <input
                      type="text"
                      value={draftItem.serialNo || ''}
                      onChange={(e) => updateDraft({ serialNo: e.target.value })}
                      placeholder="S/N"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </label>
                )}
              </div>
            )}

            {/* Custom Columns from Column Manager */}
            {customPurchaseCols.length > 0 && (
              <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
                <span className="text-[13px] font-semibold text-light-primary dark:text-dark-primary">
                  Custom Fields
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {customPurchaseCols.map((cc) => (
                    <label key={cc.id} className="flex flex-col gap-1.5">
                      <span className={LABEL_CLS}>{cc.label}</span>
                      <input
                        type="text"
                        value={draftItem.customValues?.[cc.id] || ''}
                        onChange={(e) =>
                          updateDraft({
                            customValues: {
                              ...(draftItem.customValues || {}),
                              [cc.id]: e.target.value,
                            },
                          })
                        }
                        placeholder={`Enter ${cc.label}`}
                        className={INPUT_CLS}
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Supplier Picker Modal */}
      <Modal
        open={supPickerOpen}
        title="Select Supplier / Stockist"
        onClose={() => setSupPickerOpen(false)}
        fullScreenMobile
      >
        <div className="flex flex-col gap-2.5">
          {workspace.suppliers.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSupplierId(s.id);
                setSupPickerOpen(false);
              }}
              className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                s.id === supplierId
                  ? 'border-2 border-light-primary dark:border-dark-primary bg-light-surface-container-low dark:bg-dark-surface-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50'
              }`}
            >
              <div className="min-w-0">
                <p className="text-title-md font-semibold truncate">{s.name}</p>
                <p className="text-body-sm text-light-on-surface-variant">
                  {s.location} · {s.termsDays}d
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">GSTIN: {s.gstin}</p>
              </div>
              <span className="font-headline text-label-lg tabular-nums shrink-0">
                {formatINR(s.currentBalance, false)}
              </span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Barcode Quick Lookup Modal */}
      <Modal
        open={barcodeModalOpen}
        title="Barcode Quick Lookup"
        onClose={() => setBarcodeModalOpen(false)}
        stickyFooter={
          <button
            type="submit"
            form="purchase-barcode-form"
            className="w-full min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-title-sm font-bold"
          >
            Lookup &amp; Add Item
          </button>
        }
      >
        <form id="purchase-barcode-form" onSubmit={handleBarcodeLookup} className="flex flex-col gap-3.5">
          <p className="text-body-sm text-light-on-surface-variant">
            Enter or scan medicine barcode / item code (e.g. <span className="font-mono">8901234567890</span> or{' '}
            <span className="font-mono">MED148</span>).
          </p>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Barcode / Item Code</span>
            <input
              type="text"
              value={barcodeInput}
              onChange={(e) => setBarcodeInput(e.target.value)}
              placeholder="8901234567890"
              className={`${INPUT_CLS} font-mono`}
            />
          </label>
        </form>
      </Modal>

      {/* Create Custom Column Manually Modal */}
      <Modal
        open={customColModalOpen}
        title="Create Custom Column Manually"
        subtitle="Define any optional column (e.g., Scheme, Box No, Remarks) — fills only when needed"
        onClose={() => setCustomColModalOpen(false)}
        stickyFooter={
          <button
            type="submit"
            form="purchase-create-custom-col-form"
            className="w-full min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
          >
            + Add Custom Column
          </button>
        }
      >
        <form
          id="purchase-create-custom-col-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newCustomColLabel.trim()) return;
            addCustomColumn('purchase', newCustomColLabel.trim());
            triggerHaptic('success');
            setNewCustomColLabel('');
            setCustomColModalOpen(false);
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Custom Column Name *</span>
            <input
              required
              type="text"
              value={newCustomColLabel}
              onChange={(e) => setNewCustomColLabel(e.target.value)}
              placeholder="e.g. Scheme, Box No, Remarks, PTR Net"
              className={INPUT_CLS}
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {['Scheme', 'Box No', 'Remarks', 'Deal / Offer', 'Challan Ref'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNewCustomColLabel(preset)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold text-light-primary dark:text-dark-primary"
              >
                + {preset}
              </button>
            ))}
          </div>
          {purCols.filter((c) => c.isCustom).length > 0 && (
            <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
              <span className="text-[12px] font-bold text-light-on-surface-variant">
                Existing Custom Purchase Columns
              </span>
              <div className="flex flex-wrap gap-2">
                {purCols
                  .filter((c) => c.isCustom)
                  .map((cc) => (
                    <span
                      key={cc.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 text-[13px] font-semibold"
                    >
                      <span>{cc.label}</span>
                      <button
                        type="button"
                        onClick={() => removeCustomColumn('purchase', cc.id)}
                        aria-label={`Remove ${cc.label}`}
                        className="text-light-error hover:opacity-80"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          close
                        </span>
                      </button>
                    </span>
                  ))}
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Add Custom Financial Year Modal */}
      <Modal
        open={customFyModalOpen}
        title="Add Custom Financial Year"
        subtitle="Example: 2028-29, 2029-30, or FY 2030-31"
        onClose={() => setCustomFyModalOpen(false)}
        stickyFooter={
          <button
            type="submit"
            form="purchase-custom-fy-form"
            className="w-full min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
          >
            Add &amp; Select Financial Year
          </button>
        }
      >
        <form
          id="purchase-custom-fy-form"
          onSubmit={(e) => {
            e.preventDefault();
            const created = addCustomFy(customFyInput);
            if (created) {
              setEntryFy(created);
              setCustomFyModalOpen(false);
              setCustomFyInput('');
            }
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Financial Year *</span>
            <input
              required
              type="text"
              value={customFyInput}
              onChange={(e) => setCustomFyInput(e.target.value)}
              placeholder="e.g. 2028-29"
              className={INPUT_CLS}
            />
          </label>
        </form>
      </Modal>

      {/* Compact Floating Multi-Item Voice Command Bar */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title="Voice Purchase Entry"
        subtitle="Speak items with batch, expiry, qty, rate & rack while viewing the form."
        placeholder='e.g. "Paracetamol 500 batch A12 expiry 08/28 qty 10 rate 45 rack R2"'
        submitLabel="Add to Purchase"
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
        guidedSteps={[
          {
            id: 'supplier',
            label: 'Supplier / Stockist',
            hint: 'Speak supplier name',
            currentValue: supplier?.name,
            onValue: (spoken) => {
              const lower = spoken.toLowerCase();
              const matched = workspace.suppliers.find(
                (s) =>
                  s.name.toLowerCase().includes(lower) ||
                  lower.includes(s.name.toLowerCase().split(' ')[0] || '')
              );
              if (matched) {
                setSupplierId(matched.id);
                showToast(`Selected supplier: ${matched.name}`);
              } else {
                showToast(`No supplier matched "${spoken}"`);
              }
            },
          },
          {
            id: 'invNo',
            label: 'Supplier Invoice No',
            hint: 'Speak bill number',
            currentValue: supplierInvNo,
            onValue: (spoken) => {
              const cleaned = spoken.replace(/\s+/g, '').toUpperCase();
              if (cleaned) {
                setSupplierInvNo(cleaned);
                showToast(`Supplier Inv No: ${cleaned}`);
              }
            },
          },
          {
            id: 'item',
            label: `Add ${itemLabel} (Name, Qty, Rate)`,
            hint: isPharmacy ? 'e.g. "Dolo 650 batch B1 qty 50 rate 22 rack R1"' : 'e.g. "Brake Pad qty 15 rate 480"',
            currentValue: `${items.length} item(s)`,
            onValue: (spoken) => {
              const parsedItems = parsePurchaseVoiceItems(spoken, workspace.medicines, isPharmacy).map(
                (item) => ({ ...item, specialDiscPercent: 0 })
              );
              if (parsedItems.length > 0) {
                setItems((prev) => [...prev, ...parsedItems]);
                showToast(`Added ${parsedItems.map((x) => `${x.qty}× ${x.medicineName}`).join(', ')}`);
              } else {
                showToast('Speak item name, qty & rate to add');
              }
            },
          },
          {
            id: 'remarks',
            label: 'Remarks (Opt)',
            hint: 'Speak optional note or Skip',
            currentValue: remarks || 'None',
            onValue: (spoken) => setRemarks(spoken.trim()),
          },
        ]}
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceApply}
      />

      {/* Strictly Read-Only Purchase Bill Preview Modal (NEVER auto-saves or modifies stock) */}
      <Modal
        open={previewOpen}
        title={`Purchase Bill Preview · ${supplierInvNo || purchaseNo}`}
        subtitle="Read-Only Preview · Stock & Purchase Register are NOT updated until you tap Save"
        onClose={() => setPreviewOpen(false)}
        fullScreenMobile
        maxWidthClass="max-w-3xl"
        stickyFooter={
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleSavePurchase();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                save
              </span>
              <span>Save &amp; Post</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleDownloadPreviewPDF();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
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
                window.print();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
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
                handleSharePreviewPDF();
              }}
              className="min-h-[46px] px-3 rounded-xl bg-[#16A34A] hover:opacity-95 text-white text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                share
              </span>
              <span>Share</span>
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-[12px] font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              visibility
            </span>
            <span>Read-Only Preview · Not Saved Yet (Tap &ldquo;Save &amp; Post&rdquo; to update stock)</span>
          </div>

          <article className="print-only-sheet bg-white text-slate-900 border-2 border-slate-300 rounded-xl p-4 sm:p-5 flex flex-col gap-4 shadow-sm">
            <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-[#1E3A8A]">
              <div className="min-w-0">
                <h3 className="font-headline text-[16px] font-bold uppercase text-[#1E3A8A] leading-tight">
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
                  PURCHASE ENTRY
                </span>
                <p className="font-mono text-[11px] font-bold mt-1">{purchaseNo}</p>
                <p className="text-[11px] text-slate-600">{purchaseDate}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[12px] bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>
                <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Supplier / Stockist</span>
                <span className="font-bold text-slate-900">{supplier?.name || 'General Supplier'}</span>
                {supplier?.gstin && <span className="block font-mono text-[10.5px] text-slate-600">GSTIN: {supplier.gstin}</span>}
              </div>
              <div className="text-right">
                <span className="text-[10.5px] font-semibold text-slate-500 uppercase block">Supplier Bill No</span>
                <span className="font-mono font-bold text-slate-900">{supplierInvNo || '—'}</span>
                <span className="block text-[10.5px] text-slate-600">FY: {entryFy} · {taxMode === 'incl' ? 'Tax Incl.' : 'Tax Excl.'}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px] tabular-nums">
                <thead>
                  <tr className="bg-[#EEF2FF] text-[#1E3A8A] border-y border-[#1E3A8A]/30">
                    <th className="py-2 px-2">#</th>
                    <th className="py-2 px-2">{itemNameLabel}</th>
                    <th className="py-2 px-2">Batch / Exp</th>
                    <th className="py-2 px-2 text-right">Qty+Free</th>
                    <th className="py-2 px-2 text-right">Pur Rate</th>
                    <th className="py-2 px-2 text-right">MRP</th>
                    <th className="py-2 px-2 text-right">GST%</th>
                    <th className="py-2 px-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((it, idx) => {
                    const calc = computePurchaseLineTotals(it, taxMode);
                    return (
                      <tr key={it.id}>
                        <td className="py-2 px-2">{idx + 1}</td>
                        <td className="py-2 px-2 font-semibold">{it.medicineName}</td>
                        <td className="py-2 px-2 font-mono text-[10.5px]">
                          {it.batchNo || '—'} {it.expiry ? `· ${it.expiry}` : ''}
                        </td>
                        <td className="py-2 px-2 text-right font-semibold">
                          {it.freeQty > 0 ? `${it.qty}+${it.freeQty}` : it.qty}
                        </td>
                        <td className="py-2 px-2 text-right">{formatINR(it.purRate)}</td>
                        <td className="py-2 px-2 text-right">{formatINR(it.mrp)}</td>
                        <td className="py-2 px-2 text-right">{it.gstPercent}%</td>
                        <td className="py-2 px-2 text-right font-bold">{formatINR(calc.totalVal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="ml-auto w-full max-w-xs text-[12px] flex flex-col gap-1 pt-2 border-t border-slate-200 tabular-nums">
              {summary.genDiscountAmt > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>General Discount</span>
                  <span>-{formatINR(summary.genDiscountAmt)}</span>
                </div>
              )}
              {summary.splDiscountAmt > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Special Discount</span>
                  <span>-{formatINR(summary.splDiscountAmt)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Taxable Value</span>
                <span className="font-semibold">{formatINR(summary.taxableValue)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Input GST Total</span>
                <span className="font-semibold">{formatINR(summary.totalGst)}</span>
              </div>
              <div className="flex justify-between font-bold text-[14px] text-[#1E3A8A] pt-1.5 border-t border-slate-300">
                <span>Net Purchase Total</span>
                <span>{formatINR(summary.netTotal)}</span>
              </div>
            </div>
          </article>
        </div>
      </Modal>
    </LayoutShell>
  );
};
