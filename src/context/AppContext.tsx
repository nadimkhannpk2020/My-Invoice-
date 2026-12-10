import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  BatchStockItem,
  ColumnConfig,
  ColumnTarget,
  Customer,
  DeliveryChallanRecord,
  FirmIndustryType,
  FirmProfile,
  FirmWorkspaceData,
  FormMode,
  isPharmacyFirm,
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
import {
  createInitialWorkspaces,
  getDefaultColumnProfilesForFirm,
  INITIAL_FIRMS,
} from '../data/seedData';
import {
  DEFAULT_FINANCIAL_YEARS,
  getFinancialYearFromDate,
  normalizeFyLabel,
} from '../utils/dateFyUtils';
import { getUiStyleById, UiAccentId } from '../data/uiThemes';
import { InvoiceAccentId } from '../data/invoiceTemplates';
import { triggerHaptic } from '../utils/haptics';

const STORAGE_KEY = 'my_invoice_erp_state_v1';

interface AppContextValue {
  screen: ScreenId;
  navigate: (screen: ScreenId, opts?: { customerId?: string; supplierId?: string; invoiceId?: string; medicineId?: string | null; docHubTab?: DocHubTab; stockFilter?: StockFilter; openAddModal?: boolean; complianceTab?: ComplianceHubTab; openDocPreview?: boolean }) => void;
  pendingQuickAddScreen: ScreenId | null;
  clearPendingQuickAdd: () => void;
  firms: FirmProfile[];
  activeFirmId: string;
  activeFirm: FirmProfile;
  isPharmacy: boolean;
  itemLabel: string;
  itemNameLabel: string;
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
  pendingDocPreview: boolean;
  clearPendingDocPreview: () => void;
  complianceTab: ComplianceHubTab;
  setComplianceTab: (tab: ComplianceHubTab) => void;
  stockFilter: StockFilter;
  setStockFilter: (f: StockFilter) => void;
  scannedDraft: ScannedPurchaseDraft | null;
  setScannedDraft: (draft: ScannedPurchaseDraft | null) => void;
  printThemeId: string;
  setPrintThemeId: (id: string) => void;
  printColorId: InvoiceAccentId;
  setPrintColorId: (id: InvoiceAccentId) => void;
  uiStyleId: string;
  setUiStyleId: (id: string) => void;
  uiAccentId: UiAccentId;
  setUiAccentId: (id: UiAccentId) => void;
  saveSuccessBanner: { id: number; title: string; subtitle?: string } | null;
  triggerSaveSuccess: (title: string, subtitle?: string) => void;

  // Actions
  saveSalesInvoice: (inv: Omit<SalesInvoiceRecord, 'id'>) => SalesInvoiceRecord;
  savePurchaseEntry: (pur: Omit<PurchaseEntryRecord, 'id'>) => PurchaseEntryRecord;
  saveMedicine: (med: Omit<MedicineItem, 'id'>, existingId?: string | null) => MedicineItem;
  adjustBatchStock: (batchId: string, delta: number, reason: string) => void;
  updateBatchRack: (batchId: string, rackLocation: string) => void;
  addCustomer: (cust: Omit<Customer, 'id' | 'currentBalance'>) => Customer;
  updateCustomer: (id: string, patch: Omit<Customer, 'id' | 'currentBalance'>) => Customer | null;
  deleteCustomer: (id: string) => void;
  addSupplier: (sup: Omit<Supplier, 'id' | 'currentBalance'>) => Supplier;
  recordCustomerPayment: (customerId: string, amount: number, mode: PaymentMode, refNo?: string) => void;
  recordSupplierPayment: (supplierId: string, amount: number, mode: string, refNo?: string) => void;
  saveColumnProfile: (target: ColumnTarget, columns: ColumnConfig[]) => void;
  toggleQuickColumn: (target: FormMode | 'purchase', colId: string) => void;
  addCustomColumn: (target: ColumnTarget, label: string) => ColumnConfig;
  removeCustomColumn: (target: ColumnTarget, colId: string) => void;
  saveLetterPad: (data: LetterPadData) => void;
  saveQuotation: (quote: QuotationRecord) => QuotationRecord;
  saveChallan: (challan: DeliveryChallanRecord) => DeliveryChallanRecord;
  updateChallan: (challan: DeliveryChallanRecord) => void;
  createChallanFromInvoice: (
    invoice: SalesInvoiceRecord,
    opts: { challanNo?: string; date: string; vehicleNo: string; receiverName: string }
  ) => DeliveryChallanRecord;
  convertQuotationToInvoice: (quoteId: string) => void;
  addReturnNote: (note: Omit<ReturnNoteRecord, 'id'>) => void;
  updateQuickActionIds: (ids: string[]) => void;
  activeFy: string;
  availableFys: string[];
  setActiveFy: (fy: string) => void;
  addCustomFy: (rawFy: string) => string;
  resetDemoData: () => void;
  lastSavedAt: string;
  saveStateNow: () => void;
  exportBackupPayload: () => PersistedState;
  importBackupPayload: (payload: PersistedState) => boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

export type DocHubTab = 'invoice' | 'quotation' | 'challan' | 'credit' | 'debit' | 'letterpad';
export type ComplianceHubTab = 'H_H1' | 'X' | 'batch-expiry' | 'traceability';
export type StockFilter = 'all' | 'near-expiry' | 'low-stock' | 'expired';

export interface PersistedState {
  firms: FirmProfile[];
  activeFirmId: string;
  workspaces: Record<string, FirmWorkspaceData>;
  darkMode: boolean;
  language: 'en' | 'hi';
  printThemeId: string;
  printColorId?: InvoiceAccentId;
  uiStyleId?: string;
  uiAccentId?: UiAccentId;
  activeFy?: string;
  customFys?: string[];
}

function createEmptyWorkspace(
  firmName = 'Business Firm',
  drugLicence = '',
  firmType: FirmIndustryType = 'general'
): FirmWorkspaceData {
  return {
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
      body: `This letter is issued by ${firmName}${firmType === 'pharmacy' && drugLicence ? ` (${drugLicence})` : ''}.`,
      date: '05/12/2026',
    },
    ledgerEntries: [],
    complianceRecords: [],
    columnProfiles: getDefaultColumnProfilesForFirm(firmType),
    monthlyChart: [
      { month: 'Jul', salesLakhs: 0, purchaseLakhs: 0 },
      { month: 'Aug', salesLakhs: 0, purchaseLakhs: 0 },
      { month: 'Sep', salesLakhs: 0, purchaseLakhs: 0 },
      { month: 'Oct', salesLakhs: 0, purchaseLakhs: 0 },
      { month: 'Nov', salesLakhs: 0, purchaseLakhs: 0 },
      { month: 'Dec', salesLakhs: 0, purchaseLakhs: 0 },
    ],
    quickActionIds:
      firmType === 'pharmacy'
        ? [
            'new-sales',
            'purchase',
            'stock-batch',
            'add-item',
            'ledgers',
            'docs-notes',
            'inspector',
            'reports',
          ]
        : [
            'new-sales',
            'purchase',
            'stock-batch',
            'add-item',
            'ledgers',
            'docs-notes',
            'reports',
          ],
  };
}

function normalizeAndMigrateState(parsed: PersistedState): PersistedState {
  const seedWorkspaces = createInitialWorkspaces();
  const existingFirms = parsed.firms.map((f, idx): FirmProfile => {
    const slot = (f.slotNumber || idx + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    const inferredType: FirmIndustryType =
      f.firmType ||
      (slot === 1 || slot === 6 ? 'pharmacy' : slot === 4 || slot === 8 ? 'autoparts' : 'general');
    return {
      ...f,
      slotNumber: slot,
      firmType: inferredType,
      drugLicence: inferredType === 'pharmacy' ? f.drugLicence || '' : '',
      printBankDetails: typeof f.printBankDetails === 'boolean' ? f.printBankDetails : true,
    };
  });

  const mergedFirms: FirmProfile[] = [...existingFirms];
  const mergedWorkspaces: Record<string, FirmWorkspaceData> = { ...parsed.workspaces };

  // Ensure all 8 firm slots exist (migrating older 2-firm, 3-firm, or 5-firm localStorage seamlessly)
  for (const seedFirm of INITIAL_FIRMS) {
    const slotTaken = mergedFirms.some(
      (f) => f.id === seedFirm.id || f.slotNumber === seedFirm.slotNumber
    );
    if (!slotTaken && mergedFirms.length < 8) {
      mergedFirms.push(seedFirm);
      if (!mergedWorkspaces[seedFirm.id]) {
        mergedWorkspaces[seedFirm.id] = seedWorkspaces[seedFirm.id];
      }
    }
  }

  // Ensure every firm has a workspace and up-to-date purchase columns (pack, rackLocation, drugSchedule)
  for (const f of mergedFirms) {
    const fType: FirmIndustryType =
      f.firmType ||
      (f.slotNumber === 1 || f.slotNumber === 6
        ? 'pharmacy'
        : f.slotNumber === 4 || f.slotNumber === 8
          ? 'autoparts'
          : 'general');
    if (!mergedWorkspaces[f.id]) {
      mergedWorkspaces[f.id] =
        seedWorkspaces[f.id] || createEmptyWorkspace(f.name, f.drugLicence, fType);
    } else {
      const ws = mergedWorkspaces[f.id];
      const purCols = ws.columnProfiles?.purchase || [];
      const hasPack = purCols.some((c) => c.id === 'pack');
      const hasRack = purCols.some((c) => c.id === 'rackLocation');
      const hasSchedule = purCols.some((c) => c.id === 'drugSchedule');
      const hasOldMrp = purCols.some((c) => c.id === 'oldMrp');
      if (!hasPack || !hasRack || !hasSchedule || !hasOldMrp) {
        const updatedPurCols = purCols.map((c) =>
          c.id === 'batchExpiry' ? { ...c, mandatory: false } : c
        );
        if (!hasPack) {
          updatedPurCols.splice(1, 0, {
            id: 'pack',
            label: fType === 'pharmacy' ? 'Pack' : 'Pack / Unit',
            subtitle: 'Optional · Strip / Box',
            visible: true,
          });
        }
        if (!hasRack) {
          const insertIdx = Math.min(3, updatedPurCols.length);
          updatedPurCols.splice(insertIdx, 0, {
            id: 'rackLocation',
            label: 'Rack / Shelf',
            subtitle: 'Optional · Storage Bin',
            visible: true,
          });
        }
        if (!hasOldMrp) {
          const mrpIdx = updatedPurCols.findIndex((c) => c.id === 'mrp');
          const oldMrpCol: ColumnConfig = {
            id: 'oldMrp',
            label: 'Old MRP (₹)',
            subtitle: 'Optional · Previous Printed MRP',
            visible: true,
          };
          if (mrpIdx >= 0) {
            updatedPurCols.splice(mrpIdx, 0, oldMrpCol);
          } else {
            updatedPurCols.push(oldMrpCol);
          }
        }
        if (!hasSchedule) {
          updatedPurCols.push({
            id: 'drugSchedule',
            label: 'Drug Schedule',
            subtitle: fType === 'pharmacy' ? 'Optional · H / H1 / X / OTC' : 'Optional · Hidden for General/Auto',
            visible: fType === 'pharmacy',
          });
        }
        mergedWorkspaces[f.id] = {
          ...ws,
          columnProfiles: {
            ...ws.columnProfiles,
            purchase: updatedPurCols,
          },
        };
      }
    }
  }

  mergedFirms.sort((a, b) => a.slotNumber - b.slotNumber);
  const validActiveId = mergedFirms.some((f) => f.id === parsed.activeFirmId)
    ? parsed.activeFirmId
    : mergedFirms[0].id;

  return {
    ...parsed,
    firms: mergedFirms,
    activeFirmId: validActiveId,
    workspaces: mergedWorkspaces,
  };
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedState;
      if (parsed && Array.isArray(parsed.firms) && parsed.firms.length > 0 && parsed.workspaces) {
        return normalizeAndMigrateState(parsed);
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
  const [printColorId, setPrintColorId] = useState<InvoiceAccentId>(initial.printColorId || 'navy');
  const [uiStyleId, setUiStyleIdState] = useState<string>(initial.uiStyleId || 'modern-rounded');
  const [uiAccentId, setUiAccentId] = useState<UiAccentId>(
    (initial.uiAccentId as string) === 'parrot-green' ? 'light-green' : initial.uiAccentId || 'navy-blue'
  );
  const [activeFy, setActiveFyState] = useState<string>(
    initial.activeFy ? normalizeFyLabel(initial.activeFy) : 'FY 2026-27'
  );
  const [customFys, setCustomFys] = useState<string[]>(initial.customFys || []);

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
  const [pendingDocPreview, setPendingDocPreview] = useState<boolean>(false);
  const [complianceTab, setComplianceTab] = useState<ComplianceHubTab>('H_H1');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [scannedDraft, setScannedDraft] = useState<ScannedPurchaseDraft | null>(null);
  const [pendingQuickAddScreen, setPendingQuickAddScreen] = useState<ScreenId | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [saveSuccessBanner, setSaveSuccessBanner] = useState<{
    id: number;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  );

  const setUiStyleId = (id: string) => {
    setUiStyleIdState(id);
    const preset = getUiStyleById(id);
    if (preset.prefersDark) {
      setDarkMode(true);
    } else if (darkMode && (uiStyleId === 'dark-executive' || uiStyleId === 'midnight-indigo')) {
      setDarkMode(false);
    }
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-style', uiStyleId);
    document.documentElement.setAttribute('data-ui-accent', uiAccentId);
  }, [uiStyleId, uiAccentId]);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        firms,
        activeFirmId,
        workspaces,
        darkMode,
        language,
        printThemeId,
        printColorId,
        uiStyleId,
        uiAccentId,
        activeFy,
        customFys,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      setLastSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // ignore quota error
    }
  }, [firms, activeFirmId, workspaces, darkMode, language, printThemeId, printColorId, uiStyleId, uiAccentId, activeFy, customFys]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const triggerSaveSuccess = (title: string, subtitle?: string) => {
    const id = Date.now();
    setSaveSuccessBanner({ id, title, subtitle });
    triggerHaptic('success');
    window.setTimeout(() => {
      setSaveSuccessBanner((curr) => (curr?.id === id ? null : curr));
    }, 2200);
  };

  const activeFirm = useMemo(
    () => firms.find((f) => f.id === activeFirmId) || firms[0],
    [firms, activeFirmId]
  );

  const isPharmacy = useMemo(() => isPharmacyFirm(activeFirm), [activeFirm]);
  const itemLabel = isPharmacy ? 'Medicine' : 'Product';
  const itemNameLabel = isPharmacy ? 'Medicine Name' : 'Product Name';

  const workspace = useMemo(
    () =>
      workspaces[activeFirm.id] ||
      createEmptyWorkspace(
        activeFirm.name,
        activeFirm.drugLicence,
        activeFirm.firmType || (activeFirm.slotNumber === 1 ? 'pharmacy' : 'general')
      ),
    [workspaces, activeFirm]
  );

  const availableFys = useMemo(() => {
    const set = new Set<string>(DEFAULT_FINANCIAL_YEARS);
    firms.forEach((f) => {
      if (f.fy) set.add(normalizeFyLabel(f.fy));
    });
    customFys.forEach((fy) => {
      if (fy && fy !== 'ALL') set.add(normalizeFyLabel(fy));
    });
    workspace.salesInvoices.forEach((s) =>
      set.add(s.fy ? normalizeFyLabel(s.fy) : getFinancialYearFromDate(s.date))
    );
    workspace.purchaseEntries.forEach((p) =>
      set.add(p.fy ? normalizeFyLabel(p.fy) : getFinancialYearFromDate(p.date))
    );
    workspace.returnNotes.forEach((r) =>
      set.add(r.fy ? normalizeFyLabel(r.fy) : getFinancialYearFromDate(r.date))
    );
    if (activeFy && activeFy !== 'ALL') {
      set.add(normalizeFyLabel(activeFy));
    }
    return Array.from(set).sort();
  }, [firms, customFys, workspace.salesInvoices, workspace.purchaseEntries, workspace.returnNotes, activeFy]);

  const setActiveFy = (fy: string) => {
    const normalized = fy === 'ALL' ? 'ALL' : normalizeFyLabel(fy);
    setActiveFyState(normalized);
    if (normalized !== 'ALL' && !DEFAULT_FINANCIAL_YEARS.includes(normalized)) {
      setCustomFys((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    }
  };

  const addCustomFy = (rawFy: string): string => {
    const normalized = normalizeFyLabel(rawFy);
    setCustomFys((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setActiveFyState(normalized);
    showToast(`Switched Financial Year to ${normalized}`);
    return normalized;
  };

  const updateWorkspace = (updater: (prev: FirmWorkspaceData) => FirmWorkspaceData) => {
    setWorkspaces((prev) => ({
      ...prev,
      [activeFirm.id]: updater(
        prev[activeFirm.id] ||
          createEmptyWorkspace(
            activeFirm.name,
            activeFirm.drugLicence,
            activeFirm.firmType || (activeFirm.slotNumber === 1 ? 'pharmacy' : 'general')
          )
      ),
    }));
  };

  const clearPendingQuickAdd = () => setPendingQuickAddScreen(null);
  const clearPendingDocPreview = () => setPendingDocPreview(false);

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
    if (opts?.complianceTab) setComplianceTab(opts.complianceTab);
    if (opts?.openDocPreview) setPendingDocPreview(true);
    if (opts?.stockFilter) setStockFilter(opts.stockFilter);
    setPendingQuickAddScreen(opts?.openAddModal ? nextScreen : null);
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
    const resolvedType: FirmIndustryType =
      firm.firmType ||
      (firm.slotNumber === 1 || firm.slotNumber === 6
        ? 'pharmacy'
        : firm.slotNumber === 4 || firm.slotNumber === 8
          ? 'autoparts'
          : 'general');
    const cleanedCustomFields = (firm.customFields || [])
      .map((cf) => ({
        id: cf.id || `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: cf.label.trim(),
        value: cf.value.trim(),
      }))
      .filter((cf) => cf.label || cf.value);
    const normalizedFirm: FirmProfile = {
      ...firm,
      firmType: resolvedType,
      drugLicence: resolvedType === 'pharmacy' ? firm.drugLicence : '',
      jurisdiction: firm.jurisdiction?.trim() || '',
      bankName: firm.bankName?.trim() || '',
      bankAccount: firm.bankAccount?.trim() || '',
      bankIfsc: firm.bankIfsc?.trim().toUpperCase() || '',
      bankBranch: firm.bankBranch?.trim() || '',
      printBankDetails: typeof firm.printBankDetails === 'boolean' ? firm.printBankDetails : true,
      customFields: cleanedCustomFields,
    };
    setFirms((prev) => {
      const exists = prev.some((f) => f.id === normalizedFirm.id);
      if (exists) {
        return prev.map((f) => (f.id === normalizedFirm.id ? normalizedFirm : f));
      }
      return [...prev, normalizedFirm];
    });
    setWorkspaces((prev) => {
      if (prev[normalizedFirm.id]) return prev;
      return {
        ...prev,
        [normalizedFirm.id]: createEmptyWorkspace(
          normalizedFirm.name,
          normalizedFirm.drugLicence,
          resolvedType
        ),
      };
    });
    showToast(`Saved profile for ${normalizedFirm.name}`);
    triggerSaveSuccess('Business Profile Saved!', normalizedFirm.name);
  };

  const toggleDarkMode = () => setDarkMode((d) => !d);
  const toggleLanguage = () => setLanguage((l) => (l === 'en' ? 'hi' : 'en'));
  const t = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const saveSalesInvoice = (inv: Omit<SalesInvoiceRecord, 'id'>): SalesInvoiceRecord => {
    const resolvedFy = inv.fy ? normalizeFyLabel(inv.fy) : getFinancialYearFromDate(inv.date);
    const newInv: SalesInvoiceRecord = { ...inv, fy: resolvedFy, id: `inv-${Date.now()}` };
    updateWorkspace((prev) => {
      const updatedBatches = [...prev.batches];
      const newMovements = [...prev.stockMovements];
      const newCompliance = [...prev.complianceRecords];

      for (const item of newInv.items) {
        const totalOut = item.qty + item.freeQty;
        let bIdx = updatedBatches.findIndex(
          (b) =>
            b.medicineId === item.medicineId &&
            b.batchNo.toLowerCase() === item.batchNo.toLowerCase()
        );
        if (bIdx < 0) {
          bIdx = updatedBatches.findIndex(
            (b) =>
              b.batchNo.toLowerCase() === item.batchNo.toLowerCase() ||
              b.medicineId === item.medicineId
          );
        }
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
            deltaText: `-${totalOut} ${isPharmacy ? 'Strips' : 'Units'}`,
            isPositive: false,
            detail: `${item.medicineName}${item.batchNo ? ` (${item.batchNo})` : ''} · Just now`,
            timestamp: 'Just now',
          });
        }
        if (
          isPharmacy &&
          (item.schedule === 'H1' || item.schedule === 'H' || item.schedule === 'X')
        ) {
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
            fy: resolvedFy,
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
          fy: resolvedFy,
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
    triggerSaveSuccess('Invoice Saved Successfully!', `${newInv.invoiceNo} · Stock & Ledger Updated`);
    return newInv;
  };

  const savePurchaseEntry = (pur: Omit<PurchaseEntryRecord, 'id'>): PurchaseEntryRecord => {
    const resolvedFy = pur.fy ? normalizeFyLabel(pur.fy) : getFinancialYearFromDate(pur.date);
    const newPur: PurchaseEntryRecord = { ...pur, fy: resolvedFy, id: `pur-${Date.now()}` };
    updateWorkspace((prev) => {
      const updatedMedicines = [...prev.medicines];
      const updatedBatches = [...prev.batches];
      const newMovements = [...prev.stockMovements];
      const newCompliance = [...prev.complianceRecords];

      for (const item of newPur.items) {
        const totalIn = item.qty + item.freeQty;

        // 1. Sync Medicine / Product Master (update existing or auto-create new item)
        const cleanRack = (item.rackLocation || '').trim().toUpperCase();
        let medIdx = updatedMedicines.findIndex(
          (m) =>
            m.id === item.medicineId ||
            m.name.toLowerCase() === item.medicineName.toLowerCase()
        );
        let resolvedMed: MedicineItem;
        if (medIdx >= 0) {
          const existingMed = updatedMedicines[medIdx];
          resolvedMed = {
            ...existingMed,
            oldMrp: item.oldMrp !== undefined && item.oldMrp > 0 ? item.oldMrp : existingMed.oldMrp,
            mrp: item.mrp || existingMed.mrp,
            purRate: item.purRate || existingMed.purRate,
            hsn: item.hsn || existingMed.hsn,
            gstPercent: item.gstPercent ?? existingMed.gstPercent,
            manufacturer: item.mfg || existingMed.manufacturer,
            pack: item.pack || existingMed.pack,
            rackLocation: cleanRack || existingMed.rackLocation || '',
            schedule:
              isPharmacy && item.schedule
                ? item.schedule
                : existingMed.schedule,
          };
          updatedMedicines[medIdx] = resolvedMed;
        } else {
          const newMedId = item.medicineId && !item.medicineId.startsWith('med-scan-')
            ? item.medicineId
            : `med-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          resolvedMed = {
            id: newMedId,
            name: item.medicineName,
            genericSalt: item.medicineName,
            code: `PRD${(updatedMedicines.length + 101).toString()}`,
            pack: item.pack || (isPharmacy ? '1x10' : '1 Pc'),
            manufacturer: item.mfg || (isPharmacy ? 'Pharma Mfg' : activeFirm.name),
            category: !isPharmacy
              ? activeFirm.firmType === 'autoparts'
                ? 'Auto Parts'
                : 'General Trade'
              : newPur.formMode === 'surgical'
                ? 'Surgical Supply'
                : newPur.formMode === 'general'
                  ? 'General Trade'
                  : 'Pharmaceuticals',
            hsn: item.hsn || (isPharmacy ? '30049099' : ''),
            gstPercent: item.gstPercent ?? 12,
            oldMrp: item.oldMrp && item.oldMrp > 0 ? item.oldMrp : item.mrp || 0,
            mrp: item.mrp || Math.round(item.purRate * 1.35 * 100) / 100,
            purRate: item.purRate,
            saleRate: Math.round(item.purRate * 1.15 * 100) / 100,
            schedule: isPharmacy && item.schedule ? item.schedule : 'None',
            barcode: '',
            rackLocation: cleanRack,
            minStock: 20,
            reorderLevel: 50,
            rxRequired: isPharmacy && (item.schedule === 'H' || item.schedule === 'H1' || item.schedule === 'X'),
            active: true,
            formType: isPharmacy ? newPur.formMode : 'general',
          };
          updatedMedicines.unshift(resolvedMed);
        }

        // 2. Sync Stock (Batch/Expiry & Rack/Shelf are optional!)
        const cleanBatch = (item.batchNo || '').trim();
        const cleanExpiry = (item.expiry || '').trim();
        const resolvedRack = cleanRack || resolvedMed.rackLocation || '';
        const bIdx = updatedBatches.findIndex(
          (b) =>
            (b.batchNo || '').toLowerCase() === cleanBatch.toLowerCase() &&
            (b.medicineId === resolvedMed.id ||
              b.medicineName.toLowerCase() === item.medicineName.toLowerCase())
        );
        if (bIdx >= 0) {
          const existing = updatedBatches[bIdx];
          updatedBatches[bIdx] = {
            ...existing,
            medicineId: resolvedMed.id,
            openPur: existing.openPur + totalIn,
            avail: existing.avail + totalIn,
            mrp: item.mrp || existing.mrp,
            ptr: item.purRate || existing.ptr,
            expiry: cleanExpiry || existing.expiry,
            rackLocation: resolvedRack || existing.rackLocation || '',
          };
        } else {
          updatedBatches.unshift({
            id: `bat-${Date.now()}-${item.id}`,
            medicineId: resolvedMed.id,
            medicineName: resolvedMed.name,
            manufacturer: item.mfg || resolvedMed.manufacturer || '',
            batchNo: cleanBatch,
            expiry: cleanExpiry,
            rackLocation: resolvedRack,
            openPur: totalIn,
            soldFree: 0,
            returnsAdj: 0,
            avail: totalIn,
            mrp: item.mrp || resolvedMed.mrp,
            ptr: item.purRate,
            fefoRank: 1,
          });
        }

        // 3. Log Stock Movement
        newMovements.unshift({
          id: `mov-${Date.now()}-${item.id}`,
          title: `Purchase ${newPur.purchaseNo}`,
          deltaText: `+${totalIn} ${isPharmacy ? 'Strips' : 'Units'}`,
          isPositive: true,
          detail: `${item.medicineName}${cleanBatch ? ` (${cleanBatch})` : ''} · Just now`,
          timestamp: 'Just now',
        });

        // 4. Sync Drug Schedule Compliance Register ONLY for Pharmacy firm with H1 / H / X
        const itemSchedule = item.schedule || resolvedMed.schedule;
        if (
          isPharmacy &&
          (itemSchedule === 'H1' || itemSchedule === 'H' || itemSchedule === 'X')
        ) {
          newCompliance.unshift({
            id: `comp-pur-${Date.now()}-${item.id}`,
            date: newPur.date.slice(0, 8),
            invoiceNo: newPur.supplierInvNo || newPur.purchaseNo,
            medicineName: resolvedMed.name,
            batchNo: cleanBatch || 'N/A',
            buyerName: `Purchase · ${newPur.supplierName}`,
            prescriber: newPur.supplierDl || 'Supplier DL on file',
            qty: totalIn,
            schedule: itemSchedule,
            recordType: 'purchase',
            fy: resolvedFy,
          });
        }
      }

      // 5. Sync Supplier Balance & Ledger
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
          fy: resolvedFy,
        },
        ...prev.ledgerEntries,
      ];

      return {
        ...prev,
        medicines: updatedMedicines,
        purchaseEntries: [newPur, ...prev.purchaseEntries],
        batches: updatedBatches,
        stockMovements: newMovements.slice(0, 30),
        suppliers: updatedSuppliers,
        ledgerEntries: newLedger,
        complianceRecords: newCompliance,
      };
    });
    showToast(`Posted ${newPur.purchaseNo} to ${itemLabel} Master, Stock & Supplier Ledger`);
    triggerSaveSuccess('Purchase Entry Saved!', `${newPur.purchaseNo} · Batch Stock Added`);
    return newPur;
  };

  const saveMedicine = (med: Omit<MedicineItem, 'id'>, existingId?: string | null): MedicineItem => {
    const cleanRack = (med.rackLocation || '').trim().toUpperCase();
    const saved: MedicineItem = {
      ...med,
      rackLocation: cleanRack,
      id: existingId || `med-${Date.now()}`,
    };
    updateWorkspace((prev) => {
      const exists = prev.medicines.some((m) => m.id === saved.id);
      const updatedBatches = prev.batches.map((b) =>
        b.medicineId === saved.id
          ? {
              ...b,
              medicineName: saved.name,
              manufacturer: saved.manufacturer || b.manufacturer,
              rackLocation: cleanRack || b.rackLocation || '',
            }
          : b
      );
      return {
        ...prev,
        medicines: exists
          ? prev.medicines.map((m) => (m.id === saved.id ? saved : m))
          : [saved, ...prev.medicines],
        batches: updatedBatches,
      };
    });
    setEditingMedicineId(null);
    showToast(`Saved ${saved.name} to ${itemLabel} Master`);
    triggerSaveSuccess(
      existingId ? `${itemLabel} Updated!` : `${itemLabel} Added!`,
      saved.name
    );
    return saved;
  };

  const adjustBatchStock = (batchId: string, delta: number, reason: string) => {
    if (!delta || Number.isNaN(delta)) return;
    const unitLabel = isPharmacy ? 'Strips' : 'Units';
    updateWorkspace((prev) => {
      const batch = prev.batches.find((b) => b.id === batchId);
      if (!batch) return prev;
      const nextAvail = Math.max(0, batch.avail + delta);
      const appliedDelta = nextAvail - batch.avail;
      return {
        ...prev,
        batches: prev.batches.map((b) =>
          b.id === batchId
            ? { ...b, returnsAdj: b.returnsAdj + appliedDelta, avail: nextAvail }
            : b
        ),
        stockMovements: [
          {
            id: `mov-${Date.now()}`,
            title: `${delta > 0 ? 'Add Stock' : 'Reduce Stock'} (${reason.trim() || 'Manual Adjustment'})`,
            deltaText: `${appliedDelta >= 0 ? '+' : ''}${appliedDelta} ${unitLabel}`,
            isPositive: appliedDelta >= 0,
            detail: `${batch.medicineName}${batch.batchNo ? ` (${batch.batchNo})` : ''} · Avail now ${nextAvail}`,
            timestamp: 'Just now',
          },
          ...prev.stockMovements.slice(0, 29),
        ],
      };
    });
    showToast(
      delta > 0
        ? `Added +${delta} ${unitLabel} to batch stock`
        : `Reduced ${Math.abs(delta)} ${unitLabel} from batch stock`
    );
  };

  const updateBatchRack = (batchId: string, rackLocation: string) => {
    const cleanRack = rackLocation.trim().toUpperCase();
    updateWorkspace((prev) => {
      const batch = prev.batches.find((b) => b.id === batchId);
      if (!batch) return prev;
      return {
        ...prev,
        batches: prev.batches.map((b) =>
          b.id === batchId ? { ...b, rackLocation: cleanRack } : b
        ),
        medicines: prev.medicines.map((m) =>
          m.id === batch.medicineId ? { ...m, rackLocation: cleanRack } : m
        ),
      };
    });
    showToast(cleanRack ? `Assigned Rack / Shelf ${cleanRack}` : 'Cleared Rack / Shelf location');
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
    triggerSaveSuccess('Customer Saved', created.name);
    return created;
  };

  const updateCustomer = (
    id: string,
    patch: Omit<Customer, 'id' | 'currentBalance'>
  ): Customer | null => {
    const existing = workspace.customers.find((c) => c.id === id);
    if (!existing) return null;
    const balDelta = patch.openingBalance - existing.openingBalance;
    const nextBalance = Math.max(0, existing.currentBalance + balDelta);
    const updated: Customer = {
      ...existing,
      ...patch,
      id: existing.id,
      currentBalance: nextBalance,
      status: patch.creditLimit > 0 && nextBalance > patch.creditLimit ? 'Overdue' : 'Active',
    };
    updateWorkspace((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === id ? updated : c)),
    }));
    showToast(`Updated customer ${updated.name}`);
    triggerSaveSuccess('Customer Updated', updated.name);
    return updated;
  };

  const deleteCustomer = (id: string) => {
    const existing = workspace.customers.find((c) => c.id === id);
    if (!existing) return;
    updateWorkspace((prev) => ({
      ...prev,
      customers: prev.customers.filter((c) => c.id !== id),
    }));
    if (selectedCustomerId === id) {
      const remaining = workspace.customers.filter((c) => c.id !== id);
      setSelectedCustomerId(remaining[0]?.id ?? '');
    }
    showToast(`Deleted customer ${existing.name}`);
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
    triggerSaveSuccess('Supplier Saved', created.name);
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
    triggerSaveSuccess('Payment Received!', `₹${amount.toLocaleString('en-IN')} · ${mode}`);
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
    triggerSaveSuccess('Supplier Payout Recorded!', `₹${amount.toLocaleString('en-IN')} · ${mode}`);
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

  const addCustomColumn = (target: ColumnTarget, label: string): ColumnConfig => {
    const cleanLabel = label.trim();
    const id = `custom_${cleanLabel.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-4)}`;
    const newCol: ColumnConfig = {
      id,
      label: cleanLabel,
      subtitle: 'Custom Column · Active on Form & Invoice',
      visible: true,
      isCustom: true,
    };
    updateWorkspace((prev) => {
      const list = prev.columnProfiles[target] || [];
      return {
        ...prev,
        columnProfiles: {
          ...prev.columnProfiles,
          [target]: [...list, newCol],
        },
      };
    });
    showToast(`Created custom column "${cleanLabel}"`);
    return newCol;
  };

  const removeCustomColumn = (target: ColumnTarget, colId: string) => {
    updateWorkspace((prev) => {
      const list = prev.columnProfiles[target] || [];
      return {
        ...prev,
        columnProfiles: {
          ...prev.columnProfiles,
          [target]: list.filter((c) => c.id !== colId || !c.isCustom),
        },
      };
    });
    showToast('Removed custom column');
  };

  const saveLetterPad = (data: LetterPadData) => {
    updateWorkspace((prev) => ({ ...prev, letterPad: data }));
    showToast('Letter Pad saved');
    triggerSaveSuccess('Letter Pad Saved!', data.toSubject || activeFirm.name);
  };

  const saveQuotation = (quote: QuotationRecord): QuotationRecord => {
    const resolvedFy = quote.fy ? normalizeFyLabel(quote.fy) : activeFy === 'ALL' ? 'FY 2026-27' : activeFy;
    const saved: QuotationRecord = {
      ...quote,
      fy: resolvedFy,
      id: quote.id || `qt-${Date.now()}`,
    };
    updateWorkspace((prev) => {
      const exists = prev.quotations.some((q) => q.id === saved.id);
      return {
        ...prev,
        quotations: exists
          ? prev.quotations.map((q) => (q.id === saved.id ? saved : q))
          : [saved, ...prev.quotations],
      };
    });
    showToast(`Saved quotation ${saved.quoteNo}`);
    triggerSaveSuccess('Quotation Saved', saved.quoteNo);
    return saved;
  };

  const saveChallan = (challan: DeliveryChallanRecord): DeliveryChallanRecord => {
    const resolvedFy = challan.fy ? normalizeFyLabel(challan.fy) : getFinancialYearFromDate(challan.date);
    const saved: DeliveryChallanRecord = {
      ...challan,
      fy: resolvedFy,
      id: challan.id || `dc-${Date.now()}`,
    };
    updateWorkspace((prev) => {
      const exists = prev.challans.some((c) => c.id === saved.id);
      return {
        ...prev,
        challans: exists
          ? prev.challans.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...prev.challans],
      };
    });
    showToast(`Saved delivery challan ${saved.challanNo}`);
    triggerSaveSuccess('Challan Saved', saved.challanNo);
    return saved;
  };

  const updateChallan = (challan: DeliveryChallanRecord) => {
    updateWorkspace((prev) => ({
      ...prev,
      challans: prev.challans.map((c) => (c.id === challan.id ? challan : c)),
    }));
  };

  const createChallanFromInvoice = (
    invoice: SalesInvoiceRecord,
    opts: { challanNo?: string; date: string; vehicleNo: string; receiverName: string }
  ): DeliveryChallanRecord => {
    const nextNum = 88 + workspace.challans.length + 1;
    const challanNo = opts.challanNo?.trim() || `DC-2026-${String(nextNum).padStart(3, '0')}`;
    const created: DeliveryChallanRecord = {
      id: `dc-${Date.now()}`,
      challanNo,
      date: opts.date || invoice.date,
      vehicleNo: opts.vehicleNo.trim() || 'Pending Vehicle',
      receiverName: opts.receiverName.trim() || invoice.customerName,
      status: 'In Transit',
      sourceInvoiceNo: invoice.invoiceNo,
      fy: invoice.fy || getFinancialYearFromDate(opts.date || invoice.date),
      items: invoice.items.map((item, idx) => ({
        id: `dci-${Date.now()}-${idx}`,
        name: item.medicineName,
        batchNo: item.batchNo || 'STD',
        pack: item.pack || '1x10',
        qty: (Number(item.qty) || 0) + (Number(item.freeQty) || 0),
        status: 'Packed',
      })),
    };
    updateWorkspace((prev) => ({
      ...prev,
      challans: [created, ...prev.challans],
    }));
    setDocHubTab('challan');
    setPendingDocPreview(true);
    setScreen('billing-docs');
    showToast(`Generated ${created.challanNo} from ${invoice.invoiceNo}`);
    triggerSaveSuccess('Delivery Challan Created!', `${created.challanNo} from ${invoice.invoiceNo}`);
    return created;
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
    const resolvedFy = note.fy ? normalizeFyLabel(note.fy) : getFinancialYearFromDate(note.date);
    const created: ReturnNoteRecord = { ...note, fy: resolvedFy, id: `rn-${Date.now()}` };
    updateWorkspace((prev) => {
      const delta = created.type === 'credit' ? created.qty : -created.qty;
      const updatedBatches = prev.batches.map((b) =>
        b.batchNo.toLowerCase() === created.batchNo.toLowerCase()
          ? { ...b, returnsAdj: b.returnsAdj + delta, avail: Math.max(0, b.avail + delta) }
          : b
      );

      const newMovements = [
        {
          id: `mov-rn-${Date.now()}`,
          title: `${created.type === 'credit' ? 'Sales Return' : 'Purchase Return'} ${created.noteNo}`,
          deltaText: `${delta >= 0 ? '+' : ''}${delta} Strips`,
          isPositive: delta >= 0,
          detail: `${created.medicineName} (${created.batchNo}) · ${created.reason}`,
          timestamp: 'Just now',
        },
        ...prev.stockMovements,
      ].slice(0, 30);

      let updatedCustomers = prev.customers;
      let updatedSuppliers = prev.suppliers;
      const newLedger = [...prev.ledgerEntries];

      if (created.type === 'credit') {
        const cust = prev.customers.find(
          (c) =>
            c.name.toLowerCase() === created.partyName.toLowerCase() ||
            c.name.toLowerCase().includes(created.partyName.toLowerCase())
        );
        if (cust) {
          const nextBal = Math.max(0, cust.currentBalance - created.amount);
          updatedCustomers = prev.customers.map((c) =>
            c.id === cust.id
              ? { ...c, currentBalance: nextBal, status: nextBal > c.creditLimit ? 'Overdue' : 'Active' }
              : c
          );
          newLedger.unshift({
            id: `le-cn-${Date.now()}`,
            partyId: cust.id,
            partyType: 'customer',
            date: created.date,
            refNo: created.noteNo,
            particulars: `Credit Note · ${created.reason}`,
            amount: created.amount,
            drCr: 'Cr',
            balanceAfter: nextBal,
          });
        }
      } else {
        const sup = prev.suppliers.find(
          (s) =>
            s.name.toLowerCase() === created.partyName.toLowerCase() ||
            s.name.toLowerCase().includes(created.partyName.toLowerCase())
        );
        if (sup) {
          const nextBal = Math.max(0, sup.currentBalance - created.amount);
          updatedSuppliers = prev.suppliers.map((s) =>
            s.id === sup.id ? { ...s, currentBalance: nextBal } : s
          );
          newLedger.unshift({
            id: `le-dn-${Date.now()}`,
            partyId: sup.id,
            partyType: 'supplier',
            date: created.date,
            refNo: created.noteNo,
            particulars: `Debit Note · ${created.reason}`,
            amount: created.amount,
            drCr: 'Dr',
            balanceAfter: nextBal,
          });
        }
      }

      return {
        ...prev,
        returnNotes: [created, ...prev.returnNotes],
        batches: updatedBatches,
        stockMovements: newMovements,
        customers: updatedCustomers,
        suppliers: updatedSuppliers,
        ledgerEntries: newLedger,
      };
    });
    showToast(`Posted ${created.noteNo} · Stock & Ledger updated`);
    triggerSaveSuccess('Return Note Saved', created.noteNo);
  };

  const updateQuickActionIds = (ids: string[]) => {
    updateWorkspace((prev) => ({ ...prev, quickActionIds: ids }));
    showToast('Dashboard Quick Actions updated');
  };

  const saveStateNow = () => {
    try {
      const payload: PersistedState = {
        firms,
        activeFirmId,
        workspaces,
        darkMode,
        language,
        printThemeId,
        printColorId,
        uiStyleId,
        uiAccentId,
        activeFy,
        customFys,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      const now = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      setLastSavedAt(now);
      showToast(`All ${firms.length} firm workspaces saved locally (${now})`);
      triggerSaveSuccess('Workspace Saved', `All ${firms.length} firms synced locally`);
    } catch {
      showToast('Unable to write to local storage — export a JSON/Excel backup');
    }
  };

  const exportBackupPayload = (): PersistedState => ({
    firms,
    activeFirmId,
    workspaces,
    darkMode,
    language,
    printThemeId,
    printColorId,
    uiStyleId,
    uiAccentId,
    activeFy,
    customFys,
  });

  const importBackupPayload = (payload: PersistedState): boolean => {
    if (!payload || !Array.isArray(payload.firms) || payload.firms.length === 0 || !payload.workspaces) {
      showToast('Invalid backup file format');
      return false;
    }
    setFirms(payload.firms);
    const nextFirmId = payload.firms.some((f) => f.id === payload.activeFirmId)
      ? payload.activeFirmId
      : payload.firms[0].id;
    setActiveFirmIdState(nextFirmId);
    setWorkspaces(payload.workspaces);
    if (typeof payload.darkMode === 'boolean') setDarkMode(payload.darkMode);
    if (payload.language === 'en' || payload.language === 'hi') setLanguage(payload.language);
    if (payload.printThemeId) setPrintThemeId(payload.printThemeId);
    if (payload.printColorId) setPrintColorId(payload.printColorId);
    if (payload.uiStyleId) setUiStyleIdState(payload.uiStyleId);
    if (payload.uiAccentId) setUiAccentId(payload.uiAccentId);
    if (payload.activeFy) setActiveFyState(normalizeFyLabel(payload.activeFy));
    if (Array.isArray(payload.customFys)) setCustomFys(payload.customFys);
    const nextWs = payload.workspaces[nextFirmId];
    setSelectedCustomerId(nextWs?.customers?.[0]?.id ?? '');
    setSelectedSupplierId(nextWs?.suppliers?.[0]?.id ?? '');
    setSelectedInvoiceId(nextWs?.salesInvoices?.[0]?.id ?? '');
    showToast(`Restored backup with ${payload.firms.length} isolated firm(s)`);
    return true;
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    const freshWorkspaces = createInitialWorkspaces();
    setFirms(INITIAL_FIRMS);
    setActiveFirmIdState(INITIAL_FIRMS[0].id);
    setWorkspaces(freshWorkspaces);
    setActiveFyState('FY 2026-27');
    setCustomFys([]);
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
        pendingQuickAddScreen,
        clearPendingQuickAdd,
        firms,
        activeFirmId: activeFirm.id,
        activeFirm,
        isPharmacy,
        itemLabel,
        itemNameLabel,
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
        pendingDocPreview,
        clearPendingDocPreview,
        complianceTab,
        setComplianceTab,
        stockFilter,
        setStockFilter,
        scannedDraft,
        setScannedDraft,
        printThemeId,
        setPrintThemeId,
        printColorId,
        setPrintColorId,
        uiStyleId,
        setUiStyleId,
        uiAccentId,
        setUiAccentId,
        saveSuccessBanner,
        triggerSaveSuccess,
        saveSalesInvoice,
        savePurchaseEntry,
        saveMedicine,
        adjustBatchStock,
        updateBatchRack,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addSupplier,
        recordCustomerPayment,
        recordSupplierPayment,
        saveColumnProfile,
        toggleQuickColumn,
        addCustomColumn,
        removeCustomColumn,
        saveLetterPad,
        saveQuotation,
        saveChallan,
        updateChallan,
        createChallanFromInvoice,
        convertQuotationToInvoice,
        addReturnNote,
        updateQuickActionIds,
        activeFy,
        availableFys,
        setActiveFy,
        addCustomFy,
        resetDemoData,
        lastSavedAt,
        saveStateNow,
        exportBackupPayload,
        importBackupPayload,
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
