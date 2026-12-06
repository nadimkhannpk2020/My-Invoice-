import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  BatchStockItem,
  ColumnConfig,
  ColumnTarget,
  Customer,
  DeliveryChallanRecord,
  FirmProfile,
  FirmWorkspaceData,
  FormMode,
  LetterPadData,
  MedicineItem,
  PaymentMode,
  PurchaseEntryRecord,
  QuotationRecord,
  ReturnNoteRecord,
  SalesInvoiceRecord,
  ScannedPurchaseDraft,
  ScreenId,
  Supplier,
} from '../types';
import { createInitialWorkspaces, DEFAULT_COLUMN_PROFILES, INITIAL_FIRMS } from '../data/seedData';

const STORAGE_KEY = 'my_invoice_erp_state_v1';

interface AppContextValue {
  screen: ScreenId;
  navigate: (screen: ScreenId, opts?: { customerId?: string; supplierId?: string; invoiceId?: string; medicineId?: string | null; docHubTab?: DocHubTab; stockFilter?: StockFilter }) => void;
  firms: FirmProfile[];
  activeFirmId: string;
  activeFirm: FirmProfile;
  workspace: FirmWorkspaceData;
  setActiveFirm: (firmId: string) => void;
  saveFirmProfile: (firm: FirmProfile) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  language: 'en' | 'hi';
  toggleLanguage: () => void;
  t: (en: string, hi: string) => string;

  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  selectedSupplierId: string;
  setSelectedSupplierId: (id: string) => void;
  selectedInvoiceId: string;
  setSelectedInvoiceId: (id: string) => void;
  editingMedicineId: string | null;
  setEditingMedicineId: (id: string | null) => void;
  docHubTab: DocHubTab;
  setDocHubTab: (tab: DocHubTab) => void;
  stockFilter: StockFilter;
  setStockFilter: (f: StockFilter) => void;
  scannedDraft: ScannedPurchaseDraft | null;
  setScannedDraft: (draft: ScannedPurchaseDraft | null) => void;
  printThemeId: string;
  setPrintThemeId: (id: string) => void;

  // Actions
  saveSalesInvoice: (inv: Omit<SalesInvoiceRecord, 'id'>) => SalesInvoiceRecord;
  savePurchaseEntry: (pur: Omit<PurchaseEntryRecord, 'id'>) => PurchaseEntryRecord;
  saveMedicine: (med: Omit<MedicineItem, 'id'>, existingId?: string | null) => MedicineItem;
  adjustBatchStock: (batchId: string, delta: number, reason: string) => void;
  addCustomer: (cust: Omit<Customer, 'id' | 'currentBalance'>) => Customer;
  addSupplier: (sup: Omit<Supplier, 'id' | 'currentBalance'>) => Supplier;
  recordCustomerPayment: (customerId: string, amount: number, mode: PaymentMode, refNo?: string) => void;
  recordSupplierPayment: (supplierId: string, amount: number, mode: string, refNo?: string) => void;
  saveColumnProfile: (target: ColumnTarget, columns: ColumnConfig[]) => void;
  toggleQuickColumn: (target: FormMode | 'purchase', colId: string) => void;
  addCustomColumn: (target: ColumnTarget, label: string) => void;
  saveLetterPad: (data: LetterPadData) => void;
  updateChallan: (challan: DeliveryChallanRecord) => void;
  convertQuotationToInvoice: (quoteId: string) => void;
  addReturnNote: (note: Omit<ReturnNoteRecord, 'id'>) => void;
  updateQuickActionIds: (ids: string[]) => void;
  resetDemoData: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

export type DocHubTab = 'invoice' | 'quotation' | 'challan' | 'credit' | 'debit' | 'letterpad';
export type StockFilter = 'all' | 'near-expiry' | 'low-stock' | 'expired';

interface PersistedState {
  firms: FirmProfile[];
  activeFirmId: string;
  workspaces: Record<string, FirmWorkspaceData>;
  darkMode: boolean;
  language: 'en' | 'hi';
  printThemeId: string;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.firms) && parsed.firms.length > 0 && parsed.workspaces) {
        return parsed;
      }
    }
  } catch {
    // ignore storage parse failure
  }
  return {
    firms: INITIAL_FIRMS,
    activeFirmId: INITIAL_FIRMS[0].id,
    workspaces: createInitialWorkspaces(),
    darkMode: false,
    language: 'en',
    printThemeId: 'classic-pharma',
  };
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadInitialState(), []);
  const [firms, setFirms] = useState<FirmProfile[]>(initial.firms);
  const [activeFirmId, setActiveFirmIdState] = useState<string>(initial.activeFirmId);
  const [workspaces, setWorkspaces] = useState<Record<string, FirmWorkspaceData>>(initial.workspaces);
  const [darkMode, setDarkMode] = useState<boolean>(initial.darkMode);
  const [language, setLanguage] = useState<'en' | 'hi'>(initial.language);
  const [printThemeId, setPrintThemeId] = useState<string>(initial.printThemeId || 'classic-pharma');

  const [screen, setScreen] = useState<ScreenId>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    initial.workspaces[initial.activeFirmId]?.customers[0]?.id ?? ''
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(
    initial.workspaces[initial.activeFirmId]?.suppliers[0]?.id ?? ''
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    initial.workspaces[initial.activeFirmId]?.salesInvoices[0]?.id ?? ''
  );
  const [editingMedicineId, setEditingMedicineId] = useState<string | null>(null);
  const [docHubTab, setDocHubTab] = useState<DocHubTab>('invoice');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [scannedDraft, setScannedDraft] = useState<ScannedPurchaseDraft | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        firms,
        activeFirmId,
        workspaces,
        darkMode,
        language,
        printThemeId,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota error
    }
  }, [firms, activeFirmId, workspaces, darkMode, language, printThemeId]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const activeFirm = useMemo(
    () => firms.find((f) => f.id === activeFirmId) || firms[0],
    [firms, activeFirmId]
  );

  const workspace = useMemo(
    () => workspaces[activeFirm.id] || createInitialWorkspaces()['firm-apex'],
    [workspaces, activeFirm.id]
  );

  const updateWorkspace = (updater: (prev: FirmWorkspaceData) => FirmWorkspaceData) => {
    setWorkspaces((prev) => ({
      ...prev,
      [activeFirm.id]: updater(prev[activeFirm.id] || createInitialWorkspaces()['firm-apex']),
    }));
  };

  const navigate: AppContextValue['navigate'] = (nextScreen, opts) => {
    if (opts?.customerId) setSelectedCustomerId(opts.customerId);
    if (opts?.supplierId) setSelectedSupplierId(opts.supplierId);
    if (opts?.invoiceId) setSelectedInvoiceId(opts.invoiceId);
    if (opts?.medicineId !== undefined) {
      setEditingMedicineId(opts.medicineId);
    } else if (nextScreen === 'add-medicine') {
      setEditingMedicineId(null);
    }
    if (opts?.docHubTab) setDocHubTab(opts.docHubTab);
    if (opts?.stockFilter) setStockFilter(opts.stockFilter);
    setScreen(nextScreen);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setActiveFirm = (firmId: string) => {
    setActiveFirmIdState(firmId);
    const ws = workspaces[firmId];
    if (ws) {
      setSelectedCustomerId(ws.customers[0]?.id ?? '');
      setSelectedSupplierId(ws.suppliers[0]?.id ?? '');
      setSelectedInvoiceId(ws.salesInvoices[0]?.id ?? '');
    }
    setEditingMedicineId(null);
  };

  const saveFirmProfile = (firm: FirmProfile) => {
    setFirms((prev) => {
      const exists = prev.some((f) => f.id === firm.id);
      if (exists) {
        return prev.map((f) => (f.id === firm.id ? firm : f));
      }
      return [...prev, firm];
    });
    setWorkspaces((prev) => {
      if (prev[firm.id]) return prev;
      return {
        ...prev,
        [firm.id]: {
          medicines: [],
          batches: [],
          stockMovements: [],
          customers: [],
          suppliers: [],
          salesInvoices: [],
          purchaseEntries: [],
          quotations: [],
          challans: [],
          returnNotes: [],
          letterPad: {
            toSubject: 'Official Correspondence',
            body: `This letter is issued by ${firm.name} (${firm.drugLicence}).`,
            date: '05/12/2026',
          },
          ledgerEntries: [],
          complianceRecords: [],
          columnProfiles: structuredClone(DEFAULT_COLUMN_PROFILES),
          monthlyChart: [
            { month: 'Jul', salesLakhs: 0, purchaseLakhs: 0 },
            { month: 'Aug', salesLakhs: 0, purchaseLakhs: 0 },
            { month: 'Sep', salesLakhs: 0, purchaseLakhs: 0 },
            { month: 'Oct', salesLakhs: 0, purchaseLakhs: 0 },
            { month: 'Nov', salesLakhs: 0, purchaseLakhs: 0 },
            { month: 'Dec', salesLakhs: 0, purchaseLakhs: 0 },
          ],
          quickActionIds: [
            'new-sales',
            'purchase',
            'stock-batch',
            'add-item',
            'ledgers',
            'docs-notes',
            'inspector',
            'reports',
          ],
        },
      };
    });
    showToast(`Saved profile for ${firm.name}`);
  };

  const toggleDarkMode = () => setDarkMode((d) => !d);
  const toggleLanguage = () => setLanguage((l) => (l === 'en' ? 'hi' : 'en'));
  const t = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const saveSalesInvoice = (inv: Omit<SalesInvoiceRecord, 'id'>): SalesInvoiceRecord => {
    const newInv: SalesInvoiceRecord = { ...inv, id: `inv-${Date.now()}` };
    updateWorkspace((prev) => {
      const updatedBatches = [...prev.batches];
      const newMovements = [...prev.stockMovements];
      const newCompliance = [...prev.complianceRecords];

      for (const item of newInv.items) {
        const totalOut = item.qty + item.freeQty;
        const bIdx = updatedBatches.findIndex(
          (b) => b.batchNo === item.batchNo || b.medicineId === item.medicineId
        );
        if (bIdx >= 0) {
          const b = updatedBatches[bIdx];
          updatedBatches[bIdx] = {
            ...b,
            soldFree: b.soldFree + totalOut,
            avail: Math.max(0, b.avail - totalOut),
          };
        }
        if (totalOut > 0) {
          newMovements.unshift({
            id: `mov-${Date.now()}-${item.id}`,
            title: `Sales Invoice ${newInv.invoiceNo}`,
            deltaText: `-${totalOut} Strips`,
            isPositive: false,
            detail: `${item.medicineName} (${item.batchNo}) · Just now`,
            timestamp: 'Just now',
          });
        }
        if (item.schedule === 'H1' || item.schedule === 'H' || item.schedule === 'X') {
          newCompliance.unshift({
            id: `comp-${Date.now()}-${item.id}`,
            date: newInv.date.slice(0, 8),
            invoiceNo: newInv.invoiceNo,
            medicineName: item.medicineName,
            batchNo: item.batchNo,
            buyerName: newInv.customerName,
            prescriber: newInv.prescriber || 'On File Rx',
            qty: item.qty,
            schedule: item.schedule,
            recordType: 'sales',
          });
        }
      }

      let updatedCustomers = prev.customers;
      const newLedger = [...prev.ledgerEntries];
      if (newInv.paymentMode === 'Credit') {
        const cust = prev.customers.find((c) => c.id === newInv.customerId);
        const nextBal = (cust?.currentBalance ?? 0) + newInv.grandTotal;
        updatedCustomers = prev.customers.map((c) =>
          c.id === newInv.customerId ? { ...c, currentBalance: nextBal } : c
        );
        newLedger.unshift({
          id: `le-${Date.now()}`,
          partyId: newInv.customerId,
          partyType: 'customer',
          date: newInv.date.slice(0, 8),
          refNo: newInv.invoiceNo,
          particulars: 'Sales Invoice (Credit)',
          amount: newInv.grandTotal,
          drCr: 'Dr',
          balanceAfter: nextBal,
        });
      }

      return {
        ...prev,
        salesInvoices: [newInv, ...prev.salesInvoices],
        batches: updatedBatches,
        stockMovements: newMovements.slice(0, 20),
        customers: updatedCustomers,
        ledgerEntries: newLedger,
        complianceRecords: newCompliance,
      };
    });
    setSelectedInvoiceId(newInv.id);
    showToast(`Saved ${newInv.invoiceNo} · Stock & Ledger updated`);
    return newInv;
  };

  const savePurchaseEntry = (pur: Omit<PurchaseEntryRecord, 'id'>): PurchaseEntryRecord => {
    const newPur: PurchaseEntryRecord = { ...pur, id: `pur-${Date.now()}` };
    updateWorkspace((prev) => {
      const updatedBatches = [...prev.batches];
      const newMovements = [...prev.stockMovements];

      for (const item of newPur.items) {
        const totalIn = item.qty + item.freeQty;
        const bIdx = updatedBatches.findIndex(
          (b) => b.batchNo.toLowerCase() === item.batchNo.toLowerCase() && b.medicineName.toLowerCase() === item.medicineName.toLowerCase()
        );
        if (bIdx >= 0) {
          const existing = updatedBatches[bIdx];
          updatedBatches[bIdx] = {
            ...existing,
            openPur: existing.openPur + totalIn,
            avail: existing.avail + totalIn,
            mrp: item.mrp || existing.mrp,
            ptr: item.purRate || existing.ptr,
          };
        } else {
          updatedBatches.unshift({
            id: `bat-${Date.now()}-${item.id}`,
            medicineId: item.medicineId || `med-${Date.now()}`,
            medicineName: item.medicineName,
            manufacturer: item.mfg || 'Pharma Mfg',
            batchNo: item.batchNo || 'NEW01',
            expiry: item.expiry || '12/2028',
            openPur: totalIn,
            soldFree: 0,
            returnsAdj: 0,
            avail: totalIn,
            mrp: item.mrp,
            ptr: item.purRate,
            fefoRank: 1,
          });
        }

        newMovements.unshift({
          id: `mov-${Date.now()}-${item.id}`,
          title: `Purchase ${newPur.purchaseNo}`,
          deltaText: `+${totalIn} Strips`,
          isPositive: true,
          detail: `${item.medicineName} (${item.batchNo}) · Just now`,
          timestamp: 'Just now',
        });
      }

      const sup = prev.suppliers.find((s) => s.id === newPur.supplierId);
      const nextSupBal = (sup?.currentBalance ?? 0) + newPur.netTotal;
      const updatedSuppliers = prev.suppliers.map((s) =>
        s.id === newPur.supplierId ? { ...s, currentBalance: nextSupBal } : s
      );

      const newLedger = [
        {
          id: `le-${Date.now()}`,
          partyId: newPur.supplierId,
          partyType: 'supplier' as const,
          date: newPur.date.slice(0, 8),
          refNo: newPur.purchaseNo,
          particulars: `Purchase Bill (${newPur.supplierInvNo})`,
          amount: newPur.netTotal,
          drCr: 'Cr' as const,
          balanceAfter: nextSupBal,
        },
        ...prev.ledgerEntries,
      ];

      return {
        ...prev,
        purchaseEntries: [newPur, ...prev.purchaseEntries],
        batches: updatedBatches,
        stockMovements: newMovements.slice(0, 20),
        suppliers: updatedSuppliers,
        ledgerEntries: newLedger,
      };
    });
    showToast(`Posted ${newPur.purchaseNo} to Batch Stock & Supplier Ledger`);
    return newPur;
  };

  const saveMedicine = (med: Omit<MedicineItem, 'id'>, existingId?: string | null): MedicineItem => {
    const saved: MedicineItem = {
      ...med,
      id: existingId || `med-${Date.now()}`,
    };
    updateWorkspace((prev) => {
      const exists = prev.medicines.some((m) => m.id === saved.id);
      return {
        ...prev,
        medicines: exists
          ? prev.medicines.map((m) => (m.id === saved.id ? saved : m))
          : [saved, ...prev.medicines],
      };
    });
    setEditingMedicineId(null);
    showToast(`Saved ${saved.name} to Medicine Master`);
    return saved;
  };

  const adjustBatchStock = (batchId: string, delta: number, reason: string) => {
    updateWorkspace((prev) => {
      const batch = prev.batches.find((b) => b.id === batchId);
      if (!batch) return prev;
      const nextAvail = Math.max(0, batch.avail + delta);
      return {
        ...prev,
        batches: prev.batches.map((b) =>
          b.id === batchId
            ? { ...b, returnsAdj: b.returnsAdj + delta, avail: nextAvail }
            : b
        ),
        stockMovements: [
          {
            id: `mov-${Date.now()}`,
            title: `Stock Adj (${reason})`,
            deltaText: `${delta >= 0 ? '+' : ''}${delta} Strips`,
            isPositive: delta >= 0,
            detail: `${batch.medicineName} (${batch.batchNo}) · Just now`,
            timestamp: 'Just now',
          },
          ...prev.stockMovements,
        ],
      };
    });
    showToast('Batch stock adjusted');
  };

  const addCustomer = (cust: Omit<Customer, 'id' | 'currentBalance'>): Customer => {
    const created: Customer = {
      ...cust,
      id: `cust-${Date.now()}`,
      currentBalance: cust.openingBalance,
    };
    updateWorkspace((prev) => ({
      ...prev,
      customers: [created, ...prev.customers],
    }));
    showToast(`Added customer ${created.name}`);
    return created;
  };

  const addSupplier = (sup: Omit<Supplier, 'id' | 'currentBalance'>): Supplier => {
    const created: Supplier = {
      ...sup,
      id: `sup-${Date.now()}`,
      currentBalance: sup.openingBalance,
    };
    updateWorkspace((prev) => ({
      ...prev,
      suppliers: [created, ...prev.suppliers],
    }));
    showToast(`Added supplier ${created.name}`);
    return created;
  };

  const recordCustomerPayment = (customerId: string, amount: number, mode: PaymentMode, refNo?: string) => {
    updateWorkspace((prev) => {
      const cust = prev.customers.find((c) => c.id === customerId);
      if (!cust) return prev;
      const nextBal = Math.max(0, cust.currentBalance - amount);
      return {
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, currentBalance: nextBal, status: nextBal > c.creditLimit ? 'Overdue' : 'Active' } : c
        ),
        ledgerEntries: [
          {
            id: `le-${Date.now()}`,
            partyId: customerId,
            partyType: 'customer',
            date: '05/12/26',
            refNo: refNo || `RCPT-${Math.floor(890 + Math.random() * 100)}`,
            particulars: `Payment · ${mode}`,
            amount,
            drCr: 'Cr',
            balanceAfter: nextBal,
          },
          ...prev.ledgerEntries,
        ],
      };
    });
    showToast(`Recorded ₹${amount.toLocaleString('en-IN')} payment receipt`);
  };

  const recordSupplierPayment = (supplierId: string, amount: number, mode: string, refNo?: string) => {
    updateWorkspace((prev) => {
      const sup = prev.suppliers.find((s) => s.id === supplierId);
      if (!sup) return prev;
      const nextBal = Math.max(0, sup.currentBalance - amount);
      return {
        ...prev,
        suppliers: prev.suppliers.map((s) =>
          s.id === supplierId ? { ...s, currentBalance: nextBal } : s
        ),
        ledgerEntries: [
          {
            id: `le-${Date.now()}`,
            partyId: supplierId,
            partyType: 'supplier',
            date: '05/12/26',
            refNo: refNo || `PAY-${Math.floor(420 + Math.random() * 100)}`,
            particulars: `${mode} Settlement`,
            amount,
            drCr: 'Dr',
            balanceAfter: nextBal,
          },
          ...prev.ledgerEntries,
        ],
      };
    });
    showToast(`Recorded ₹${amount.toLocaleString('en-IN')} supplier payout`);
  };

  const saveColumnProfile = (target: ColumnTarget, columns: ColumnConfig[]) => {
    updateWorkspace((prev) => ({
      ...prev,
      columnProfiles: {
        ...prev.columnProfiles,
        [target]: columns,
      },
    }));
    showToast('Column layout profile saved');
  };

  const toggleQuickColumn = (target: FormMode | 'purchase', colId: string) => {
    updateWorkspace((prev) => {
      const list = prev.columnProfiles[target] || [];
      return {
        ...prev,
        columnProfiles: {
          ...prev.columnProfiles,
          [target]: list.map((c) => (c.id === colId && !c.mandatory ? { ...c, visible: !c.visible } : c)),
        },
      };
    });
  };

  const addCustomColumn = (target: ColumnTarget, label: string) => {
    const id = `custom_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-3)}`;
    updateWorkspace((prev) => {
      const list = prev.columnProfiles[target] || [];
      return {
        ...prev,
        columnProfiles: {
          ...prev.columnProfiles,
          [target]: [
            ...list,
            { id, label, subtitle: 'Custom Field · Editable', visible: true, isCustom: true },
          ],
        },
      };
    });
    showToast(`Added custom column "${label}"`);
  };

  const saveLetterPad = (data: LetterPadData) => {
    updateWorkspace((prev) => ({ ...prev, letterPad: data }));
    showToast('Letter Pad saved');
  };

  const updateChallan = (challan: DeliveryChallanRecord) => {
    updateWorkspace((prev) => ({
      ...prev,
      challans: prev.challans.map((c) => (c.id === challan.id ? challan : c)),
    }));
  };

  const convertQuotationToInvoice = (quoteId: string) => {
    const quote = workspace.quotations.find((q) => q.id === quoteId);
    if (!quote) return;
    const customer = workspace.customers[0];
    const nextNum = 420 + workspace.salesInvoices.length;
    const newInv = saveSalesInvoice({
      invoiceNo: `${activeFirm.invoicePrefix}0${nextNum}`,
      date: '05/12/2026',
      formMode: 'surgical',
      supplyType: 'intra',
      taxMode: 'excl',
      customerId: customer?.id ?? 'cust-citycare',
      customerName: quote.customerName,
      customerGstin: customer?.gstin ?? '27BBDCC4410P1Z1',
      customerDl: customer?.drugLicence ?? 'MH-TH2-20-7712',
      paymentMode: 'Credit',
      items: quote.items.map((qi, idx) => ({
        id: `qconv-${idx}`,
        medicineId: `sup-${idx}`,
        medicineName: qi.name,
        code: `SUP0${idx + 1}`,
        mfg: 'MedGuard',
        pack: qi.pack,
        batchNo: `LOT${240 + idx}`,
        expiry: '12/2028',
        hsn: '90189099',
        oldMrp: qi.rate,
        mrp: qi.rate * 1.15,
        qty: qi.qty,
        freeQty: 0,
        rate: qi.rate,
        genDiscPercent: qi.discPercent,
        splDiscPercent: 0,
        gstPercent: 12,
        schedule: 'OTC',
      })),
      grossAmount: quote.totalAmount,
      genDiscountAmt: 0,
      splDiscountAmt: 0,
      taxableValue: quote.totalAmount,
      cgstAmt: quote.totalAmount * 0.06,
      sgstAmt: quote.totalAmount * 0.06,
      igstAmt: 0,
      roundOff: 0,
      grandTotal: Math.round(quote.totalAmount * 1.12),
    });
    setDocHubTab('invoice');
    showToast(`Converted ${quote.quoteNo} into ${newInv.invoiceNo}`);
  };

  const addReturnNote = (note: Omit<ReturnNoteRecord, 'id'>) => {
    const created: ReturnNoteRecord = { ...note, id: `rn-${Date.now()}` };
    updateWorkspace((prev) => {
      const delta = created.type === 'credit' ? created.qty : -created.qty;
      const updatedBatches = prev.batches.map((b) =>
        b.batchNo.toLowerCase() === created.batchNo.toLowerCase()
          ? { ...b, returnsAdj: b.returnsAdj + delta, avail: Math.max(0, b.avail + delta) }
          : b
      );
      return {
        ...prev,
        returnNotes: [created, ...prev.returnNotes],
        batches: updatedBatches,
      };
    });
    showToast(`Created ${created.noteNo}`);
  };

  const updateQuickActionIds = (ids: string[]) => {
    updateWorkspace((prev) => ({ ...prev, quickActionIds: ids }));
    showToast('Dashboard Quick Actions updated');
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    const freshWorkspaces = createInitialWorkspaces();
    setFirms(INITIAL_FIRMS);
    setActiveFirmIdState(INITIAL_FIRMS[0].id);
    setWorkspaces(freshWorkspaces);
    setSelectedCustomerId(freshWorkspaces[INITIAL_FIRMS[0].id].customers[0].id);
    setSelectedSupplierId(freshWorkspaces[INITIAL_FIRMS[0].id].suppliers[0].id);
    setSelectedInvoiceId(freshWorkspaces[INITIAL_FIRMS[0].id].salesInvoices[0].id);
    showToast('Demo data restored');
  };

  return (
    <AppContext.Provider
      value={{
        screen,
        navigate,
        firms,
        activeFirmId: activeFirm.id,
        activeFirm,
        workspace,
        setActiveFirm,
        saveFirmProfile,
        darkMode,
        toggleDarkMode,
        language,
        toggleLanguage,
        t,
        selectedCustomerId,
        setSelectedCustomerId,
        selectedSupplierId,
        setSelectedSupplierId,
        selectedInvoiceId,
        setSelectedInvoiceId,
        editingMedicineId,
        setEditingMedicineId,
        docHubTab,
        setDocHubTab,
        stockFilter,
        setStockFilter,
        scannedDraft,
        setScannedDraft,
        printThemeId,
        setPrintThemeId,
        saveSalesInvoice,
        savePurchaseEntry,
        saveMedicine,
        adjustBatchStock,
        addCustomer,
        addSupplier,
        recordCustomerPayment,
        recordSupplierPayment,
        saveColumnProfile,
        toggleQuickColumn,
        addCustomColumn,
        saveLetterPad,
        updateChallan,
        convertQuotationToInvoice,
        addReturnNote,
        updateQuickActionIds,
        resetDemoData,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
