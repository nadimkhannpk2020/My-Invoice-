import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { FormMode, InvoiceLineItem, PaymentMode, SupplyType, TaxMode } from '../types';
import { formatINR, numberToIndianWords } from '../utils/formatters';
import { getFinancialYearFromDate } from '../utils/dateFyUtils';
import { parseSalesVoiceCommand } from '../utils/voiceCommandUtils';

const GST_RATE_OPTIONS = [0, 5, 12, 18, 28];

function computeSalesLineTotals(item: InvoiceLineItem, taxMode: TaxMode) {
  const lineBase = Math.max(0, item.qty) * Math.max(0, item.rate);
  const gDisc = lineBase * (Math.max(0, item.genDiscPercent) / 100);
  const afterGen = lineBase - gDisc;
  const sDisc = afterGen * (Math.max(0, item.splDiscPercent) / 100);
  const afterDisc = afterGen - sDisc;
  const gstRate = Math.max(0, item.gstPercent);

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

export const SalesInvoiceView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    itemLabel,
    itemNameLabel,
    activeFy,
    availableFys,
    workspace,
    navigate,
    selectedCustomerId,
    saveSalesInvoice,
    createChallanFromInvoice,
    toggleQuickColumn,
    addCustomColumn,
    addCustomer,
    language,
    showToast,
  } = useApp();

  const initialSeedInv = workspace.salesInvoices[0];

  const formMode: FormMode = isPharmacy ? 'pharma' : 'general';
  const [invoiceNo, setInvoiceNo] = useState<string>(
    `${activeFirm.invoicePrefix}0${419 + workspace.salesInvoices.length}`
  );
  const [invoiceDate, setInvoiceDate] = useState<string>('05/12/2026');
  const [invoiceFy, setInvoiceFy] = useState<string>(
    activeFy === 'ALL' ? getFinancialYearFromDate('05/12/2026') : activeFy
  );
  const [supplyType, setSupplyType] = useState<SupplyType>('intra');
  const [taxMode, setTaxMode] = useState<TaxMode>('excl');
  const [customerId, setCustomerId] = useState<string>(
    selectedCustomerId || workspace.customers[0]?.id || ''
  );
  const initialCustomer =
    workspace.customers.find((c) => c.id === (selectedCustomerId || workspace.customers[0]?.id)) ||
    workspace.customers[0];
  const [customerPhone, setCustomerPhone] = useState<string>(initialCustomer?.phone || '');
  const [customerEmail, setCustomerEmail] = useState<string>(initialCustomer?.email || '');
  const [prescriber, setPrescriber] = useState<string>(isPharmacy ? 'Dr. S. Nair' : '');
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
  const [challanVehicle, setChallanVehicle] = useState<string>('MH-04-DK-4412');
  const [challanReceiver, setChallanReceiver] = useState<string>('');
  const [challanDate, setChallanDate] = useState<string>('05/12/2026');
  const [challanNoInput, setChallanNoInput] = useState<string>('');

  const [items, setItems] = useState<InvoiceLineItem[]>(
    initialSeedInv?.items ? structuredClone(initialSeedInv.items) : []
  );

  // Sync firm-isolated state whenever user switches active firm
  useEffect(() => {
    const firstCust = workspace.customers[0];
    setInvoiceNo(`${activeFirm.invoicePrefix}0${419 + workspace.salesInvoices.length}`);
    setCustomerId(firstCust?.id || '');
    setCustomerPhone(firstCust?.phone || '');
    setCustomerEmail(firstCust?.email || '');
    setPrescriber(isPharmacy ? 'Dr. S. Nair' : '');
    setOrderNo('');
    setOrderDate('');
    setRemarks('');
    const seed = workspace.salesInvoices[0];
    setItems(seed?.items ? structuredClone(seed.items) : []);
  }, [activeFirm.id]);

  // New Party quick form state
  const [newCustName, setNewCustName] = useState('');
  const [newCustArea, setNewCustArea] = useState('');
  const [newCustGstin, setNewCustGstin] = useState('');
  const [newCustDl, setNewCustDl] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustEmail, setNewCustEmail] = useState('');
  const [newCustDisc, setNewCustDisc] = useState(0);

  const selectedCustomer = useMemo(
    () => workspace.customers.find((c) => c.id === customerId) || workspace.customers[0],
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

  const addMedicineRow = (medId?: string, manualName?: string) => {
    const med = medId ? workspace.medicines.find((m) => m.id === medId) : undefined;
    if (med) {
      const fefoBatch = workspace.batches
        .filter((b) => b.medicineId === med.id && b.avail > 0)
        .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0];

      const newItem: InvoiceLineItem = {
        id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        medicineId: med.id,
        medicineName: med.name,
        code: med.code,
        mfg: med.manufacturer,
        pack: med.pack,
        batchNo: isPharmacy ? fefoBatch?.batchNo || '' : '',
        expiry: isPharmacy ? fefoBatch?.expiry || '' : '',
        hsn: med.hsn,
        oldMrp: med.oldMrp,
        mrp: med.mrp,
        qty: 10,
        freeQty: 0,
        rate: med.saleRate,
        genDiscPercent: isPharmacy ? 5 : 0,
        splDiscPercent: selectedCustomer?.specialDisc ?? 0,
        gstPercent: med.gstPercent,
        schedule: isPharmacy ? med.schedule : 'OTC',
      };
      setItems((prev) => [...prev, newItem]);
      setSearchQuery('');
      return;
    }

    // Hybrid manual entry row (works for any custom medicine/product even in empty firm)
    const cleanName = (manualName ?? searchQuery).trim();
    const newItem: InvoiceLineItem = {
      id: `li-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      medicineId: `manual-${Date.now()}`,
      medicineName: cleanName,
      code: `ITM${items.length + 1}`,
      mfg: '',
      pack: isPharmacy ? '1x10' : '1 Pc',
      batchNo: '',
      expiry: '',
      hsn: isPharmacy ? '30049099' : '',
      oldMrp: 0,
      mrp: 0,
      qty: 1,
      freeQty: 0,
      rate: 0,
      genDiscPercent: 0,
      splDiscPercent: selectedCustomer?.specialDisc ?? 0,
      gstPercent: isPharmacy ? 5 : 18,
      schedule: 'OTC',
    };
    setItems((prev) => [...prev, newItem]);
    setSearchQuery('');
  };

  const handleRowNameChange = (rowId: string, rawName: string) => {
    const matched = workspace.medicines.find(
      (m) => m.name.toLowerCase() === rawName.trim().toLowerCase()
    );
    if (matched) {
      const fefoBatch = workspace.batches
        .filter((b) => b.medicineId === matched.id && b.avail > 0)
        .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0];
      updateLineItem(rowId, {
        medicineId: matched.id,
        medicineName: matched.name,
        code: matched.code,
        mfg: matched.manufacturer,
        pack: matched.pack,
        batchNo: isPharmacy ? fefoBatch?.batchNo || '' : '',
        expiry: isPharmacy ? fefoBatch?.expiry || '' : '',
        hsn: matched.hsn,
        oldMrp: matched.oldMrp,
        mrp: matched.mrp,
        rate: matched.saleRate,
        gstPercent: matched.gstPercent,
        schedule: isPharmacy ? matched.schedule : 'OTC',
      });
    } else {
      updateLineItem(rowId, { medicineName: rawName });
    }
  };

  const updateLineItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeLineItem = (id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const totals = useMemo(() => {
    let grossAmount = 0;
    let genDiscountAmt = 0;
    let splDiscountAmt = 0;
    let taxableValue = 0;
    let totalGst = 0;
    let totalQty = 0;
    let totalFree = 0;

    for (const item of items) {
      totalQty += item.qty;
      totalFree += item.freeQty;
      const calc = computeSalesLineTotals(item, taxMode);
      grossAmount += calc.lineBase;
      genDiscountAmt += calc.gDisc;
      splDiscountAmt += calc.sDisc;
      taxableValue += calc.taxable;
      totalGst += calc.gstAmt;
    }

    const rawTotal = taxableValue + totalGst;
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
      totalGst,
      cgstAmt,
      sgstAmt,
      igstAmt,
      roundOff,
      grandTotal: roundedTotal,
      totalQty,
      totalFree,
    };
  }, [items, supplyType, taxMode]);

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
    prescriber: isPharmacy ? prescriber : '',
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
    roundOff: totals.roundOff,
    grandTotal: totals.grandTotal,
  });

  const handleVoiceBillingApply = (transcript: string) => {
    const parsed = parseSalesVoiceCommand(
      transcript,
      workspace.customers,
      workspace.medicines,
      workspace.batches,
      isPharmacy,
      selectedCustomer?.specialDisc ?? 0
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

  const handleSave = (openPreview: boolean) => {
    if (items.length === 0) {
      showToast('Add at least one item before saving');
      return;
    }
    const saved = saveSalesInvoice(buildInvoicePayload());
    if (openPreview) {
      navigate('invoice-print-preview', { invoiceId: saved.id });
    }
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

  const handleConfirmGenerateChallan = (e: React.FormEvent) => {
    e.preventDefault();
    const savedInv = saveSalesInvoice(buildInvoicePayload());
    createChallanFromInvoice(savedInv, {
      challanNo: challanNoInput,
      date: challanDate,
      vehicleNo: challanVehicle,
      receiverName: challanReceiver,
    });
    setChallanModalOpen(false);
  };

  return (
    <LayoutShell
      title="Sales Invoice"
      subtitle={`${activeFirm.name} · ${invoiceFy}${isPharmacy && activeFirm.drugLicence ? ` · DL: ${activeFirm.drugLicence}` : ''}`}
      backTo="dashboard"
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openChallanGenerator}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              local_shipping
            </span>
            <span className="hidden sm:inline">Generate Challan</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('column-manager')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              view_column
            </span>
            <span>Cols</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openChallanGenerator}
            className="px-3 py-2.5 rounded-md border border-light-secondary text-light-secondary dark:text-dark-secondary font-body text-label-md inline-flex items-center justify-center gap-1 shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              local_shipping
            </span>
            <span className="hidden sm:inline">Challan</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container font-body text-label-lg"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              print
            </span>
            <span>Print / PDF</span>
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-body text-label-lg"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              save
            </span>
            <span>Save Invoice</span>
          </button>
        </div>
      }
    >
      {/* Billing Docs & Voice Quick Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
        <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Need Quote, Challan, CN/DN or Letter Pad?
        </span>
        <div className="flex items-center gap-2">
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
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Invoice Metadata Card */}
        <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Invoice No
              </span>
              <input
                type="text"
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="px-2 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Date
              </span>
              <input
                type="text"
                value={invoiceDate}
                onChange={(e) => {
                  setInvoiceDate(e.target.value);
                  setInvoiceFy(getFinancialYearFromDate(e.target.value));
                }}
                className="px-2 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                FY
              </span>
              <select
                value={invoiceFy}
                onChange={(e) => setInvoiceFy(e.target.value)}
                className="px-2 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-body text-body-sm"
              >
                {availableFys.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                GST Supply Type
              </span>
              <select
                value={supplyType}
                onChange={(e) => setSupplyType(e.target.value as SupplyType)}
                className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-body text-body-sm"
              >
                <option value="intra">Intra-State (CGST+SGST)</option>
                <option value="inter">Inter-State (IGST)</option>
              </select>
            </label>
            <div className="flex flex-col gap-1">
              <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tax Mode
              </span>
              <div className="grid grid-cols-2 p-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => setTaxMode('excl')}
                  className={`py-1 rounded-sm text-label-sm font-body ${
                    taxMode === 'excl'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  Excl.
                </button>
                <button
                  type="button"
                  onClick={() => setTaxMode('incl')}
                  className={`py-1 rounded-sm text-label-sm font-body ${
                    taxMode === 'incl'
                      ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  Incl.
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Customer / Buyer Details */}
        <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="font-body text-label-md text-light-primary dark:text-dark-primary">
              {isPharmacy
                ? 'Buyer / Pharmacy Details'
                : 'Customer / Party Details'}
            </span>
            <button
              type="button"
              onClick={() => setNewCustModalOpen(true)}
              className="inline-flex items-center gap-1 text-label-sm text-light-secondary dark:text-dark-secondary font-body hover:underline"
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
            className="flex items-center justify-between gap-2 p-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-left hover:border-light-primary transition-colors"
          >
            <div className="min-w-0">
              <p className="font-body text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                {selectedCustomer?.name || 'Select Customer'}
              </p>
              <p className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                GSTIN: {selectedCustomer?.gstin || 'URP'}
                {isPharmacy && selectedCustomer?.drugLicence ? ` · DL: ${selectedCustomer.drugLicence}` : ''}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                {selectedCustomer?.area} · Bal: {formatINR(selectedCustomer?.currentBalance ?? 0, false)} Dr
              </p>
            </div>
            <span className="material-symbols-outlined text-light-on-surface-variant shrink-0" aria-hidden="true">
              expand_more
            </span>
          </button>

          {/* Optional Customer Phone & Email */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Phone Number <span className="opacity-70">(Optional)</span>
              </span>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Email <span className="opacity-70">(Optional)</span>
              </span>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="party@example.com"
                className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
              />
            </label>
          </div>

          {isPharmacy && formMode === 'pharma' && (
            <label className="flex items-center justify-between gap-2 text-body-sm">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                Prescriber (Sch H1/X):
              </span>
              <input
                type="text"
                value={prescriber}
                onChange={(e) => setPrescriber(e.target.value)}
                className="flex-1 px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
              />
            </label>
          )}
        </section>
      </div>

      {/* Dynamic Item Search & Hybrid Manual Add */}
      <datalist id="sales-med-suggestions">
        {workspace.medicines.map((m) => (
          <option key={m.id} value={m.name}>
            {m.manufacturer} · {m.pack} · ₹{m.saleRate}
          </option>
        ))}
      </datalist>

      <section className="relative flex flex-col gap-1">
        <label htmlFor="item-search-input" className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {itemNameLabel} (Auto-Suggest OR Type Manually)
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <span
              className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-light-on-surface-variant text-title-md"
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
                    addMedicineRow(matchingMedicines[0].id);
                  } else {
                    addMedicineRow(undefined, searchQuery.trim());
                  }
                }
              }}
              placeholder={
                isPharmacy
                  ? 'Search medicine or type any new item name...'
                  : 'Search product or type any new item manually...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-body text-body-md"
            />
          </div>
          <button
            type="button"
            onClick={() => setVoiceModalOpen(true)}
            title="Speak customer & items to add"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-md border border-light-primary/40 bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-primary dark:text-dark-primary font-body text-label-md shrink-0 hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              mic
            </span>
            <span className="hidden sm:inline">Voice</span>
          </button>
          <button
            type="button"
            onClick={() => addMedicineRow(undefined, searchQuery.trim())}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-light-secondary text-light-on-secondary font-body text-label-md shrink-0 font-semibold"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>+ Add Row</span>
          </button>
        </div>

        {(matchingMedicines.length > 0 || searchQuery.trim().length > 0) && (
          <div className="mt-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-md divide-y divide-light-outline-variant dark:divide-dark-outline-variant z-20">
            {matchingMedicines.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => addMedicineRow(m.id)}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              >
                <div>
                  <p className="text-body-md font-medium">{m.name}</p>
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {m.manufacturer} · {m.pack} · Avail: {getAvailForBatch(m.id)}
                  </p>
                </div>
                <span className="font-mono text-mono-sm text-light-primary dark:text-dark-primary tabular-nums">
                  {formatINR(m.saleRate)}
                </span>
              </button>
            ))}
            {searchQuery.trim().length > 0 && (
              <button
                type="button"
                onClick={() => addMedicineRow(undefined, searchQuery.trim())}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left bg-light-secondary-container/30 hover:bg-light-secondary-container/60 text-light-primary dark:text-dark-primary"
              >
                <span className="text-body-sm font-semibold">
                  + Add &quot;{searchQuery.trim()}&quot; as Manual Line Item
                </span>
                <span className="text-label-sm text-light-secondary dark:text-dark-secondary">Manual Entry</span>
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

        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
          <table className="w-full text-left border-collapse text-body-sm">
            <thead className="bg-light-primary text-light-on-primary">
              <tr>
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">#</th>
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">
                  {itemNameLabel}
                </th>
                {isColVisible('code') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Code</th>}
                {isColVisible('mfg') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Mfg</th>}
                {isColVisible('pack') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Pack</th>}
                {isColVisible('batchExpiry') && (
                  <>
                    <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Batch No</th>
                    <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Expiry</th>
                  </>
                )}
                {isColVisible('hsn') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">HSN/SAC</th>}
                {isColVisible('oldMrp') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Old MRP</th>}
                {isColVisible('mrp') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">MRP</th>}
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Qty</th>
                {isColVisible('freeQty') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Free</th>}
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Rate</th>
                {isColVisible('genDisc') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Gen Disc%</th>}
                {isColVisible('splDisc') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Spl Disc%</th>}
                {isColVisible('gst') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">GST%</th>}
                {customColumns.map((cc) => (
                  <th key={cc.id} scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">
                    {cc.label}
                  </th>
                ))}
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">GST Amt</th>
                <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-right text-label-sm">Gross Amt</th>
                {isPharmacy && isColVisible('hsn') && <th scope="col" className="px-2.5 py-2 whitespace-nowrap text-label-sm">Sch</th>}
                <th scope="col" className="px-2 py-2 whitespace-nowrap text-label-sm"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant tabular-nums">
              {items.map((item, idx) => {
                const avail = getAvailForBatch(item.medicineId, item.batchNo);
                const { gstAmt, grossAmt } = computeSalesLineTotals(item, taxMode);
                return (
                  <tr key={item.id} className="hover:bg-light-surface-container-low/50 dark:hover:bg-dark-surface-container">
                    <td className="px-2.5 py-2">{idx + 1}</td>
                    <td className="px-2 py-2 min-w-[165px]">
                      <input
                        type="text"
                        list="sales-med-suggestions"
                        value={item.medicineName}
                        onChange={(e) => handleRowNameChange(item.id, e.target.value)}
                        placeholder="Type or pick item..."
                        className="w-full px-1.5 py-0.5 rounded border border-light-outline-variant/70 bg-white/70 dark:bg-dark-surface font-medium text-body-sm"
                      />
                      <span className="block text-[11px] text-success dark:text-dark-secondary font-normal mt-0.5">
                        Avail: {avail}
                      </span>
                    </td>
                    {isColVisible('code') && (
                      <td className="px-2 py-2 font-mono text-mono-sm">
                        <input
                          type="text"
                          value={item.code}
                          onChange={(e) => updateLineItem(item.id, { code: e.target.value })}
                          className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent font-mono text-mono-sm"
                        />
                      </td>
                    )}
                    {isColVisible('mfg') && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={item.mfg}
                          onChange={(e) => updateLineItem(item.id, { mfg: e.target.value })}
                          className="w-20 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-body-sm"
                        />
                      </td>
                    )}
                    {isColVisible('pack') && (
                      <td className="px-2 py-2 whitespace-nowrap">
                        <input
                          type="text"
                          value={item.pack}
                          onChange={(e) => updateLineItem(item.id, { pack: e.target.value })}
                          className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-body-sm"
                        />
                      </td>
                    )}
                    {isColVisible('batchExpiry') && (
                      <>
                        <td className="px-2 py-2 font-mono text-mono-sm">
                          <input
                            type="text"
                            value={item.batchNo}
                            onChange={(e) => updateLineItem(item.id, { batchNo: e.target.value })}
                            className="w-20 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent font-mono text-mono-sm"
                          />
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <input
                            type="text"
                            value={item.expiry}
                            onChange={(e) => updateLineItem(item.id, { expiry: e.target.value })}
                            className="w-16 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-body-sm"
                          />
                        </td>
                      </>
                    )}
                    {isColVisible('hsn') && (
                      <td className="px-2 py-2 font-mono text-mono-sm">
                        <input
                          type="text"
                          value={item.hsn}
                          onChange={(e) => updateLineItem(item.id, { hsn: e.target.value })}
                          className="w-22 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent font-mono text-mono-sm"
                        />
                      </td>
                    )}
                    {isColVisible('oldMrp') && (
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={item.oldMrp}
                          onChange={(e) => updateLineItem(item.id, { oldMrp: Math.max(0, Number(e.target.value)) })}
                          className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                        />
                      </td>
                    )}
                    {isColVisible('mrp') && (
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={item.mrp}
                          onChange={(e) => updateLineItem(item.id, { mrp: Math.max(0, Number(e.target.value)) })}
                          className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                        />
                      </td>
                    )}
                    <td className="px-2 py-2 text-right font-semibold">
                      <input
                        type="number"
                        min={1}
                        value={item.qty}
                        onChange={(e) => updateLineItem(item.id, { qty: Math.max(0, Number(e.target.value)) })}
                        className="w-14 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right font-semibold"
                      />
                    </td>
                    {isColVisible('freeQty') && (
                      <td className="px-2 py-2 text-right text-light-secondary dark:text-dark-secondary">
                        <input
                          type="number"
                          min={0}
                          value={item.freeQty}
                          onChange={(e) => updateLineItem(item.id, { freeQty: Math.max(0, Number(e.target.value)) })}
                          className="w-12 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                        />
                      </td>
                    )}
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="0.01"
                        value={item.rate}
                        onChange={(e) => updateLineItem(item.id, { rate: Math.max(0, Number(e.target.value)) })}
                        className="w-16 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                      />
                    </td>
                    {isColVisible('genDisc') && (
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.5"
                          value={item.genDiscPercent}
                          onChange={(e) => updateLineItem(item.id, { genDiscPercent: Math.max(0, Number(e.target.value)) })}
                          className="w-12 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                        />
                      </td>
                    )}
                    {isColVisible('splDisc') && (
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="0.5"
                          value={item.splDiscPercent}
                          onChange={(e) => updateLineItem(item.id, { splDiscPercent: Math.max(0, Number(e.target.value)) })}
                          className="w-12 px-1 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-right"
                        />
                      </td>
                    )}
                    {isColVisible('gst') && (
                      <td className="px-2 py-2 text-right">
                        <select
                          aria-label="GST Rate"
                          value={item.gstPercent}
                          onChange={(e) => updateLineItem(item.id, { gstPercent: Number(e.target.value) })}
                          className="w-15 px-1 py-0.5 rounded border border-light-outline-variant/70 bg-white dark:bg-dark-surface text-right text-body-sm"
                        >
                          {GST_RATE_OPTIONS.map((rate) => (
                            <option key={rate} value={rate}>
                              {rate}%
                            </option>
                          ))}
                          {!GST_RATE_OPTIONS.includes(item.gstPercent) && (
                            <option value={item.gstPercent}>{item.gstPercent}%</option>
                          )}
                        </select>
                      </td>
                    )}
                    {customColumns.map((cc) => (
                      <td key={cc.id} className="px-2 py-2">
                        <input
                          type="text"
                          value={item.customValues?.[cc.id] || ''}
                          onChange={(e) =>
                            updateLineItem(item.id, {
                              customValues: { ...(item.customValues || {}), [cc.id]: e.target.value },
                            })
                          }
                          placeholder="—"
                          className="w-20 px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-transparent text-body-sm"
                        />
                      </td>
                    ))}
                    <td className="px-2.5 py-2 text-right font-medium text-light-secondary dark:text-dark-secondary whitespace-nowrap">
                      {gstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap">
                      {grossAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    {isPharmacy && isColVisible('hsn') && (
                      <td className="px-2 py-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-label-sm ${
                            item.schedule === 'H1'
                              ? 'bg-light-secondary-container text-light-on-secondary-container'
                              : item.schedule === 'H'
                                ? 'bg-warning-container text-on-warning-container'
                                : item.schedule === 'X'
                                  ? 'bg-light-error-container text-light-on-error-container'
                                  : 'bg-light-surface-container text-light-on-surface-variant'
                          }`}
                        >
                          {item.schedule}
                        </span>
                      </td>
                    )}
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => removeLineItem(item.id)}
                        aria-label="Remove row"
                        className="text-light-error dark:text-dark-error hover:opacity-80"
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
                  <td colSpan={16} className="px-4 py-6 text-center text-light-on-surface-variant">
                    Search a medicine above or click <strong>+ Add Row</strong> to enter an item manually.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          onClick={() => addMedicineRow()}
          className="w-full py-2 px-4 rounded-lg border border-dashed border-light-secondary text-light-primary dark:text-dark-primary text-label-md font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-light-secondary-container/30 transition-colors"
        >
          <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
            add_circle
          </span>
          <span>+ Add Manual Line Item</span>
        </button>
      </section>

      {/* Optional Remarks / Order Reference Section */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-body text-label-md text-light-primary dark:text-dark-primary">
            Remarks / Order Reference <span className="text-[11px] font-normal text-light-on-surface-variant">(Optional)</span>
          </span>
          <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Printed on invoice only if filled
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Order No.
            </span>
            <input
              type="text"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
              placeholder="e.g. PO-2026-104"
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Order Date
            </span>
            <input
              type="text"
              value={orderDate}
              onChange={(e) => setOrderDate(e.target.value)}
              placeholder="DD/MM/YYYY"
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Remarks / Specific Note
            </span>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Urgent dispatch / Cold chain"
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
            />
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
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Gross Amount</span>
            <span className="font-medium">{formatINR(totals.grossAmount)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">General Discount</span>
            <span className="text-light-error dark:text-dark-error">- {formatINR(totals.genDiscountAmt)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Special Customer Disc</span>
            <span className="text-light-error dark:text-dark-error">- {formatINR(totals.splDiscountAmt)}</span>
          </div>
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

      {/* Select Customer Modal */}
      <Modal
        open={customerModalOpen}
        title={isPharmacy ? 'Select Buyer / Pharmacy' : 'Select Customer / Party'}
        onClose={() => setCustomerModalOpen(false)}
      >
        <div className="flex flex-col gap-2">
          {workspace.customers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCustomerId(c.id);
                setCustomerPhone(c.phone || '');
                setCustomerEmail(c.email || '');
                setItems((prev) => prev.map((it) => ({ ...it, splDiscPercent: c.specialDisc })));
                setCustomerModalOpen(false);
              }}
              className={`p-3 rounded-lg border text-left flex items-center justify-between gap-2 ${
                c.id === customerId
                  ? 'border-light-primary bg-light-surface-container-low dark:bg-dark-surface-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            >
              <div>
                <p className="text-title-md">{c.name}</p>
                <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {c.area} · Spl Disc {c.specialDisc}%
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
      >
        <form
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
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">
              {isPharmacy ? 'Pharmacy / Party Name *' : 'Customer / Party Name *'}
            </span>
            <input
              required
              type="text"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Area / City</span>
            <input
              type="text"
              value={newCustArea}
              onChange={(e) => setNewCustArea(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Phone (Optional)</span>
              <input
                type="tel"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Email (Optional)</span>
              <input
                type="email"
                value={newCustEmail}
                onChange={(e) => setNewCustEmail(e.target.value)}
                placeholder="party@example.com"
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">GSTIN</span>
              <input
                type="text"
                value={newCustGstin}
                onChange={(e) => setNewCustGstin(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Special Disc %</span>
              <input
                type="number"
                min={0}
                value={newCustDisc}
                onChange={(e) => setNewCustDisc(Number(e.target.value))}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
          </div>
          {isPharmacy && (
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Drug Licence</span>
              <input
                type="text"
                value={newCustDl}
                onChange={(e) => setNewCustDl(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-mono-sm"
              />
            </label>
          )}
          <button type="submit" className="py-2.5 rounded-md bg-light-primary text-light-on-primary text-label-lg mt-1">
            Create &amp; Select Party
          </button>
        </form>
      </Modal>

      {/* Generate Delivery Challan Directly from Tax Invoice Modal */}
      <Modal
        open={challanModalOpen}
        title="Generate Delivery Challan from Invoice"
        onClose={() => setChallanModalOpen(false)}
      >
        <form onSubmit={handleConfirmGenerateChallan} className="flex flex-col gap-3">
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Saves invoice <strong className="font-mono">{invoiceNo}</strong> and copies all <strong>{items.length}</strong> line item(s) directly into a Delivery Challan without duplicate entry.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Challan No</span>
              <input
                required
                type="text"
                value={challanNoInput}
                onChange={(e) => setChallanNoInput(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Dispatch Date</span>
              <input
                required
                type="text"
                value={challanDate}
                onChange={(e) => setChallanDate(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Vehicle / Transport Number *</span>
            <input
              required
              type="text"
              value={challanVehicle}
              onChange={(e) => setChallanVehicle(e.target.value)}
              placeholder="e.g. MH-04-DK-4412"
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-mono-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Receiver / Consignee Name *</span>
            <input
              required
              type="text"
              value={challanReceiver}
              onChange={(e) => setChallanReceiver(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-body-md"
            />
          </label>
          <button
            type="submit"
            className="py-2.5 rounded-md bg-light-secondary text-light-on-secondary text-label-lg font-semibold mt-1"
          >
            Save Invoice &amp; Create Delivery Challan
          </button>
        </form>
      </Modal>
      {/* Continuous Voice Command Billing Modal */}
      <VoiceCommandModal
        open={voiceModalOpen}
        title="Voice Sales Billing"
        subtitle="Speak customer name and multiple items with quantities to auto-match from stock."
        placeholder='e.g. "Add Dolo 650 2 strips, Azithral 500 1 strip"'
        submitLabel="Match & Add to Invoice"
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
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceBillingApply}
      />
    </LayoutShell>
  );
};
