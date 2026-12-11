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
import { BatchStockItem, DrugSchedule, FormMode, InvoiceLineItem, PaymentMode, SalesInvoiceRecord, SupplyType, TaxMode } from '../types';
import { formatINR, numberToIndianWords } from '../utils/formatters';
import { getFinancialYearFromDate } from '../utils/dateFyUtils';
import { parseSalesVoiceCommand } from '../utils/voiceCommandUtils';
import { triggerActionFeedback, triggerHaptic } from '../utils/haptics';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

function computeSalesLineTotals(item: InvoiceLineItem, taxMode: TaxMode) {
  const lineBase = Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.rate) || 0);
  const genPct = Math.min(100, Math.max(0, Number(item.genDiscPercent) || 0));
  const gDisc = lineBase * (genPct / 100);
  const afterGen = lineBase - gDisc;
  const splPct = Math.min(100, Math.max(0, Number(item.splDiscPercent) || 0));
  const sDisc = splPct > 0 ? afterGen * (splPct / 100) : 0;
  const afterDisc = afterGen - sDisc;
  const gstRate = Math.max(0, Number(item.gstPercent) || 0);

  if (taxMode === 'incl') {
    const taxable = gstRate > 0 ? afterDisc / (1 + gstRate / 100) : afterDisc;
    const gstAmt = afterDisc - taxable;
    const grossAmt = afterDisc;
    return { lineBase, gDisc, sDisc, taxable, gstAmt, grossAmt };
  }
  const taxable = afterDisc;
  const gstAmt = taxable * (gstRate / 100);
  const grossAmt = taxable + gstAmt;
  return { lineBase, gDisc, sDisc, taxable, gstAmt, grossAmt };
}

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

export const SalesInvoiceView: React.FC = () => {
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
    selectedCustomerId,
    editingInvoiceId,
    setEditingInvoiceId,
    setPreviewInvoiceDraft,
    openChallanPreviewFromInvoice,
    saveSalesInvoice,
    saveChallan,
    toggleQuickColumn,
    addCustomColumn,
    addCustomer,
    canCreateOrEdit,
    language,
    showToast,
  } = useApp();

  const getNextUniqueInvoiceNo = (prefix: string, existingInvoices: SalesInvoiceRecord[]): string => {
    const used = new Set(existingInvoices.map((inv) => inv.invoiceNo.trim().toLowerCase()));
    let num = 419 + existingInvoices.length;
    let candidate = `${prefix}0${num}`;
    while (used.has(candidate.toLowerCase())) {
      num += 1;
      candidate = `${prefix}0${num}`;
    }
    return candidate;
  };

  const formMode: FormMode = isPharmacy ? 'pharma' : 'general';
  const [invoiceNo, setInvoiceNo] = useState<string>(() =>
    getNextUniqueInvoiceNo(activeFirm.invoicePrefix, workspace.salesInvoices)
  );
  const [invoiceDate, setInvoiceDate] = useState<string>('05/12/2026');
  const [invoiceFy, setInvoiceFy] = useState<string>(
    activeFy === 'ALL' ? getFinancialYearFromDate('05/12/2026') : activeFy
  );
  const [supplyType, setSupplyType] = useState<SupplyType>('intra');
  const [taxMode, setTaxMode] = useState<TaxMode>('excl');
  const [customerId, setCustomerId] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [prescriber, setPrescriber] = useState<string>('');
  const [orderNo, setOrderNo] = useState<string>('');
  const [orderDate, setOrderDate] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('Credit');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showQuickColBar, setShowQuickColBar] = useState<boolean>(false);
  const [customerModalOpen, setCustomerModalOpen] = useState<boolean>(false);
  const [newCustModalOpen, setNewCustModalOpen] = useState<boolean>(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState<boolean>(false);
  const [customFieldName, setCustomFieldName] = useState<string>('');
  const [showAddCustomCol, setShowAddCustomCol] = useState<boolean>(false);
  const [challanModalOpen, setChallanModalOpen] = useState<boolean>(false);
  const [challanVehicle, setChallanVehicle] = useState<string>('');
  const [challanReceiver, setChallanReceiver] = useState<string>('');
  const [challanDate, setChallanDate] = useState<string>('05/12/2026');
  const [challanNoInput, setChallanNoInput] = useState<string>('');
  const [confirmNewInvoiceOpen, setConfirmNewInvoiceOpen] = useState<boolean>(false);
  const [customFyModalOpen, setCustomFyModalOpen] = useState<boolean>(false);
  const [customFyInput, setCustomFyInput] = useState<string>('');
  // Optional Freight / Transport Charges (Without GST by default; optional +GST auto-max-slab toggle)
  const [freightInput, setFreightInput] = useState<string>('');
  const [freightGstEnabled, setFreightGstEnabled] = useState<boolean>(false);
  const [freightGstOverride, setFreightGstOverride] = useState<number | null>(null);
  // Optional non-mandatory Print / QR / Terms toggles (independent of Bank Details)
  const [showPaymentQr, setShowPaymentQr] = useState<boolean>(
    Boolean(activeFirm.defaultShowPaymentQr)
  );
  const [showDigitalInvoiceQr, setShowDigitalInvoiceQr] = useState<boolean>(
    Boolean(activeFirm.defaultShowDigitalInvoiceQr)
  );
  const [showTermsAndConditions, setShowTermsAndConditions] = useState<boolean>(
    Boolean(activeFirm.defaultShowTermsOnInvoice)
  );

  // Clean & Blank State: never pre-fill demo line items on a new Sales Invoice
  const [items, setItems] = useState<InvoiceLineItem[]>([]);
  const [itemModalDraft, setItemModalDraft] = useState<InvoiceLineItem | null>(null);
  const [itemModalMode, setItemModalMode] = useState<'add' | 'edit'>('add');
  const [voiceHighlightFields, setVoiceHighlightFields] = useState<VoiceItemFieldKey[]>([]);

  const fieldCls = (key: VoiceItemFieldKey, extra = '') =>
    `${INPUT_CLS} ${extra} ${
      voiceHighlightFields.includes(key)
        ? '!border-emerald-500 !ring-2 !ring-emerald-400/70 !bg-emerald-50/70 dark:!bg-emerald-950/35 transition-all'
        : ''
    }`;

  // Sync firm-isolated state whenever user switches active firm (unless hydrating an edit)
  useEffect(() => {
    if (editingInvoiceId) return;
    setInvoiceNo(getNextUniqueInvoiceNo(activeFirm.invoicePrefix, workspace.salesInvoices));
    setCustomerId('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPrescriber('');
    setOrderNo('');
    setOrderDate('');
    setRemarks('');
    setFreightInput('');
    setFreightGstEnabled(false);
    setFreightGstOverride(null);
    setShowPaymentQr(Boolean(activeFirm.defaultShowPaymentQr));
    setShowDigitalInvoiceQr(Boolean(activeFirm.defaultShowDigitalInvoiceQr));
    setShowTermsAndConditions(Boolean(activeFirm.defaultShowTermsOnInvoice));
    setItems([]);
    setItemModalDraft(null);
  }, [activeFirm.id]);

  // Hydrate existing Sales Invoice when editing from Sales Register / Reports
  useEffect(() => {
    if (!editingInvoiceId) return;
    const existing = workspace.salesInvoices.find((inv) => inv.id === editingInvoiceId);
    if (!existing) return;
    setInvoiceNo(existing.invoiceNo);
    setInvoiceDate(existing.date);
    setInvoiceFy(existing.fy || getFinancialYearFromDate(existing.date));
    setSupplyType(existing.supplyType);
    setTaxMode(existing.taxMode);
    setCustomerId(existing.customerId);
    setCustomerPhone(existing.customerPhone || '');
    setCustomerEmail(existing.customerEmail || '');
    setPrescriber(existing.prescriber || '');
    setOrderNo(existing.orderNo || '');
    setOrderDate(existing.orderDate || '');
    setRemarks(existing.remarks || '');
    setPaymentMode(existing.paymentMode);
    setFreightInput(existing.freightCharges ? String(existing.freightCharges) : '');
    setFreightGstEnabled(Boolean(existing.freightGstEnabled));
    setFreightGstOverride(
      existing.freightGstEnabled && existing.freightGstPercent !== undefined
        ? existing.freightGstPercent
        : null
    );
    setShowPaymentQr(
      existing.showPaymentQr !== undefined
        ? existing.showPaymentQr
        : Boolean(activeFirm.defaultShowPaymentQr)
    );
    setShowDigitalInvoiceQr(
      existing.showDigitalInvoiceQr !== undefined
        ? existing.showDigitalInvoiceQr
        : Boolean(activeFirm.defaultShowDigitalInvoiceQr)
    );
    setShowTermsAndConditions(
      existing.showTermsAndConditions !== undefined
        ? existing.showTermsAndConditions
        : Boolean(activeFirm.defaultShowTermsOnInvoice)
    );
    setItems(structuredClone(existing.items));
    setItemModalDraft(null);
  }, [editingInvoiceId, activeFirm.id]);

  // New Party quick form state
  const [newCustName, setNewCustName] = useState('');
  const [newCustArea, setNewCustArea] = useState('');
  const [newCustGstin, setNewCustGstin] = useState('');
  const [newCustDl, setNewCustDl] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustDisc, setNewCustDisc] = useState(0);

  const selectedCustomer = useMemo(
    () => (customerId ? workspace.customers.find((c) => c.id === customerId) || null : null),
    [workspace.customers, customerId]
  );

  const activeColumns = workspace.columnProfiles[formMode] || [];
  const isColVisible = (colId: string) => {
    const col = activeColumns.find((c) => c.id === colId);
    if (col) return col.visible;
    if (colId === 'batchExpiry') return isPharmacy;
    return true;
  };
  const customColumns = activeColumns.filter((c) => c.isCustom && c.visible);

  const matchingMedicines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return workspace.medicines
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.genericSalt.toLowerCase().includes(q) ||
          m.code.toLowerCase().includes(q) ||
          m.barcode.includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, workspace.medicines]);

  const getAvailForBatch = (medicineId: string, batchNo?: string) => {
    const matching = workspace.batches.filter(
      (b) => b.medicineId === medicineId && (!batchNo || b.batchNo === batchNo)
    );
    if (matching.length > 0) return matching[0].avail;
    const anyBatch = workspace.batches.find((b) => b.medicineId === medicineId);
    return anyBatch?.avail ?? 0;
  };

  // Screen-only rack/shelf lookup across Batch Stock, Medicine Master & Purchase Entries (NEVER printed on invoice/PDF)
  const getRackForMedicine = (medicineId: string, batchNo?: string, itemName?: string): string => {
    const cleanName = (itemName || '').trim().toLowerCase();
    const cleanBatch = (batchNo || '').trim().toLowerCase();

    const matchesBatchItem = (b: BatchStockItem) =>
      (Boolean(medicineId) && b.medicineId === medicineId) ||
      (Boolean(cleanName) && b.medicineName.trim().toLowerCase() === cleanName);

    // 1. Exact Batch-Wise Stock match (with batchNo first, then any batch for the item)
    if (cleanBatch) {
      const exactBatch = workspace.batches.find(
        (b) =>
          matchesBatchItem(b) &&
          b.batchNo.trim().toLowerCase() === cleanBatch &&
          Boolean(b.rackLocation?.trim())
      );
      if (exactBatch?.rackLocation?.trim()) return exactBatch.rackLocation.trim();
    }
    const anyBatch = workspace.batches.find(
      (b) => matchesBatchItem(b) && Boolean(b.rackLocation?.trim())
    );
    if (anyBatch?.rackLocation?.trim()) return anyBatch.rackLocation.trim();

    // 2. Medicine / Item Master lookup (by ID or name)
    const med = workspace.medicines.find(
      (m) =>
        (Boolean(medicineId) && m.id === medicineId) ||
        (Boolean(cleanName) && m.name.trim().toLowerCase() === cleanName)
    );
    if (med?.rackLocation?.trim()) return med.rackLocation.trim();

    // 3. Purchase Entry history fallback (most recent purchase line with saved rack)
    if (cleanName || medicineId) {
      for (const pur of workspace.purchaseEntries) {
        if (cleanBatch) {
          const exactPurItem = pur.items.find(
            (pi) =>
              ((Boolean(medicineId) && pi.medicineId === medicineId) ||
                (Boolean(cleanName) && pi.medicineName.trim().toLowerCase() === cleanName)) &&
              (pi.batchNo || '').trim().toLowerCase() === cleanBatch &&
              Boolean(pi.rackLocation?.trim())
          );
          if (exactPurItem?.rackLocation?.trim()) return exactPurItem.rackLocation.trim();
        }
        const anyPurItem = pur.items.find(
          (pi) =>
            ((Boolean(medicineId) && pi.medicineId === medicineId) ||
              (Boolean(cleanName) && pi.medicineName.trim().toLowerCase() === cleanName)) &&
            Boolean(pi.rackLocation?.trim())
        );
        if (anyPurItem?.rackLocation?.trim()) return anyPurItem.rackLocation.trim();
      }
    }

    // 4. Prefix/partial name match in Batch Stock or Medicine Master when typing >= 3 chars
    if (cleanName.length >= 3) {
      const partialBatch = workspace.batches.find(
        (b) => b.medicineName.trim().toLowerCase().includes(cleanName) && Boolean(b.rackLocation?.trim())
      );
      if (partialBatch?.rackLocation?.trim()) return partialBatch.rackLocation.trim();
      const partialMed = workspace.medicines.find(
        (m) => m.name.trim().toLowerCase().includes(cleanName) && Boolean(m.rackLocation?.trim())
      );
      if (partialMed?.rackLocation?.trim()) return partialMed.rackLocation.trim();
    }

    return '';
  };

  const openAddItemModal = (medId?: string, manualName?: string) => {
    const med = medId ? workspace.medicines.find((m) => m.id === medId) : undefined;
    if (med) {
      const fefoBatch = workspace.batches
        .filter((b) => b.medicineId === med.id && b.avail > 0)
        .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0];

      const draft: InvoiceLineItem = {
        id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        medicineId: med.id,
        medicineName: med.name,
        code: med.code,
        mfg: med.manufacturer,
        pack: med.pack,
        batchNo: isPharmacy ? fefoBatch?.batchNo || '' : '',
        expiry: isPharmacy ? fefoBatch?.expiry || '' : '',
        hsn: med.hsn,
        oldMrp: fefoBatch?.oldMrp ?? med.oldMrp,
        mrp: fefoBatch?.mrp ?? med.mrp,
        qty: 0,
        freeQty: 0,
        rate: fefoBatch?.saleRate ?? med.saleRate,
        genDiscPercent: 0,
        splDiscPercent: 0,
        gstPercent: fefoBatch?.gstPercent ?? med.gstPercent,
        schedule: isPharmacy ? med.schedule || 'None' : 'None',
      };
      setItemModalMode('add');
      setItemModalDraft(draft);
      setSearchQuery('');
      return;
    }

    const cleanName = (manualName ?? searchQuery).trim();
    const draft: InvoiceLineItem = {
      id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      medicineId: `manual-${Date.now()}`,
      medicineName: cleanName,
      code: '',
      mfg: '',
      pack: '',
      batchNo: '',
      expiry: '',
      hsn: '',
      oldMrp: 0,
      mrp: 0,
      qty: 0,
      freeQty: 0,
      rate: 0,
      genDiscPercent: 0,
      splDiscPercent: 0,
      gstPercent: isPharmacy ? 5 : 18,
      schedule: 'None',
    };
    setItemModalMode('add');
    setItemModalDraft(draft);
    setSearchQuery('');
  };

  const openEditItemModal = (item: InvoiceLineItem) => {
    if (!canCreateOrEdit) return;
    setItemModalMode('edit');
    setItemModalDraft(structuredClone(item));
  };

  const updateDraftItem = (patch: Partial<InvoiceLineItem>) => {
    setItemModalDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const handleDraftNameChange = (rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    if (matched) {
      const fefoBatch = workspace.batches
        .filter((b) => b.medicineId === matched.id && b.avail > 0)
        .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0];
      updateDraftItem({
        medicineId: matched.id,
        medicineName: matched.name,
        code: matched.code,
        mfg: matched.manufacturer,
        pack: matched.pack,
        batchNo: isPharmacy ? fefoBatch?.batchNo || '' : '',
        expiry: isPharmacy ? fefoBatch?.expiry || '' : '',
        hsn: matched.hsn,
        oldMrp: fefoBatch?.oldMrp ?? matched.oldMrp,
        mrp: fefoBatch?.mrp ?? matched.mrp,
        rate: fefoBatch?.saleRate ?? matched.saleRate,
        gstPercent: fefoBatch?.gstPercent ?? matched.gstPercent,
        schedule: isPharmacy ? matched.schedule || 'None' : 'None',
      });
    } else {
      updateDraftItem({ medicineName: rawName });
    }
  };

  const handleSelectBatchForDraft = (batch: BatchStockItem) => {
    const matchedMed = workspace.medicines.find(
      (m) => m.id === batch.medicineId || m.name.toLowerCase() === batch.medicineName.toLowerCase()
    );
    updateDraftItem({
      medicineId: batch.medicineId || matchedMed?.id || itemModalDraft?.medicineId || '',
      medicineName: batch.medicineName,
      mfg: batch.manufacturer || matchedMed?.manufacturer || itemModalDraft?.mfg || '',
      pack: batch.pack || matchedMed?.pack || itemModalDraft?.pack || '',
      batchNo: batch.batchNo || '',
      expiry: batch.expiry || '',
      hsn: batch.hsn || matchedMed?.hsn || itemModalDraft?.hsn || '',
      mrp: batch.mrp ?? matchedMed?.mrp ?? 0,
      oldMrp: batch.oldMrp ?? matchedMed?.oldMrp ?? 0,
      rate: batch.saleRate ?? matchedMed?.saleRate ?? batch.mrp ?? 0,
      gstPercent: batch.gstPercent ?? matchedMed?.gstPercent ?? itemModalDraft?.gstPercent ?? (isPharmacy ? 5 : 18),
      schedule: isPharmacy ? batch.schedule || matchedMed?.schedule || 'None' : 'None',
    });
    triggerHaptic('tap');
    const batchRack = batch.rackLocation?.trim() || matchedMed?.rackLocation?.trim() || '';
    showToast(
      `Auto-filled Batch ${batch.batchNo || 'N/A'} (${batch.avail} avail${batchRack ? ` · Rack: ${batchRack}` : ''})`
    );
  };

  const handleInModalVoiceApply = (updates: VoiceParsedUpdate[]) => {
    if (updates.length === 0) return;
    const touchedFields: VoiceItemFieldKey[] = updates.map((u) => u.field);
    setItemModalDraft((prev) => {
      if (!prev) return prev;
      let next: InvoiceLineItem = { ...prev };
      for (const u of updates) {
        switch (u.field) {
          case 'name': {
            const matched = workspace.medicines.find(
              (m) => m.name.toLowerCase() === u.value.trim().toLowerCase()
            );
            if (matched) {
              const fefoBatch = workspace.batches
                .filter((b) => b.medicineId === matched.id && b.avail > 0)
                .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0];
              next = {
                ...next,
                medicineId: matched.id,
                medicineName: matched.name,
                code: matched.code,
                mfg: next.mfg || matched.manufacturer,
                pack: next.pack || matched.pack,
                batchNo: next.batchNo || (isPharmacy ? fefoBatch?.batchNo || '' : ''),
                expiry: next.expiry || (isPharmacy ? fefoBatch?.expiry || '' : ''),
                hsn: next.hsn || matched.hsn,
                oldMrp: matched.oldMrp,
                mrp: next.mrp || matched.mrp,
                rate: next.rate || matched.saleRate,
                gstPercent: matched.gstPercent,
                schedule: isPharmacy ? matched.schedule || 'None' : 'None',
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
          case 'rate':
            next.rate = Math.max(0, Number(u.value) || 0);
            break;
          case 'qty':
            next.qty = Math.max(0, Number(u.value) || 0);
            break;
          case 'freeQty':
            next.freeQty = Math.max(0, Number(u.value) || 0);
            break;
          case 'discountPercent':
            next.genDiscPercent = Math.min(100, Math.max(0, Number(u.value) || 0));
            break;
          case 'specialDiscountPercent':
            next.splDiscPercent = Math.min(100, Math.max(0, Number(u.value) || 0));
            break;
          case 'gstPercent':
            next.gstPercent = Math.max(0, Number(u.value) || 0);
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

  const handleCommitItemModal = () => {
    if (!itemModalDraft) return;
    if (!itemModalDraft.medicineName.trim()) {
      showToast(`Please enter ${itemNameLabel}`);
      return;
    }
    const cleanItem: InvoiceLineItem = {
      ...itemModalDraft,
      medicineName: itemModalDraft.medicineName.trim(),
      qty: Math.max(0, Number(itemModalDraft.qty) || 0),
      freeQty: Math.max(0, Number(itemModalDraft.freeQty) || 0),
      rate: Math.max(0, Number(itemModalDraft.rate) || 0),
      mrp: Math.max(0, Number(itemModalDraft.mrp) || 0),
      genDiscPercent: Math.min(100, Math.max(0, Number(itemModalDraft.genDiscPercent) || 0)),
      splDiscPercent: Math.min(100, Math.max(0, Number(itemModalDraft.splDiscPercent) || 0)),
    };
    if (itemModalMode === 'add') {
      setItems((prev) => [...prev, cleanItem]);
    } else {
      setItems((prev) => prev.map((it) => (it.id === cleanItem.id ? cleanItem : it)));
    }
    setItemModalDraft(null);
  };

  const removeLineItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const totals = useMemo(() => {
    let grossAmount = 0;
    let genDiscountAmt = 0;
    let splDiscountAmt = 0;
    let taxableValue = 0;
    let itemsGst = 0;
    let totalQty = 0;
    let totalFree = 0;
    let maxItemGstPercent = 0;

    for (const item of items) {
      totalQty += item.qty;
      totalFree += item.freeQty;
      const calc = computeSalesLineTotals(item, taxMode);
      grossAmount += calc.lineBase;
      genDiscountAmt += calc.gDisc;
      splDiscountAmt += calc.sDisc;
      taxableValue += calc.taxable;
      itemsGst += calc.gstAmt;
      const itemGstRate = Math.max(0, Number(item.gstPercent) || 0);
      if (itemGstRate > maxItemGstPercent) maxItemGstPercent = itemGstRate;
    }

    const freightCharges = Math.max(0, parseFloat(freightInput) || 0);
    const effectiveFreightGstPercent = freightGstEnabled
      ? freightGstOverride !== null
        ? freightGstOverride
        : maxItemGstPercent
      : 0;
    const freightGstAmt =
      freightCharges > 0 && freightGstEnabled && effectiveFreightGstPercent > 0
        ? freightCharges * (effectiveFreightGstPercent / 100)
        : 0;

    const totalGst = itemsGst + freightGstAmt;
    const rawTotal = taxableValue + itemsGst + freightCharges + freightGstAmt;
    const roundedTotal = Math.round(rawTotal);
    const roundOff = Number((roundedTotal - rawTotal).toFixed(2));
    const cgstAmt = supplyType === 'intra' ? totalGst / 2 : 0;
    const sgstAmt = supplyType === 'intra' ? totalGst / 2 : 0;
    const igstAmt = supplyType === 'inter' ? totalGst : 0;

    return {
      grossAmount,
      genDiscountAmt,
      splDiscountAmt,
      taxableValue,
      itemsGst,
      freightCharges,
      maxItemGstPercent,
      effectiveFreightGstPercent,
      freightGstAmt,
      totalGst,
      cgstAmt,
      sgstAmt,
      igstAmt,
      roundOff,
      grandTotal: roundedTotal,
      totalQty,
      totalFree,
    };
  }, [items, supplyType, taxMode, freightInput, freightGstEnabled, freightGstOverride]);

  const buildInvoicePayload = () => ({
    invoiceNo,
    date: invoiceDate,
    fy: invoiceFy || getFinancialYearFromDate(invoiceDate),
    formMode,
    supplyType,
    taxMode,
    customerId: selectedCustomer?.id || 'cust-walkin',
    customerName: selectedCustomer?.name || 'Cash Customer',
    customerGstin: selectedCustomer?.gstin || 'URP',
    customerDl: isPharmacy ? selectedCustomer?.drugLicence || '' : '',
    customerPhone: customerPhone.trim() || undefined,
    customerEmail: customerEmail.trim() || undefined,
    prescriber: prescriber.trim() || '',
    orderNo: orderNo.trim() || undefined,
    orderDate: orderDate.trim() || undefined,
    remarks: remarks.trim() || undefined,
    paymentMode,
    items: items.map((it, idx) => ({
      ...it,
      medicineName: it.medicineName.trim() || `${itemLabel} ${idx + 1}`,
    })),
    grossAmount: totals.grossAmount,
    genDiscountAmt: totals.genDiscountAmt,
    splDiscountAmt: totals.splDiscountAmt,
    taxableValue: totals.taxableValue,
    cgstAmt: totals.cgstAmt,
    sgstAmt: totals.sgstAmt,
    igstAmt: totals.igstAmt,
    freightCharges: totals.freightCharges > 0 ? totals.freightCharges : undefined,
    freightGstEnabled: totals.freightCharges > 0 && freightGstEnabled ? true : undefined,
    freightGstPercent:
      totals.freightCharges > 0 && freightGstEnabled ? totals.effectiveFreightGstPercent : undefined,
    freightGstAmt: totals.freightGstAmt > 0 ? totals.freightGstAmt : undefined,
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
    showPaymentQr,
    showDigitalInvoiceQr,
    showTermsAndConditions,
  });

  const handleVoiceBillingApply = (transcript: string) => {
    const parsed = parseSalesVoiceCommand(
      transcript,
      workspace.customers,
      workspace.medicines,
      workspace.batches,
      isPharmacy,
      0
    );

    if (parsed.matchedCustomer) {
      setCustomerId(parsed.matchedCustomer.id);
      setCustomerPhone(parsed.matchedCustomer.phone || '');
      setCustomerEmail(parsed.matchedCustomer.email || '');
    }

    if (parsed.items.length > 0) {
      setItems((prev) => [...prev, ...parsed.items]);
    }

    setVoiceModalOpen(false);
    if (parsed.matchedCustomer && parsed.items.length > 0) {
      showToast(`Selected ${parsed.matchedCustomer.name} & added ${parsed.items.length} item(s)`);
    } else if (parsed.items.length > 0) {
      showToast(`Voice added ${parsed.items.length} item(s) to invoice`);
    } else if (parsed.matchedCustomer) {
      showToast(`Selected customer ${parsed.matchedCustomer.name}`);
    } else {
      showToast('No matching customer or items detected from speech');
    }
  };

  const handlePreviewOnly = () => {
    if (items.length === 0) {
      showToast('Add at least one item to preview');
      return;
    }
    const draftInvoice: SalesInvoiceRecord = {
      id: editingInvoiceId || '__preview_draft__',
      ...buildInvoicePayload(),
    };
    setPreviewInvoiceDraft(draftInvoice);
    navigate('invoice-print-preview');
  };

  const handleSaveOnly = () => {
    if (items.length === 0) {
      showToast('Add at least one item before saving');
      return;
    }
    const saved = saveSalesInvoice(buildInvoicePayload(), editingInvoiceId);
    if (!saved) return;
    setEditingInvoiceId(saved.id);
  };

  const resetSalesInvoiceForm = () => {
    setEditingInvoiceId(null);
    setInvoiceNo(getNextUniqueInvoiceNo(activeFirm.invoicePrefix, workspace.salesInvoices));
    setCustomerId('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPrescriber('');
    setOrderNo('');
    setOrderDate('');
    setRemarks('');
    setFreightInput('');
    setFreightGstEnabled(false);
    setFreightGstOverride(null);
    setShowPaymentQr(Boolean(activeFirm.defaultShowPaymentQr));
    setShowDigitalInvoiceQr(Boolean(activeFirm.defaultShowDigitalInvoiceQr));
    setShowTermsAndConditions(Boolean(activeFirm.defaultShowTermsOnInvoice));
    setItems([]);
    setItemModalDraft(null);
    setConfirmNewInvoiceOpen(false);
    showToast('Started a new Sales Invoice');
  };

  const handleRequestNewInvoice = () => {
    if (items.length > 0) {
      setConfirmNewInvoiceOpen(true);
      return;
    }
    resetSalesInvoiceForm();
  };

  const openChallanGenerator = () => {
    if (items.length === 0) {
      showToast('Add at least one item to generate a Delivery Challan');
      return;
    }
    setChallanReceiver(selectedCustomer?.name || 'Cash Customer');
    setChallanDate(invoiceDate);
    setChallanNoInput(`DC-2026-${String(88 + workspace.challans.length + 1).padStart(3, '0')}`);
    setChallanModalOpen(true);
  };

  const buildDraftInvoiceForChallan = (): SalesInvoiceRecord => ({
    id: editingInvoiceId || '__preview_draft__',
    ...buildInvoicePayload(),
  });

  const handlePreviewChallanOnly = () => {
    openChallanPreviewFromInvoice(buildDraftInvoiceForChallan(), {
      challanNo: challanNoInput,
      date: challanDate,
      vehicleNo: challanVehicle,
      receiverName: challanReceiver,
    });
    setChallanModalOpen(false);
  };

  const handleConfirmGenerateChallan = (e: React.FormEvent) => {
    e.preventDefault();
    const draftInv = buildDraftInvoiceForChallan();
    saveChallan({
      id: '',
      challanNo:
        challanNoInput.trim() ||
        `DC-2026-${String(88 + workspace.challans.length + 1).padStart(3, '0')}`,
      date: challanDate.trim() || draftInv.date,
      vehicleNo: challanVehicle.trim() || 'Transport',
      receiverName: challanReceiver.trim() || draftInv.customerName,
      status: 'In Transit',
      sourceInvoiceNo: draftInv.invoiceNo,
      items: draftInv.items.map((it, idx) => ({
        id: `dci-${Date.now()}-${idx}`,
        name: it.medicineName,
        batchNo: it.batchNo || '',
        pack: it.pack || '1x10',
        qty: Math.max(1, it.qty + (it.freeQty || 0)),
        status: 'In Transit',
      })),
    });
    setChallanModalOpen(false);
    navigate('billing-docs', { docHubTab: 'challan' });
  };

  return (
    <LayoutShell
      title={editingInvoiceId ? 'Edit Sales Invoice' : 'Sales Invoice'}
      subtitle={`${activeFirm.name} · ${invoiceFy}${isPharmacy && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}`}
      backTo="dashboard"
      prominentBack
      headerRight={
        <div className="flex items-center gap-1.5">
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleRequestNewInvoice();
              }}
              className="inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-white text-light-primary text-[12.5px] font-bold shadow-sm hover:bg-white/95 shrink-0"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                add
              </span>
              <span>New</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('column-manager')}
            aria-label="Column Manager"
            className="inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg bg-light-primary-container text-light-on-primary text-[12px] font-semibold border border-white/15 shrink-0"
          >
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              view_column
            </span>
            <span className="hidden sm:inline">Cols</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="flex items-center gap-1.5 sm:gap-2 w-full">
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                openChallanGenerator();
              }}
              className="flex-[1.25] min-w-0 min-h-[46px] px-2 sm:px-3 py-2 rounded-xl bg-[#0F766E] text-white font-body text-[11.5px] sm:text-[13px] font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 shadow-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-[18px] sm:text-[19px] shrink-0" aria-hidden="true">
                local_shipping
              </span>
              <span className="truncate">Delivery Challan</span>
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handlePreviewOnly();
            }}
            className="flex-1 min-w-0 min-h-[46px] inline-flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-2 sm:px-3 rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-body text-[12px] sm:text-[13px] font-bold"
          >
            <span className="material-symbols-outlined text-[18px] sm:text-[19px] shrink-0" aria-hidden="true">
              visibility
            </span>
            <span className="truncate">Preview</span>
          </button>
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handleSaveOnly();
              }}
              className="flex-1 min-w-0 min-h-[46px] inline-flex items-center justify-center gap-1 sm:gap-1.5 py-2 px-2 sm:px-3 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-[12px] sm:text-[13px] font-bold shadow-sm"
            >
              <span className="material-symbols-outlined text-[18px] sm:text-[19px] shrink-0" aria-hidden="true">
                save
              </span>
              <span className="truncate">{editingInvoiceId ? 'Update' : 'Save'}</span>
            </button>
          )}
        </div>
      }
    >
      {/* Billing Docs & Voice Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Need Quote, Challan, CN/DN or Letter Pad?
        </span>
        <div className="flex items-center gap-2">
          {canCreateOrEdit && (
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-sm font-semibold hover:opacity-90"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                mic
              </span>
              <span>Voice Bill</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('billing-docs')}
            className="text-label-sm text-light-primary dark:text-dark-primary font-semibold underline shrink-0"
          >
            Billing Docs
          </button>
        </div>
      </div>

      {/* Metadata + Buyer 2-Column Split on Desktop */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Invoice Metadata Card */}
        <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Invoice No</span>
            <input
              type="text"
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
          </label>

          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Invoice Date</span>
              <input
                type="text"
                value={invoiceDate}
                onChange={(e) => {
                  setInvoiceDate(e.target.value);
                  setInvoiceFy(getFinancialYearFromDate(e.target.value));
                }}
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Financial Year</span>
              <select
                value={invoiceFy}
                onChange={(e) => {
                  if (e.target.value === '__ADD_CUSTOM_FY__') {
                    setCustomFyInput('');
                    setCustomFyModalOpen(true);
                    return;
                  }
                  setInvoiceFy(e.target.value);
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>GST Supply Type</span>
              <select
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as SupplyType)}
                className={INPUT_CLS}
              >
                <option value="intra">Intra-State (CGST+SGST)</option>
                <option value="inter">Inter-State (IGST)</option>
              </select>
            </label>
            <div className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Tax Mode</span>
              <div className="grid grid-cols-2 p-1 rounded-xl min-h-[50px] bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => setTaxMode('excl')}
                  className={`py-2 rounded-lg text-label-md font-body font-semibold ${
                    taxMode === 'excl'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  Excl. GST
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('incl')}
                  className={`py-2 rounded-lg text-label-md font-body font-semibold ${
                    taxMode === 'incl'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  Incl. GST
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Customer / Buyer Details */}
        <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <span className="font-body text-label-md font-semibold text-light-primary dark:text-dark-primary">
              {isPharmacy
                ? 'Buyer / Pharmacy Details'
                : 'Customer / Party Details'}
            </span>
            <button
              type="button"
              onClick={() => setNewCustModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-label-sm text-light-secondary dark:text-dark-secondary font-body font-semibold hover:bg-light-secondary-container/40"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                person_add
              </span>
              <span>New Party</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCustomerModalOpen(true)}
            className="flex items-center justify-between gap-2 p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-left hover:border-light-primary transition-colors min-h-[64px]"
          >
            <div className="min-w-0">
              <p className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                {selectedCustomer?.name || (isPharmacy ? 'Select Buyer / Pharmacy...' : 'Select Customer / Party...')}
              </p>
              {selectedCustomer ? (
                <>
                  <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    GSTIN: {selectedCustomer.gstin || 'URP'}
                    {isPharmacy && selectedCustomer.drugLicence ? ` · DL: ${selectedCustomer.drugLicence}` : ''}
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    {selectedCustomer.area} · Bal: {formatINR(selectedCustomer.currentBalance ?? 0, false)} Dr
                  </p>
                </>
              ) : (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Tap to choose a saved party or add a new one
                </p>
              )}
            </div>
            <span className="material-symbols-outlined text-light-on-surface-variant shrink-0" aria-hidden="true">
              expand_more
            </span>
          </button>

          {/* Optional Customer Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                Phone Number <span className="opacity-70 font-normal">(Optional)</span>
              </span>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                Email <span className="opacity-70 font-normal">(Optional)</span>
              </span>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="party@example.com"
                className={INPUT_CLS}
              />
            </label>
          </div>

          {isPharmacy && (
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                Prescribed By / Doctor Name <span className="opacity-70 font-normal">(Optional · Printed only if filled)</span>
              </span>
              <input
                type="text"
                value={prescriber}
                onChange={(e) => setPrescriber(e.target.value)}
                placeholder="Optional — leave blank to omit from Print & PDF"
                className={INPUT_CLS}
              />
            </label>
          )}
        </section>
      </div>

      {/* Dynamic Item Search & Hybrid Manual Add */}
      <datalist id="sales-med-suggestions">
        {workspace.medicines.map((m) => {
          const rack = getRackForMedicine(m.id);
          return (
            <option key={m.id} value={m.name}>
              {m.manufacturer} · {m.pack} · ₹{m.saleRate}
              {rack ? ` · Rack: ${rack}` : ''}
            </option>
          );
        })}
      </datalist>

      <section className="relative flex flex-col gap-1.5">
        <label htmlFor="item-search-input" className={LABEL_CLS}>
          {itemNameLabel} (Search or Tap + Add Item)
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <span
              className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-title-md"
              aria-hidden="true"
            >
              search
            </span>
            <input
              id="item-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  e.preventDefault();
                  if (matchingMedicines.length > 0) {
                    openAddItemModal(matchingMedicines[0].id);
                  } else {
                    openAddItemModal(undefined, searchQuery.trim());
                  }
                }
              }}
              placeholder={
                isPharmacy
                  ? 'Search medicine or type any new item name...'
                  : 'Search product or type any new item manually...'
              }
              className="w-full min-h-[50px] pl-10 pr-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-[15px]"
            />
          </div>
          {canCreateOrEdit && (
            <>
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                title="Speak customer & items to add"
                className="inline-flex items-center justify-center gap-1 min-h-[50px] px-3.5 rounded-xl border border-light-primary/40 bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary font-body text-label-md shrink-0 hover:bg-light-surface-container"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  mic
                </span>
                <span className="hidden sm:inline">Voice</span>
              </button>
              <button
                type="button"
                onClick={() => openAddItemModal(undefined, searchQuery.trim())}
                className="inline-flex items-center justify-center gap-1 min-h-[50px] px-4 rounded-xl bg-light-secondary text-light-on-secondary font-body text-label-md shrink-0 font-semibold"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add
                </span>
                <span>Add Item</span>
              </button>
            </>
          )}
        </div>

        {(matchingMedicines.length > 0 || searchQuery.trim().length > 0) && (
          <div className="mt-1 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-lg divide-y divide-light-outline-variant dark:divide-dark-outline-variant z-20 overflow-hidden">
            {matchingMedicines.map((m) => {
              const rack = getRackForMedicine(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => openAddItemModal(m.id)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-body-md font-semibold truncate">{m.name}</p>
                      {rack && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-light-secondary-container/80 text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-mono text-[11px] font-bold shrink-0">
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                            shelves
                          </span>
                          <span>Rack: {rack}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {m.manufacturer} · {m.pack} · Avail: {getAvailForBatch(m.id)}
                    </p>
                  </div>
                  <span className="font-mono text-mono-sm font-semibold text-light-primary dark:text-dark-primary tabular-nums shrink-0">
                    {formatINR(m.saleRate)}
                  </span>
                </button>
              );
            })}
            {searchQuery.trim().length > 0 && (
              <button
                type="button"
                onClick={() => openAddItemModal(undefined, searchQuery.trim())}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left bg-light-secondary-container/30 hover:bg-light-secondary-container/60 text-light-primary dark:text-dark-primary"
              >
                <span className="text-body-md font-semibold">
                  + Add &quot;{searchQuery.trim()}&quot; as Manual Item
                </span>
                <span className="text-label-sm text-light-secondary dark:text-dark-secondary">Open Form</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Horizontally Scrollable Dynamic Invoice Table */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-body text-label-md text-light-on-surface dark:text-dark-on-surface">
            {isPharmacy ? `Medicine Items (${items.length})` : `Product Items (${items.length})`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowQuickColBar((s) => !s)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-label-sm font-body"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_box
              </span>
              <span>+ Add Column</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('column-manager')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary text-label-sm font-body"
            >
              Customize
            </button>
          </div>
        </div>

        {/* Inline Quick Column (+/-) Toggle Bar */}
        {showQuickColBar && (
          <div className="p-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center gap-1.5">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
              Toggle (+/-):
            </span>
            {activeColumns
              .filter((c) => !c.mandatory)
              .map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => toggleQuickColumn(formMode, col.id)}
                  className={`px-2 py-0.5 rounded-full text-label-sm transition-colors ${
                    col.visible
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  {col.visible ? '−' : '+'} {col.label}
                </button>
              ))}
            {showAddCustomCol ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={customFieldName}
                  onChange={(e) => setCustomFieldName(e.target.value)}
                  placeholder="Field name"
                  className="px-2 py-0.5 rounded border border-light-outline-variant text-label-sm w-28 bg-white dark:bg-dark-surface"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customFieldName.trim()) {
                      addCustomColumn(formMode, customFieldName.trim());
                      setCustomFieldName('');
                      setShowAddCustomCol(false);
                    }
                  }}
                  className="px-2 py-0.5 rounded bg-light-secondary text-white text-label-sm"
                >
                  Add
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddCustomCol(true)}
                className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-dashed border-light-secondary text-light-secondary dark:text-dark-secondary text-label-sm"
              >
                + Custom Field
              </button>
            )}
          </div>
        )}

        {/* Clean Summary Cards — Tap any card or Edit to open spacious Add/Edit Item Modal */}
        <div className="flex flex-col gap-3">
          {items.map((item, idx) => {
            const avail = getAvailForBatch(item.medicineId, item.batchNo);
            const rack = getRackForMedicine(item.medicineId, item.batchNo, item.medicineName);
            const { gstAmt, grossAmt } = computeSalesLineTotals(item, taxMode);

            const metaTags: string[] = [];
            if (isColVisible('batchExpiry') && item.batchNo) metaTags.push(`Batch: ${item.batchNo}`);
            if (isColVisible('batchExpiry') && item.expiry) metaTags.push(`Exp: ${item.expiry}`);
            if (isColVisible('pack') && item.pack) metaTags.push(`Pack: ${item.pack}`);
            if (isColVisible('hsn') && item.hsn) metaTags.push(`HSN: ${item.hsn}`);
            if (isColVisible('mfg') && item.mfg) metaTags.push(item.mfg);
            if (isColVisible('code') && item.code) metaTags.push(`#${item.code}`);
            if (isPharmacy && item.schedule && item.schedule !== 'None') {
              metaTags.push(`Sch ${item.schedule}`);
            }
            customColumns.forEach((cc) => {
              const v = item.customValues?.[cc.id];
              if (v) metaTags.push(`${cc.label}: ${v}`);
            });

            return (
              <article
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => openEditItemModal(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openEditItemModal(item);
                  }
                }}
                className="p-4 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low hover:border-light-primary dark:hover:border-dark-primary transition-colors cursor-pointer flex items-start justify-between gap-3"
              >
                <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-light-primary/10 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-mono text-label-sm font-bold shrink-0">
                      {idx + 1}
                    </span>
                    <h3 className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {item.medicineName || `Tap to enter ${itemLabel.toLowerCase()}...`}
                    </h3>
                    <span className="text-[11px] text-success dark:text-dark-secondary font-medium shrink-0">
                      · Avail {avail}
                    </span>
                    {rack && (
                      <span
                        title="Screen-only picking guide — not printed on invoice or PDF"
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-light-secondary-container/80 text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-mono text-[11px] font-bold shrink-0"
                      >
                        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                          shelves
                        </span>
                        <span>Rack: {rack}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    <span>
                      Qty: <strong className="text-light-on-surface dark:text-dark-on-surface">{item.qty}</strong>
                      {isColVisible('freeQty') && item.freeQty > 0 ? `+${item.freeQty} Free` : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Rate: <strong className="text-light-on-surface dark:text-dark-on-surface">{formatINR(item.rate)}</strong>
                    </span>
                    {isColVisible('mrp') && item.mrp > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>MRP: {formatINR(item.mrp)}</span>
                      </>
                    )}
                    {isColVisible('gst') && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>GST {item.gstPercent}%</span>
                      </>
                    )}
                    {item.genDiscPercent > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-light-secondary dark:text-dark-secondary">
                          Gen Disc {item.genDiscPercent}%
                        </span>
                      </>
                    )}
                    {item.splDiscPercent > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-light-secondary dark:text-dark-secondary">
                          Spl Disc {item.splDiscPercent}%
                        </span>
                      </>
                    )}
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
                      {formatINR(grossAmt)}
                    </span>
                    <span className="block text-[11px] text-light-secondary dark:text-dark-secondary">
                      GST {formatINR(gstAmt)}
                    </span>
                  </div>
                  {canCreateOrEdit && (
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditItemModal(item)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary text-label-sm font-semibold hover:opacity-90"
                      >
                        <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                          edit
                        </span>
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLineItem(item.id)}
                        aria-label="Remove item"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-light-error dark:text-dark-error hover:bg-light-error-container/30"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}

          {items.length === 0 && (
            <div className="p-6 rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-center text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {canCreateOrEdit ? (
                <>
                  Search a {itemLabel.toLowerCase()} above or tap <strong>+ Add Item</strong> below to open the item entry sheet.
                </>
              ) : (
                <>No line items in this invoice (View-Only Mode).</>
              )}
            </div>
          )}
        </div>

        {canCreateOrEdit && (
          <button
            type="button"
            onClick={() => openAddItemModal()}
            className="w-full min-h-[52px] py-3 px-4 rounded-xl border-2 border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-lg font-semibold inline-flex items-center justify-center gap-2 hover:bg-light-secondary-container/30 transition-colors"
          >
            <span className="material-symbols-outlined text-title-lg text-light-secondary" aria-hidden="true">
              add_circle
            </span>
            <span>+ Add {itemLabel} Item</span>
          </button>
        )}
      </section>

      {/* Optional Remarks / Order Reference Section */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-label-md font-semibold text-light-primary dark:text-dark-primary">
            Remarks / Order Reference <span className="text-[12px] font-normal text-light-on-surface-variant">(Optional)</span>
          </span>
          <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Printed on invoice only if filled
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Order No.</span>
            <input
              type="text"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
              placeholder="e.g. PO-2026-104"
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
          <span className={LABEL_CLS}>Remarks / Specific Note</span>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Urgent dispatch / Cold chain"
            className={INPUT_CLS}
          />
        </label>
      </section>

      {/* Optional Invoice Print, QR Codes & Terms Controls (Non-Mandatory) */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-body text-label-md font-semibold text-light-primary dark:text-dark-primary">
            Optional QR Codes &amp; Terms on Print / PDF
          </span>
          <span className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            All options below are optional
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 cursor-pointer">
            <input
              type="checkbox"
              checked={showPaymentQr}
              onChange={(e) => setShowPaymentQr(e.target.checked)}
              className="w-5 h-5 mt-0.5 rounded accent-light-primary shrink-0"
            />
            <span className="text-[12.5px] leading-snug">
              <strong className="block text-light-on-surface dark:text-dark-on-surface">
                Show Payment QR Code on Invoice
              </strong>
              <span className="text-[11px] text-light-on-surface-variant">
                {activeFirm.paymentQrDataUrl
                  ? 'Footer QR · Independent of Bank Details'
                  : 'Upload QR in Edit Business Profile'}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 cursor-pointer">
            <input
              type="checkbox"
              checked={showDigitalInvoiceQr}
              onChange={(e) => setShowDigitalInvoiceQr(e.target.checked)}
              className="w-5 h-5 mt-0.5 rounded accent-light-primary shrink-0"
            />
            <span className="text-[12.5px] leading-snug">
              <strong className="block text-light-on-surface dark:text-dark-on-surface">
                Show Digital Invoice QR Code
              </strong>
              <span className="text-[11px] text-light-on-surface-variant">
                Top-Right Header · Scannable receipt link
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 cursor-pointer">
            <input
              type="checkbox"
              checked={showTermsAndConditions}
              onChange={(e) => setShowTermsAndConditions(e.target.checked)}
              className="w-5 h-5 mt-0.5 rounded accent-light-primary shrink-0"
            />
            <span className="text-[12.5px] leading-snug">
              <strong className="block text-light-on-surface dark:text-dark-on-surface">
                Show Terms &amp; Conditions
              </strong>
              <span className="text-[11px] text-light-on-surface-variant">
                {activeFirm.termsAndConditions?.trim()
                  ? 'Prints firm terms in invoice footer'
                  : 'Add terms in Edit Business Profile'}
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* Live Discount & GST Calculation Summary */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex items-center justify-between pb-2 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <h2 className="font-body text-title-md text-light-primary dark:text-dark-primary">
            Tax &amp; Discount Summary
          </h2>
          <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
            Qty: {totals.totalQty} · Free: {totals.totalFree}
          </span>
        </div>

        <div className="flex flex-col gap-1.5 text-body-sm tabular-nums">
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Base Amount</span>
            <span className="font-medium">{formatINR(totals.grossAmount)}</span>
          </div>
          {totals.genDiscountAmt > 0 && (
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">General Discount</span>
              <span className="text-light-error dark:text-dark-error">- {formatINR(totals.genDiscountAmt)}</span>
            </div>
          )}
          {totals.splDiscountAmt > 0 && (
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Special Discount</span>
              <span className="text-light-error dark:text-dark-error">- {formatINR(totals.splDiscountAmt)}</span>
            </div>
          )}
          <div className="flex justify-between font-medium pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <span>Net Taxable Value</span>
            <span>{formatINR(totals.taxableValue)}</span>
          </div>
          {supplyType === 'intra' ? (
            <>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">CGST</span>
                <span>{formatINR(totals.cgstAmt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">SGST</span>
                <span>{formatINR(totals.sgstAmt)}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">IGST</span>
              <span>{formatINR(totals.igstAmt)}</span>
            </div>
          )}

          {/* Optional Freight / Transport Charges (After GST, Before Grand Total) */}
          <div className="my-1.5 p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                Freight / Transport Charges (₹) <span className="font-normal opacity-70">(Optional)</span>
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[12px] font-bold text-light-primary dark:text-dark-primary select-none">
                <input
                  type="checkbox"
                  checked={freightGstEnabled}
                  onChange={(e) => {
                    triggerHaptic('tap');
                    setFreightGstEnabled(e.target.checked);
                    if (!e.target.checked) setFreightGstOverride(null);
                  }}
                  className="w-4 h-4 rounded accent-light-primary"
                />
                <span>+ GST {freightGstEnabled ? `(${totals.effectiveFreightGstPercent}%)` : ''}</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="number"
                step="0.01"
                min={0}
                value={freightInput}
                onChange={(e) => setFreightInput(e.target.value)}
                placeholder="0.00 (Leave blank to omit from Print/PDF)"
                className="flex-1 min-w-[160px] min-h-[46px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[15px] font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary/35"
              />
              {freightGstEnabled && (
                <select
                  aria-label="Freight GST Slab"
                  value={totals.effectiveFreightGstPercent}
                  onChange={(e) => setFreightGstOverride(Number(e.target.value))}
                  className="min-h-[46px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px] font-bold text-light-primary dark:text-dark-primary"
                >
                  {GST_RATE_OPTIONS.map((slab) => (
                    <option key={slab} value={slab}>
                      GST {slab}%{slab === totals.maxItemGstPercent ? ' (Auto Max)' : ''}
                    </option>
                  ))}
                  {!GST_RATE_OPTIONS.includes(totals.effectiveFreightGstPercent) && (
                    <option value={totals.effectiveFreightGstPercent}>
                      GST {totals.effectiveFreightGstPercent}%
                    </option>
                  )}
                </select>
              )}
            </div>
            {totals.freightCharges > 0 && (
              <div className="flex items-center justify-between text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span>
                  {freightGstEnabled
                    ? `Freight ${formatINR(totals.freightCharges)} + GST (${totals.effectiveFreightGstPercent}%): ${formatINR(totals.freightGstAmt)}`
                    : 'Added directly to Grand Total (Without GST)'}
                </span>
                <span className="font-bold text-light-primary dark:text-dark-primary">
                  + {formatINR(totals.freightCharges + totals.freightGstAmt)}
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-between">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Round Off</span>
            <span>
              {totals.roundOff >= 0 ? '+ ' : ''}
              {formatINR(totals.roundOff)}
            </span>
          </div>
        </div>

        <div className="pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Grand Total
            </span>
            <span className="block text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
              {numberToIndianWords(totals.grandTotal)}
            </span>
          </div>
          <span className="font-headline text-headline-lg text-light-primary dark:text-dark-primary tabular-nums shrink-0">
            {formatINR(totals.grandTotal)}
          </span>
        </div>

        {/* Payment Mode Chips */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {(['Credit', 'UPI', 'Cash', 'NEFT'] as PaymentMode[]).map((pm) => {
            const active = paymentMode === pm;
            return (
              <button
                key={pm}
                type="button"
                onClick={() => setPaymentMode(pm)}
                className={`px-3 py-1 rounded-full text-label-sm transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                    : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {pm}
              </button>
            );
          })}
        </div>
      </section>

      {/* Spacious Full-Screen / Bottom-Sheet Add / Edit Item Modal */}
      {(() => {
        const draft = itemModalDraft;
        const draftCalc = draft ? computeSalesLineTotals(draft, taxMode) : null;
        const draftHasCustomGst = draft ? !GST_RATE_OPTIONS.includes(draft.gstPercent) : false;
        const draftAvail = draft ? getAvailForBatch(draft.medicineId, draft.batchNo) : 0;
        const draftRack = draft
          ? getRackForMedicine(draft.medicineId, draft.batchNo, draft.medicineName)
          : '';

        return (
          <Modal
            open={Boolean(draft)}
            title={itemModalMode === 'add' ? `Add ${itemLabel}` : `Edit ${itemLabel}`}
            subtitle={
              draft
                ? `Avail Stock: ${draftAvail}${draftRack ? ` · Rack: ${draftRack}` : ''} · ${
                    taxMode === 'incl' ? 'Including GST' : 'Excluding GST'
                  }`
                : undefined
            }
            onClose={() => setItemModalDraft(null)}
            fullScreenMobile
            maxWidthClass="max-w-xl"
            stickyFooter={
              draft && draftCalc ? (
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0 tabular-nums">
                    <span className="block text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Amount
                    </span>
                    <span className="block font-headline text-headline-sm text-light-primary dark:text-dark-primary leading-tight">
                      {formatINR(draftCalc.grossAmt)}
                    </span>
                    <span className="block text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      Taxable {formatINR(draftCalc.taxable)} · GST {formatINR(draftCalc.gstAmt)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCommitItemModal}
                    className="min-h-[52px] px-8 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-[15px] font-bold shadow-sm hover:opacity-95 shrink-0"
                  >
                    {itemModalMode === 'add' ? 'Add' : 'Save'}
                  </button>
                </div>
              ) : undefined
            }
          >
            {draft && (
              <div className="flex flex-col gap-4 pb-2">
                {/* Compact In-Modal Floating Any-Order Voice Entry Bar */}
                <InlineModalVoiceBar
                  mode="sales"
                  onApplyFields={handleInModalVoiceApply}
                />

                {/* Full-Width Medicine / Product Name */}
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>{itemNameLabel} *</span>
                  <input
                    type="text"
                    list="sales-med-suggestions"
                    value={draft.medicineName}
                    onChange={(e) => handleDraftNameChange(e.target.value)}
                    placeholder={`Type or select ${itemLabel.toLowerCase()}...`}
                    className={fieldCls('name', 'font-medium')}
                  />
                </label>

                {/* Live Total Available Stock + Live Rack Badge + FEFO Batch-Wise Breakdown (One-Tap Select) */}
                <ItemStockLiveStrip
                  itemName={draft.medicineName}
                  medicineId={draft.medicineId}
                  selectedBatchNo={draft.batchNo}
                  rackNumber={draftRack}
                  batches={workspace.batches}
                  isPharmacy={isPharmacy}
                  onSelectBatch={handleSelectBatchForDraft}
                />

                {/* Batch No + Expiry Date */}
                {isColVisible('batchExpiry') && (
                  <div className="grid grid-cols-2 gap-3.5">
                    <label className="flex flex-col gap-1.5">
                      <span className={LABEL_CLS}>Batch No</span>
                      <input
                        type="text"
                        value={draft.batchNo}
                        onChange={(e) => updateDraftItem({ batchNo: e.target.value })}
                        placeholder="e.g. DL4821"
                        className={fieldCls('batch', 'font-mono')}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={LABEL_CLS}>Expiry Date</span>
                      <input
                        type="text"
                        value={draft.expiry}
                        onChange={(e) => updateDraftItem({ expiry: e.target.value })}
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
                          value={draft.pack}
                          onChange={(e) => updateDraftItem({ pack: e.target.value })}
                          placeholder={isPharmacy ? '1x10' : '1 Pc'}
                          className={fieldCls('pack')}
                        />
                      </label>
                    )}
                    {isColVisible('hsn') && (
                      <label className="flex flex-col gap-1.5">
                        <span className={LABEL_CLS}>HSN / SAC Code</span>
                        <input
                          type="text"
                          value={draft.hsn}
                          onChange={(e) => updateDraftItem({ hsn: e.target.value })}
                          placeholder="30049099"
                          className={fieldCls('hsn', 'font-mono')}
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Code + Mfg / Brand */}
                {(isColVisible('code') || isColVisible('mfg')) && (
                  <div className="grid grid-cols-2 gap-3.5">
                    {isColVisible('code') && (
                      <label className="flex flex-col gap-1.5">
                        <span className={LABEL_CLS}>Item Code</span>
                        <input
                          type="text"
                          value={draft.code}
                          onChange={(e) => updateDraftItem({ code: e.target.value })}
                          className={`${INPUT_CLS} font-mono`}
                        />
                      </label>
                    )}
                    {isColVisible('mfg') && (
                      <label className="flex flex-col gap-1.5">
                        <span className={LABEL_CLS}>Mfg / Brand</span>
                        <input
                          type="text"
                          value={draft.mfg}
                          onChange={(e) => updateDraftItem({ mfg: e.target.value })}
                          placeholder="Manufacturer"
                          className={fieldCls('manufacturer')}
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Full-Width MRP, Old MRP & Selling Rate */}
                {isColVisible('mrp') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>MRP (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draft.mrp || ''}
                      onChange={(e) => updateDraftItem({ mrp: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="0.00"
                      className={fieldCls('mrp', 'font-medium tabular-nums')}
                    />
                  </label>
                )}

                {isColVisible('oldMrp') && (
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Old MRP (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={draft.oldMrp || ''}
                      onChange={(e) => updateDraftItem({ oldMrp: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="0.00"
                      className={`${INPUT_CLS} tabular-nums`}
                    />
                  </label>
                )}

                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>
                    {taxMode === 'incl' ? 'Selling Rate — Incl. GST (₹) *' : 'Selling Rate (₹) *'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={draft.rate || ''}
                    onChange={(e) => updateDraftItem({ rate: Math.max(0, Number(e.target.value) || 0) })}
                    placeholder="0.00"
                    className={fieldCls('rate', 'font-semibold tabular-nums')}
                  />
                </label>

                {/* Qty + Free Qty */}
                <div className="grid grid-cols-2 gap-3.5">
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Quantity *</span>
                    <input
                      type="number"
                      min={0}
                      value={draft.qty || ''}
                      onChange={(e) => updateDraftItem({ qty: Math.max(0, Number(e.target.value) || 0) })}
                      placeholder="0"
                      className={fieldCls('qty', 'font-semibold tabular-nums')}
                    />
                  </label>
                  {isColVisible('freeQty') && (
                    <label className="flex flex-col gap-1.5">
                      <span className={LABEL_CLS}>Free Qty</span>
                      <input
                        type="number"
                        min={0}
                        value={draft.freeQty || ''}
                        onChange={(e) => updateDraftItem({ freeQty: Math.max(0, Number(e.target.value) || 0) })}
                        placeholder="0"
                        className={fieldCls('freeQty', 'text-light-secondary dark:text-dark-secondary tabular-nums')}
                      />
                    </label>
                  )}
                </div>

                {/* Gen Disc % + Special Disc % (Default 0 / blank — manual only) */}
                <div className="grid grid-cols-2 gap-3.5">
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>Gen Disc %</span>
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={draft.genDiscPercent || ''}
                      onChange={(e) =>
                        updateDraftItem({
                          genDiscPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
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
                      value={draft.splDiscPercent || ''}
                      onChange={(e) =>
                        updateDraftItem({
                          splDiscPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      placeholder="0"
                      className={fieldCls('specialDiscountPercent', 'tabular-nums')}
                    />
                  </label>
                </div>

                {/* GST % + Drug Schedule (if pharmacy) */}
                <div className={`grid gap-3.5 ${isPharmacy ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <label className="flex flex-col gap-1.5">
                    <span className={LABEL_CLS}>GST %</span>
                    <select
                      aria-label="GST Rate"
                      value={draft.gstPercent}
                      onChange={(e) => updateDraftItem({ gstPercent: Number(e.target.value) })}
                      className={fieldCls('gstPercent', 'font-medium')}
                    >
                      {GST_RATE_OPTIONS.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate}%
                        </option>
                      ))}
                      {draftHasCustomGst && <option value={draft.gstPercent}>{draft.gstPercent}%</option>}
                    </select>
                  </label>
                  {isPharmacy && (
                    <label className="flex flex-col gap-1.5">
                      <span className={LABEL_CLS}>Drug Schedule</span>
                      <select
                        value={draft.schedule || 'None'}
                        onChange={(e) =>
                          updateDraftItem({ schedule: e.target.value as InvoiceLineItem['schedule'] })
                        }
                        className={fieldCls('schedule')}
                      >
                        <option value="None">General / None</option>
                        <option value="OTC">General / OTC</option>
                        <option value="H">Schedule H</option>
                        <option value="H1">Schedule H1</option>
                        <option value="X">Schedule X</option>
                      </select>
                    </label>
                  )}
                </div>

                {/* Dynamic Custom Columns from Column Manager */}
                {customColumns.length > 0 && (
                  <div className="grid grid-cols-2 gap-3.5 pt-1">
                    {customColumns.map((cc) => (
                      <label key={cc.id} className="flex flex-col gap-1.5">
                        <span className="text-[13px] font-semibold text-light-secondary dark:text-dark-secondary">
                          {cc.label}
                        </span>
                        <input
                          type="text"
                          value={draft.customValues?.[cc.id] || ''}
                          onChange={(e) =>
                            updateDraftItem({
                              customValues: { ...(draft.customValues || {}), [cc.id]: e.target.value },
                            })
                          }
                          placeholder={cc.label}
                          className={INPUT_CLS}
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Modal>
        );
      })()}

      {/* Select Customer Modal */}
      <Modal
        open={customerModalOpen}
        title={isPharmacy ? 'Select Buyer / Pharmacy' : 'Select Customer / Party'}
        onClose={() => setCustomerModalOpen(false)}
      >
        <div className="flex flex-col gap-2.5">
          {workspace.customers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCustomerId(c.id);
                setCustomerPhone(c.phone || '');
                setCustomerEmail(c.email || '');
                setCustomerModalOpen(false);
              }}
              className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2 ${
                c.id === customerId
                  ? 'border-light-primary bg-light-surface-container-low dark:bg-dark-surface-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <div>
                <p className="text-title-md font-semibold">{c.name}</p>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {c.area} · {c.category}
                </p>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">
                  GSTIN: {c.gstin}
                  {c.phone ? ` · ${c.phone}` : ''}
                </p>
              </div>
              <span className="font-headline text-label-lg text-light-primary dark:text-dark-primary tabular-nums">
                {formatINR(c.currentBalance, false)}
              </span>
            </button>
          ))}
        </div>
      </Modal>

      {/* Add New Party Modal */}
      <Modal
        open={newCustModalOpen}
        title={isPharmacy ? 'Add New Party / Pharmacy' : 'Add New Customer / Party'}
        onClose={() => setNewCustModalOpen(false)}
        fullScreenMobile
        stickyFooter={
          <button
            type="submit"
            form="quick-new-party-form"
            className="w-full min-h-[52px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
          >
            Create &amp; Select Party
          </button>
        }
      >
        <form
          id="quick-new-party-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newCustName.trim()) return;
            const created = addCustomer({
              name: newCustName.trim(),
              area: newCustArea.trim() || 'Mumbai',
              category: isPharmacy ? 'Retail Pharmacy' : 'Wholesale',
              gstin: newCustGstin.trim().toUpperCase() || 'URP',
              drugLicence: isPharmacy ? newCustDl.trim().toUpperCase() : '',
              phone: newCustPhone.trim() || undefined,
              email: newCustEmail.trim() || undefined,
              specialDisc: newCustDisc,
              creditLimit: 100000,
              openingBalance: 0,
              status: 'Active',
            });
            setCustomerId(created.id);
            setCustomerPhone(created.phone || '');
            setCustomerEmail(created.email || '');
            setNewCustModalOpen(false);
            setNewCustName('');
            setNewCustPhone('');
            setNewCustEmail('');
            setNewCustDl('');
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>
              {isPharmacy ? 'Pharmacy / Party Name *' : 'Customer / Party Name *'}
            </span>
            <input
              required
              type="text"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Area / City</span>
            <input
              type="text"
              value={newCustArea}
              onChange={(e) => setNewCustArea(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Phone (Optional)</span>
              <input
                type="tel"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Email (Optional)</span>
              <input
                type="email"
                value={newCustEmail}
                onChange={(e) => setNewCustEmail(e.target.value)}
                placeholder="party@example.com"
                className={INPUT_CLS}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>GSTIN</span>
              <input
                type="text"
                value={newCustGstin}
                onChange={(e) => setNewCustGstin(e.target.value)}
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Special Disc %</span>
              <input
                type="number"
                min={0}
                value={newCustDisc || ''}
                onChange={(e) => setNewCustDisc(Number(e.target.value) || 0)}
                placeholder="0"
                className={`${INPUT_CLS} tabular-nums`}
              />
            </label>
          </div>
          {isPharmacy && (
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Drug Licence</span>
              <input
                type="text"
                value={newCustDl}
                onChange={(e) => setNewCustDl(e.target.value)}
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
          )}
        </form>
      </Modal>

      {/* Generate Delivery Challan Directly from Tax Invoice Modal */}
      <Modal
        open={challanModalOpen}
        title="Delivery Challan from Invoice"
        onClose={() => setChallanModalOpen(false)}
        stickyFooter={
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={(e) => {
                triggerActionFeedback(e);
                handlePreviewChallanOnly();
              }}
              className="w-full min-h-[50px] rounded-xl bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[14px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                visibility
              </span>
              <span>Preview Only</span>
            </button>
            <button
              type="submit"
              form="gen-challan-from-inv-form"
              className="w-full min-h-[50px] rounded-xl bg-light-secondary text-light-on-secondary text-[14px] font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                save
              </span>
              <span>Save Challan</span>
            </button>
          </div>
        }
      >
        <form id="gen-challan-from-inv-form" onSubmit={handleConfirmGenerateChallan} className="flex flex-col gap-4">
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Copies all <strong>{items.length}</strong> line item(s) from <strong className="font-mono">{invoiceNo}</strong> into a Delivery Challan. Preview is strictly read-only and does not auto-save your Sales Invoice.
          </p>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Challan No</span>
              <input
                required
                type="text"
                value={challanNoInput}
                onChange={(e) => setChallanNoInput(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Dispatch Date</span>
              <input
                required
                type="text"
                value={challanDate}
                onChange={(e) => setChallanDate(e.target.value)}
                className={INPUT_CLS}
              />
            </label>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Vehicle / Transport Number *</span>
            <input
              required
              type="text"
              value={challanVehicle}
              onChange={(e) => setChallanVehicle(e.target.value)}
              placeholder="e.g. MH-04-DK-4412"
              className={`${INPUT_CLS} font-mono`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>Receiver / Consignee Name *</span>
            <input
              required
              type="text"
              value={challanReceiver}
              onChange={(e) => setChallanReceiver(e.target.value)}
              className={INPUT_CLS}
            />
          </label>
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
            form="sales-custom-fy-form"
            className="w-full min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
          >
            Add &amp; Select Financial Year
          </button>
        }
      >
        <form
          id="sales-custom-fy-form"
          onSubmit={(e) => {
            e.preventDefault();
            const created = addCustomFy(customFyInput);
            if (created) {
              setInvoiceFy(created);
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

      {/* Safe Confirmation Modal for Starting a New Invoice when Items Already Exist */}
      <Modal
        open={confirmNewInvoiceOpen}
        title="Start New Sales Invoice?"
        subtitle="You currently have items entered on this invoice"
        onClose={() => setConfirmNewInvoiceOpen(false)}
        stickyFooter={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmNewInvoiceOpen(false)}
              className="flex-1 min-h-[46px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
            >
              Keep Current
            </button>
            <button
              type="button"
              onClick={resetSalesInvoiceForm}
              className="flex-1 min-h-[46px] rounded-xl bg-light-primary text-light-on-primary text-[14px] font-bold shadow-sm"
            >
              Clear &amp; Start New
            </button>
          </div>
        }
      >
        <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
          Clear the current <strong>{items.length}</strong> item(s) on invoice{' '}
          <strong className="font-mono">{invoiceNo}</strong> and start a fresh blank invoice?
          Make sure you have tapped <strong>Save</strong> if you want to keep this bill.
        </p>
      </Modal>

      {/* Compact Floating Voice Command Bar */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title="Voice Sales Billing"
        subtitle="Speak customer & items while watching fields fill live."
        placeholder='e.g. "Add Dolo 650 2 strips, Azithral 500 1 strip"'
        submitLabel="Add to Invoice"
        defaultLang={language === 'hi' ? 'hi-IN' : 'en-IN'}
        examplePhrases={
          isPharmacy
            ? [
                'Add Dolo 650 2 strips, Azithral 500 1 strip',
                'Customer City Care, add Pan 40 5 strips and Augmentin 625 3 strips',
              ]
            : [
                'Add Brake Pad 2 pcs, Engine Oil 3 units',
                'Add Oil Filter 4 pcs and Spark Plug 6 pcs',
              ]
        }
        guidedSteps={[
          {
            id: 'customer',
            label: isPharmacy ? 'Buyer / Pharmacy' : 'Customer / Party',
            hint: 'Speak customer name',
            currentValue: selectedCustomer?.name,
            onValue: (spoken) => {
              const lower = spoken.toLowerCase();
              const matched = workspace.customers.find(
                (c) =>
                  c.name.toLowerCase().includes(lower) ||
                  lower.includes(c.name.toLowerCase().split(' ')[0] || '')
              );
              if (matched) {
                setCustomerId(matched.id);
                setCustomerPhone(matched.phone || '');
                setCustomerEmail(matched.email || '');
                showToast(`Selected customer: ${matched.name}`);
              } else {
                showToast(`No customer matched "${spoken}"`);
              }
            },
          },
          {
            id: 'item',
            label: `Add ${itemLabel} (Name + Qty)`,
            hint: isPharmacy ? 'e.g. "Dolo 650 2 strips"' : 'e.g. "Brake Pad 2 pcs"',
            currentValue: `${items.length} item(s)`,
            onValue: (spoken) => {
              const parsed = parseSalesVoiceCommand(
                spoken,
                workspace.customers,
                workspace.medicines,
                workspace.batches,
                isPharmacy,
                0
              );
              if (parsed.items.length > 0) {
                setItems((prev) => [...prev, ...parsed.items]);
                showToast(`Added ${parsed.items.map((x) => `${x.qty}× ${x.medicineName}`).join(', ')}`);
              } else {
                showToast('Speak item name & quantity to add');
              }
            },
          },
          ...(isPharmacy
            ? [
                {
                  id: 'prescriber',
                  label: 'Prescribed By (Opt)',
                  hint: 'Speak doctor name or Skip',
                  currentValue: prescriber || 'Blank',
                  onValue: (spoken: string) => {
                    setPrescriber(spoken.trim());
                    showToast(`Prescriber set: ${spoken.trim()}`);
                  },
                },
              ]
            : []),
          {
            id: 'payment',
            label: 'Payment Mode',
            hint: 'Say Credit, UPI, Cash, or NEFT',
            currentValue: paymentMode,
            onValue: (spoken) => {
              const s = spoken.toLowerCase();
              if (s.includes('upi') || s.includes('online') || s.includes('gpay') || s.includes('phonepe')) {
                setPaymentMode('UPI');
              } else if (s.includes('cash')) {
                setPaymentMode('Cash');
              } else if (s.includes('neft') || s.includes('bank') || s.includes('rtgs')) {
                setPaymentMode('NEFT');
              } else if (s.includes('credit')) {
                setPaymentMode('Credit');
              }
            },
          },
          {
            id: 'remarks',
            label: 'Remarks (Opt)',
            hint: 'Speak optional delivery note',
            currentValue: remarks || 'None',
            onValue: (spoken) => {
              setRemarks(spoken.trim());
            },
          },
        ]}
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceBillingApply}
      />
    </LayoutShell>
  );
};
