import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatchStockItem,
  ColumnConfig,
  ColumnTarget,
  Customer,
  DeliveryChallanRecord,
  FirmAccessDescriptor,
  FirmAccessRole,
  FirmIndustryType,
  FirmProfile,
  FirmWorkspaceData,
  FormMode,
  FormUnlockStatus,
  isPharmacyFirm,
  LetterPadData,
  MedicineItem,
  PaymentMode,
  PurchaseEntryRecord,
  QuotationRecord,
  RemoteAppSettings,
  ReturnNoteRecord,
  SalesInvoiceRecord,
  ScannedPurchaseDraft,
  ScreenId,
  SharedAccessRecord,
  Supplier,
  UserAdminGrant,
  UserEntitlements,
  VisitingCardRecord,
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
import {
  applySalesStockDeduction,
  findDuplicatePurchaseBill,
  findDuplicateSalesInvoice,
  findExactBatchIndex,
  normText,
  reversePurchaseStockImpact,
  reverseSalesStockImpact,
  syncMedicinesWithBatches,
} from '../utils/stockSyncUtils';
import { useAuth } from './AuthContext';
import {
  buildMetaFingerprint,
  CloudSyncState,
  loadUserCloudState,
  pushChangedCloudState,
  pushFullCloudState,
  pushSharedFirmWorkspace,
  SESSION_CLIENT_ID,
  subscribeSharedFirmWorkspace,
  subscribeUserCloudState,
} from '../services/cloudSyncService';
import {
  addProEmailToAdmins,
  buildSharedWorkspaceKey,
  computeUserEntitlements,
  DEFAULT_APP_DOWNLOAD_LINK,
  fetchSharedFirmsForMember,
  isRootMasterAdminEmail,
  removeProEmailFromAdmins,
  saveAppDownloadLinkToAdmins,
  subscribeAdminConfig,
  subscribeSharedFirmsForMember,
  syncSharedAccessFirmProfile,
} from '../services/accessControlService';
import {
  DEFAULT_REMOTE_APP_SETTINGS,
  evaluateFormUnlockStatus,
  getCanonicalFormIdForFirm,
  hasAnyIndividualUnlockedFormGrant,
  hasFullVipAccess,
  REWARDED_UNLOCK_DURATION_MS,
  saveRemoteAppSettings,
  subscribeRemoteAppSettings,
  subscribeUserAccountFlags,
  subscribeUserAdminGrant,
  touchUserDirectoryRecord,
} from '../services/remoteConfigService';
import { adMobController, isNativeAndroidPlatform } from '../services/adMobService';

const STORAGE_KEY = 'my_invoice_erp_state_v1';
const REWARD_UNLOCKS_STORAGE_PREFIX = 'my_invoice_reward_unlocks_v1_';
const STORAGE_LAST_UID_KEY = 'my_invoice_last_uid_v1';
const STORAGE_ACTIVE_FIRM_PREFIX = 'my_invoice_active_firm_v1_';

interface AppContextValue {
  screen: ScreenId;
  navigate: (screen: ScreenId, opts?: { customerId?: string; supplierId?: string; invoiceId?: string; medicineId?: string | null; editInvoiceId?: string | null; editPurchaseId?: string | null; docHubTab?: DocHubTab; stockFilter?: StockFilter; openAddModal?: boolean; complianceTab?: ComplianceHubTab; openDocPreview?: boolean }) => void;
  pendingQuickAddScreen: ScreenId | null;
  clearPendingQuickAdd: () => void;
  firms: FirmProfile[];
  activeFirmId: string;
  activeFirm: FirmProfile;
  activeFirmAccess: FirmAccessDescriptor;
  activeFirmRole: FirmAccessRole;
  isActiveFirmShared: boolean;
  canCreateOrEdit: boolean;
  canDeleteRecords: boolean;
  canManageFirmSettings: boolean;
  allAccessibleFirms: Array<{ firm: FirmProfile; access: FirmAccessDescriptor }>;
  sharedFirms: Array<{ firm: FirmProfile; access: FirmAccessDescriptor }>;
  entitlements: UserEntitlements;
  adminProEmails: string[];
  appDownloadLink: string;
  grantProEmail: (email: string) => Promise<void>;
  revokeProEmail: (email: string) => Promise<void>;
  updateAppDownloadLink: (link: string) => Promise<void>;
  hasVipAccess: boolean;
  isNativeAndroid: boolean;
  isDesktopWebBlocked: boolean;
  isAccountSuspended: boolean;
  shouldShowAds: boolean;
  remoteSettings: RemoteAppSettings;
  updateRemoteSettings: (patch: Partial<RemoteAppSettings>) => Promise<void>;
  getFormUnlockStatus: (firm: Pick<FirmProfile, 'id' | 'slotNumber'>, isSharedFirm?: boolean) => FormUnlockStatus;
  unlockFormWithRewardedAd: (firm: FirmProfile) => Promise<{ earned: boolean; message?: string }>;
  recordAdActivity: (actionTag?: string) => void;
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
  editingInvoiceId: string | null;
  setEditingInvoiceId: (id: string | null) => void;
  editingPurchaseId: string | null;
  setEditingPurchaseId: (id: string | null) => void;
  previewInvoiceDraft: SalesInvoiceRecord | null;
  setPreviewInvoiceDraft: (draft: SalesInvoiceRecord | null) => void;
  previewChallanDraft: DeliveryChallanRecord | null;
  setPreviewChallanDraft: (draft: DeliveryChallanRecord | null) => void;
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
  errorAlert: { id: number; title: string; message: string } | null;
  showErrorAlert: (message: string, title?: string) => void;
  clearErrorAlert: () => void;

  // Actions
  saveSalesInvoice: (inv: Omit<SalesInvoiceRecord, 'id'>, existingInvoiceId?: string | null) => SalesInvoiceRecord | null;
  deleteSalesInvoice: (invoiceId: string) => void;
  savePurchaseEntry: (pur: Omit<PurchaseEntryRecord, 'id'>, existingPurchaseId?: string | null) => PurchaseEntryRecord | null;
  deletePurchaseEntry: (purchaseId: string) => void;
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
  openChallanPreviewFromInvoice: (
    invoice: SalesInvoiceRecord,
    opts: { challanNo?: string; date: string; vehicleNo: string; receiverName: string }
  ) => DeliveryChallanRecord;
  convertQuotationToInvoice: (quoteId: string) => void;
  addReturnNote: (note: Omit<ReturnNoteRecord, 'id'>) => void;
  saveVisitingCard: (card: VisitingCardRecord) => VisitingCardRecord;
  deleteVisitingCard: (cardId: string) => void;
  updateQuickActionIds: (ids: string[]) => void;
  activeFy: string;
  availableFys: string[];
  setActiveFy: (fy: string) => void;
  addCustomFy: (rawFy: string) => string;
  resetDemoData: () => void;
  lastSavedAt: string;
  saveStateNow: () => void;
  cloudSyncState: CloudSyncState;
  lastCloudSyncAt: string | null;
  cloudSyncError: string | null;
  isOnline: boolean;
  syncCloudNow: () => Promise<void>;
  exportBackupPayload: () => PersistedState;
  importBackupPayload: (payload: PersistedState) => boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

export type DocHubTab =
  | 'invoice'
  | 'quotation'
  | 'challan'
  | 'credit'
  | 'debit'
  | 'letterpad'
  | 'visiting-card';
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

function createFreshDefaultState(): PersistedState {
  return {
    firms: INITIAL_FIRMS,
    activeFirmId: INITIAL_FIRMS[0].id,
    workspaces: createInitialWorkspaces(),
    darkMode: false,
    language: 'en',
    printThemeId: 'classic-pharma',
  };
}

function isUntouchedDefaultAccount(payload: PersistedState): boolean {
  const defaultWs = createInitialWorkspaces();
  if (!Array.isArray(payload.firms) || payload.firms.length === 0) return true;
  for (const firm of payload.firms) {
    const defFirm = INITIAL_FIRMS.find((f) => f.id === firm.id);
    if (!defFirm || firm.name !== defFirm.name) return false;
    const ws = payload.workspaces?.[firm.id];
    const base = defaultWs[firm.id];
    if (!ws) continue;
    const baseInvCount = base?.salesInvoices?.length ?? 0;
    const basePurCount = base?.purchaseEntries?.length ?? 0;
    const baseCustCount = base?.customers?.length ?? 0;
    if (
      (ws.salesInvoices?.length ?? 0) !== baseInvCount ||
      (ws.purchaseEntries?.length ?? 0) !== basePurCount ||
      (ws.customers?.length ?? 0) !== baseCustCount
    ) {
      return false;
    }
  }
  return true;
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
  return createFreshDefaultState();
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
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [editingPurchaseId, setEditingPurchaseId] = useState<string | null>(null);
  const [previewInvoiceDraft, setPreviewInvoiceDraft] = useState<SalesInvoiceRecord | null>(null);
  const [previewChallanDraft, setPreviewChallanDraft] = useState<DeliveryChallanRecord | null>(null);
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
  const [errorAlert, setErrorAlert] = useState<{
    id: number;
    title: string;
    message: string;
  } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>(() =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  );

  // Firebase Auth + Cloud Firestore two-way sync state
  const { user } = useAuth();
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>(() =>
    user ? 'syncing' : 'local'
  );
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastPushedMetaFpRef = useRef<string>('');
  const lastPushedFirmFpsRef = useRef<Record<string, string>>({});
  const pushDebounceRef = useRef<number | null>(null);

  // Dynamic Super Admin (config/admins, app_config/settings, admin_grants) & Multi-User Shared Firms state
  const [adminProEmails, setAdminProEmails] = useState<string[]>([]);
  const [appDownloadLink, setAppDownloadLink] = useState<string>(DEFAULT_APP_DOWNLOAD_LINK);
  const [remoteSettings, setRemoteSettings] = useState<RemoteAppSettings>(DEFAULT_REMOTE_APP_SETTINGS);
  const [userAdminGrant, setUserAdminGrant] = useState<UserAdminGrant | null>(null);
  const [userAccountFlags, setUserAccountFlags] = useState<{
    isPro: boolean;
    isSuspended: boolean;
    unlockedForms: Record<string, boolean>;
  }>({ isPro: false, isSuspended: false, unlockedForms: {} });
  const [accessFlagsLoaded, setAccessFlagsLoaded] = useState<boolean>(false);
  const [rewardedUnlocks, setRewardedUnlocks] = useState<Record<string, number>>({});
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  const [sharedAccessRecords, setSharedAccessRecords] = useState<SharedAccessRecord[]>([]);
  const [sharedWorkspaces, setSharedWorkspaces] = useState<Record<string, FirmWorkspaceData>>({});
  const lastPushedSharedFirmFpsRef = useRef<Record<string, string>>({});
  const sharedPushTimersRef = useRef<Record<string, number>>({});
  const activeFirmIdRef = useRef<string>(activeFirmId);
  activeFirmIdRef.current = activeFirmId;
  const hasOwnCloudDataRef = useRef<boolean>(false);
  const userExplicitlyPickedOwnFirmRef = useRef<boolean>(false);

  const isNativeAndroid = useMemo(() => isNativeAndroidPlatform(), []);

  const hasVipAccess = useMemo(
    () =>
      hasFullVipAccess({
        userEmail: user?.email,
        sharedAccessRecords,
        adminProEmails,
        userGrant: userAdminGrant,
        userDocIsPro: userAccountFlags.isPro,
      }),
    [user?.email, sharedAccessRecords, adminProEmails, userAdminGrant, userAccountFlags.isPro]
  );

  const hasIndividualFormGrants = useMemo(
    () => hasAnyIndividualUnlockedFormGrant(userAdminGrant, userAccountFlags.unlockedForms),
    [userAdminGrant, userAccountFlags.unlockedForms]
  );

  const isAccountSuspended = useMemo(
    () =>
      Boolean(user) &&
      !isRootMasterAdminEmail(user?.email) &&
      Boolean(userAdminGrant?.isSuspended || userAccountFlags.isSuspended),
    [user, userAdminGrant?.isSuspended, userAccountFlags.isSuspended]
  );

  const isDesktopWebBlocked = useMemo(
    () =>
      !isNativeAndroid &&
      Boolean(user) &&
      accessFlagsLoaded &&
      !hasVipAccess &&
      !hasIndividualFormGrants,
    [isNativeAndroid, user, accessFlagsLoaded, hasVipAccess, hasIndividualFormGrants]
  );

  const shouldShowAds = useMemo(
    () => isNativeAndroid && Boolean(remoteSettings.adsEnabled) && !hasVipAccess,
    [isNativeAndroid, remoteSettings.adsEnabled, hasVipAccess]
  );

  const entitlements: UserEntitlements = useMemo(
    () => computeUserEntitlements(user?.email, adminProEmails, hasVipAccess),
    [user?.email, adminProEmails, hasVipAccess]
  );

  // Always keep persisted own-firm activeFirmId pointing to an owned firm so shared firms never leak into personal meta
  const ownActiveFirmId = useMemo(
    () => (firms.some((f) => f.id === activeFirmId) ? activeFirmId : firms[0]?.id || 'firm-1'),
    [firms, activeFirmId]
  );

  const currentPersistedPayload: PersistedState = useMemo(
    () => ({
      firms,
      activeFirmId: ownActiveFirmId,
      workspaces,
      darkMode,
      language,
      printThemeId,
      printColorId,
      uiStyleId,
      uiAccentId,
      activeFy,
      customFys,
    }),
    [
      firms,
      ownActiveFirmId,
      workspaces,
      darkMode,
      language,
      printThemeId,
      printColorId,
      uiStyleId,
      uiAccentId,
      activeFy,
      customFys,
    ]
  );

  const latestStateRef = useRef<PersistedState>(currentPersistedPayload);
  latestStateRef.current = currentPersistedPayload;

  const formatSyncTime = () =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const recordSyncedFingerprints = useCallback((state: PersistedState) => {
    lastPushedMetaFpRef.current = buildMetaFingerprint(state);
    const firmMap: Record<string, string> = {};
    for (const f of state.firms) {
      const ws = state.workspaces[f.id];
      if (ws) {
        firmMap[f.id] = JSON.stringify(ws);
      }
    }
    lastPushedFirmFpsRef.current = firmMap;
  }, []);

  const applyHydratedCloudState = useCallback(
    (incoming: PersistedState) => {
      const normalized = normalizeAndMigrateState(incoming);
      recordSyncedFingerprints(normalized);

      setFirms(normalized.firms);
      setActiveFirmIdState((prev) =>
        prev.startsWith('shared__') ? prev : normalized.activeFirmId
      );
      setWorkspaces(normalized.workspaces);
      setDarkMode(normalized.darkMode);
      setLanguage(normalized.language);
      setPrintThemeId(normalized.printThemeId || 'classic-pharma');
      if (normalized.printColorId) setPrintColorId(normalized.printColorId);
      if (normalized.uiStyleId) setUiStyleIdState(normalized.uiStyleId);
      if (normalized.uiAccentId) {
        setUiAccentId(
          (normalized.uiAccentId as string) === 'parrot-green'
            ? 'light-green'
            : normalized.uiAccentId
        );
      }
      if (normalized.activeFy) setActiveFyState(normalizeFyLabel(normalized.activeFy));
      if (Array.isArray(normalized.customFys)) setCustomFys(normalized.customFys);

      const nextWs = normalized.workspaces[normalized.activeFirmId];
      setSelectedCustomerId((prev) =>
        nextWs?.customers?.some((c) => c.id === prev) ? prev : nextWs?.customers?.[0]?.id ?? ''
      );
      setSelectedSupplierId((prev) =>
        nextWs?.suppliers?.some((s) => s.id === prev) ? prev : nextWs?.suppliers?.[0]?.id ?? ''
      );
      setSelectedInvoiceId((prev) =>
        nextWs?.salesInvoices?.some((inv) => inv.id === prev)
          ? prev
          : nextWs?.salesInvoices?.[0]?.id ?? ''
      );

      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch {
        // ignore quota error
      }
    },
    [recordSyncedFingerprints]
  );

  // Track browser / Capacitor online-offline transitions
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (user) {
        setCloudSyncState((prev) => (prev === 'offline-pending' ? 'syncing' : prev));
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      if (user) {
        setCloudSyncState('offline-pending');
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [user]);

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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPersistedPayload));
      setLastSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // ignore quota error
    }
  }, [currentPersistedPayload]);

  // Initial pull / safe first-time migration & live two-way Firestore subscription per authenticated user
  useEffect(() => {
    if (!user) {
      cloudHydratedUidRef.current = null;
      lastPushedMetaFpRef.current = '';
      lastPushedFirmFpsRef.current = {};
      if (pushDebounceRef.current) {
        window.clearTimeout(pushDebounceRef.current);
        pushDebounceRef.current = null;
      }
      setCloudSyncState('local');
      setCloudSyncError(null);
      userExplicitlyPickedOwnFirmRef.current = false;
      setActiveFirmIdState((prev) => (prev.startsWith('shared__') ? firms[0]?.id || 'firm-1' : prev));
      return;
    }

    let cancelled = false;
    let unsubCloud: (() => void) | null = null;
    const uid = user.uid;
    const email = user.email;

    cloudHydratedUidRef.current = null;
    setCloudSyncState('syncing');
    setCloudSyncError(null);

    const bootstrapCloudSync = async () => {
      try {
        let prevUid: string | null = null;
        let savedActiveFirmForUid: string | null = null;
        try {
          prevUid = localStorage.getItem(STORAGE_LAST_UID_KEY);
          savedActiveFirmForUid = localStorage.getItem(`${STORAGE_ACTIVE_FIRM_PREFIX}${uid}`);
          localStorage.setItem(STORAGE_LAST_UID_KEY, uid);
        } catch {
          // ignore storage access issues
        }

        userExplicitlyPickedOwnFirmRef.current = false;

        // Fetch user's own cloud account AND any firms shared with their email in parallel
        const [loaded, initialSharedRecords] = await Promise.all([
          loadUserCloudState(uid),
          email ? fetchSharedFirmsForMember(email) : Promise.resolve([]),
        ]);
        if (cancelled) return;

        const externalShared = initialSharedRecords.filter((rec) => rec.ownerUid !== uid);
        if (initialSharedRecords.length > 0) {
          setSharedAccessRecords(initialSharedRecords);
        }

        if (loaded.exists && loaded.payload) {
          // Existing cloud account: pull cloud data onto this device without overwriting newer cloud state
          const untouchedDefault = isUntouchedDefaultAccount(loaded.payload);
          hasOwnCloudDataRef.current = !untouchedDefault;
          applyHydratedCloudState(loaded.payload);

          // Whenever the logged-in user has 1+ shared firms in sharedAccess, auto-open the shared firm immediately
          if (externalShared.length > 0) {
            const preferredShared =
              (savedActiveFirmForUid && savedActiveFirmForUid.startsWith('shared__')
                ? externalShared.find(
                    (r) => buildSharedWorkspaceKey(r.ownerUid, r.firmId) === savedActiveFirmForUid
                  )
                : undefined) || externalShared[0];
            const targetKey = buildSharedWorkspaceKey(
              preferredShared.ownerUid,
              preferredShared.firmId
            );
            setActiveFirmIdState(targetKey);
            setScreen('dashboard');
            try {
              localStorage.setItem(`${STORAGE_ACTIVE_FIRM_PREFIX}${uid}`, targetKey);
            } catch {
              // ignore
            }
            showToast(
              `Opened shared firm "${preferredShared.firmName}" (${preferredShared.role.toUpperCase()})`
            );
          }

          cloudHydratedUidRef.current = uid;
          setLastCloudSyncAt(formatSyncTime());
          setCloudSyncState(loaded.fromCache && !navigator.onLine ? 'offline-pending' : 'synced');
          if (externalShared.length === 0) {
            showToast(`Synced cloud data for ${email || 'your account'}`);
          }
        } else {
          // Brand-new cloud account with no own firms saved in Firestore yet
          hasOwnCloudDataRef.current = false;

          // Prevent another user's leftover localStorage on the same device from leaking into a new member account
          const isDifferentAccountOnDevice = Boolean(prevUid && prevUid !== uid);
          const baseLocalState = isDifferentAccountOnDevice
            ? createFreshDefaultState()
            : normalizeAndMigrateState(latestStateRef.current);

          if (isDifferentAccountOnDevice) {
            applyHydratedCloudState(baseLocalState);
          }

          if (externalShared.length > 0) {
            // Invited team member: automatically open the shared firm's live workspace instead of an empty account!
            const preferredShared =
              externalShared.find(
                (r) => buildSharedWorkspaceKey(r.ownerUid, r.firmId) === savedActiveFirmForUid
              ) || externalShared[0];
            const targetKey = buildSharedWorkspaceKey(
              preferredShared.ownerUid,
              preferredShared.firmId
            );
            recordSyncedFingerprints(baseLocalState);
            cloudHydratedUidRef.current = uid;
            setActiveFirmIdState(targetKey);
            setScreen('dashboard');
            try {
              localStorage.setItem(`${STORAGE_ACTIVE_FIRM_PREFIX}${uid}`, targetKey);
            } catch {
              // ignore
            }
            setCloudSyncState(navigator.onLine ? 'synced' : 'offline-pending');
            setLastCloudSyncAt(formatSyncTime());
            showToast(
              `Opened shared firm "${preferredShared.firmName}" (${preferredShared.role.toUpperCase()})`
            );
          } else {
            // Standalone first-time owner account: safely upload existing local session to users/{uid}
            recordSyncedFingerprints(baseLocalState);
            cloudHydratedUidRef.current = uid;

            if (!navigator.onLine) {
              setCloudSyncState('offline-pending');
              pushFullCloudState(uid, email, baseLocalState, SESSION_CLIENT_ID)
                .then(() => {
                  if (!cancelled) {
                    hasOwnCloudDataRef.current = true;
                    setCloudSyncState('synced');
                    setLastCloudSyncAt(formatSyncTime());
                  }
                })
                .catch((err) => {
                  if (!cancelled) {
                    setCloudSyncState('error');
                    setCloudSyncError(err instanceof Error ? err.message : 'Cloud upload failed');
                  }
                });
            } else {
              await pushFullCloudState(uid, email, baseLocalState, SESSION_CLIENT_ID);
              if (!cancelled) {
                hasOwnCloudDataRef.current = true;
                setCloudSyncState('synced');
                setLastCloudSyncAt(formatSyncTime());
                showToast(`Backed up all ${baseLocalState.firms.length} firms to cloud`);
              }
            }
          }
        }

        if (cancelled) return;

        // Subscribe for live two-way sync across Android & Desktop devices
        unsubCloud = subscribeUserCloudState(uid, SESSION_CLIENT_ID, {
          onRemotePatch: (patch) => {
            if (cancelled) return;
            const current = latestStateRef.current;
            const mergedWorkspaces: Record<string, FirmWorkspaceData> = {
              ...current.workspaces,
              ...(patch.firms || {}),
            };
            const merged: PersistedState = {
              firms: patch.meta?.firms && patch.meta.firms.length > 0 ? patch.meta.firms : current.firms,
              activeFirmId: patch.meta?.activeFirmId || current.activeFirmId,
              workspaces: mergedWorkspaces,
              darkMode:
                typeof patch.meta?.darkMode === 'boolean' ? patch.meta.darkMode : current.darkMode,
              language:
                patch.meta?.language === 'en' || patch.meta?.language === 'hi'
                  ? patch.meta.language
                  : current.language,
              printThemeId: patch.meta?.printThemeId || current.printThemeId,
              printColorId: patch.meta?.printColorId ?? current.printColorId,
              uiStyleId: patch.meta?.uiStyleId ?? current.uiStyleId,
              uiAccentId: patch.meta?.uiAccentId ?? current.uiAccentId,
              activeFy: patch.meta?.activeFy ?? current.activeFy,
              customFys: Array.isArray(patch.meta?.customFys)
                ? patch.meta.customFys
                : current.customFys,
            };
            applyHydratedCloudState(merged);
            setLastCloudSyncAt(formatSyncTime());
            setCloudSyncState(navigator.onLine ? 'synced' : 'offline-pending');
          },
          onMetadataChange: ({ fromCache, hasPendingWrites }) => {
            if (cancelled) return;
            if (!navigator.onLine) {
              setCloudSyncState('offline-pending');
            } else if (hasPendingWrites) {
              setCloudSyncState('syncing');
            } else if (!fromCache) {
              setCloudSyncState('synced');
              setLastCloudSyncAt(formatSyncTime());
            }
          },
          onError: (err) => {
            if (cancelled) return;
            setCloudSyncState('error');
            setCloudSyncError(err.message || 'Cloud sync listener error');
          },
        });
      } catch (err) {
        if (cancelled) return;
        setCloudSyncState('error');
        setCloudSyncError(
          err instanceof Error ? err.message : 'Unable to sync with Cloud Firestore'
        );
      }
    };

    bootstrapCloudSync();

    return () => {
      cancelled = true;
      if (unsubCloud) unsubCloud();
    };
  }, [user, applyHydratedCloudState, recordSyncedFingerprints]);

  // Debounced diff-based auto-push to Cloud Firestore whenever local data changes
  useEffect(() => {
    if (!user || cloudHydratedUidRef.current !== user.uid) return;

    const payload = currentPersistedPayload;
    const nextMetaFp = buildMetaFingerprint(payload);
    const changedMeta = nextMetaFp !== lastPushedMetaFpRef.current;

    const changedFirmIds: string[] = [];
    const nextFirmFps: Record<string, string> = { ...lastPushedFirmFpsRef.current };
    for (const firm of payload.firms) {
      const ws = payload.workspaces[firm.id];
      if (!ws) continue;
      const fp = JSON.stringify(ws);
      if (fp !== lastPushedFirmFpsRef.current[firm.id]) {
        changedFirmIds.push(firm.id);
        nextFirmFps[firm.id] = fp;
      }
    }

    if (!changedMeta && changedFirmIds.length === 0) return;

    if (pushDebounceRef.current) {
      window.clearTimeout(pushDebounceRef.current);
    }

    pushDebounceRef.current = window.setTimeout(() => {
      if (!user || cloudHydratedUidRef.current !== user.uid) return;

      const prevMetaFp = lastPushedMetaFpRef.current;
      const prevFirmFps = { ...lastPushedFirmFpsRef.current };

      lastPushedMetaFpRef.current = nextMetaFp;
      lastPushedFirmFpsRef.current = nextFirmFps;

      if (!navigator.onLine) {
        setCloudSyncState('offline-pending');
      } else {
        setCloudSyncState('syncing');
      }
      setCloudSyncError(null);

      pushChangedCloudState(
        user.uid,
        user.email,
        payload,
        changedMeta,
        changedFirmIds,
        SESSION_CLIENT_ID
      )
        .then(() => {
          setCloudSyncState('synced');
          setLastCloudSyncAt(formatSyncTime());
        })
        .catch((err) => {
          lastPushedMetaFpRef.current = prevMetaFp;
          lastPushedFirmFpsRef.current = prevFirmFps;
          setCloudSyncState('error');
          setCloudSyncError(err instanceof Error ? err.message : 'Cloud sync failed');
        });
    }, 750);

    return () => {
      if (pushDebounceRef.current) {
        window.clearTimeout(pushDebounceRef.current);
        pushDebounceRef.current = null;
      }
    };
  }, [user, currentPersistedPayload]);

  const syncCloudNow = useCallback(async () => {
    if (!user) return;
    if (pushDebounceRef.current) {
      window.clearTimeout(pushDebounceRef.current);
      pushDebounceRef.current = null;
    }
    const payload = normalizeAndMigrateState(latestStateRef.current);
    setCloudSyncError(null);
    if (!navigator.onLine) {
      setCloudSyncState('offline-pending');
      showToast('Offline — changes saved locally and queued for cloud sync');
      return;
    }
    setCloudSyncState('syncing');
    try {
      const currentActiveKey = activeFirmIdRef.current;
      if (currentActiveKey.startsWith('shared__')) {
        const matchedShared = sharedAccessRecords.find(
          (r) => buildSharedWorkspaceKey(r.ownerUid, r.firmId) === currentActiveKey
        );
        if (
          matchedShared &&
          (matchedShared.role === 'owner' || matchedShared.role === 'editor') &&
          sharedWorkspaces[currentActiveKey]
        ) {
          await pushSharedFirmWorkspace(
            matchedShared.ownerUid,
            matchedShared.firmId,
            sharedWorkspaces[currentActiveKey],
            SESSION_CLIENT_ID
          );
        }
      } else {
        await pushFullCloudState(user.uid, user.email, payload, SESSION_CLIENT_ID);
        recordSyncedFingerprints(payload);
        hasOwnCloudDataRef.current = true;
      }
      cloudHydratedUidRef.current = user.uid;
      const now = formatSyncTime();
      setLastCloudSyncAt(now);
      setCloudSyncState('synced');
      showToast(`Cloud sync complete (${now})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync with cloud';
      setCloudSyncState('error');
      setCloudSyncError(msg);
      showToast(msg);
    }
  }, [user, recordSyncedFingerprints, sharedAccessRecords, sharedWorkspaces]);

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
    // Rule B: Global Activity Interstitial Ad Counter for non-Pro Android users
    const nonActivityTitles = new Set([
      'Saved & Syncing',
      'Workspace Saved',
      'Business Profile Saved!',
    ]);
    if (!nonActivityTitles.has(title)) {
      adMobController.recordAdActivity(`save:${title}`);
    }
    window.setTimeout(() => {
      setSaveSuccessBanner((curr) => (curr?.id === id ? null : curr));
    }, 2200);
  };

  const recordAdActivity = useCallback((actionTag = 'action') => {
    adMobController.recordAdActivity(actionTag);
  }, []);

  const clearErrorAlert = () => setErrorAlert(null);

  const showErrorAlert = (message: string, title = 'Duplicate Entry Blocked') => {
    const id = Date.now();
    setErrorAlert({ id, title, message });
    triggerHaptic('warning');
  };

  // Keep 24-hour rewarded unlock countdowns fresh every 60 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Load persisted 24-hour rewarded unlocks for the active user
  useEffect(() => {
    const key = `${REWARD_UNLOCKS_STORAGE_PREFIX}${user?.uid || 'local'}`;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === 'object') {
          const now = Date.now();
          const cleaned: Record<string, number> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'number' && v > now) cleaned[k] = v;
          }
          setRewardedUnlocks(cleaned);
          return;
        }
      }
    } catch {
      // ignore parse errors
    }
    setRewardedUnlocks({});
  }, [user?.uid]);

  // Configure AdMob test-mode controller whenever remote adsEnabled / adThreshold / VIP changes
  useEffect(() => {
    adMobController.configure({
      adsAllowed: shouldShowAds,
      adThreshold: remoteSettings.adThreshold,
    });
  }, [shouldShowAds, remoteSettings.adThreshold]);

  // Rule B: Record print completion globally across Invoices, Letter Pads, Visiting Cards & Reports
  useEffect(() => {
    const onAfterPrint = () => {
      adMobController.recordAdActivity('print-doc');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  // Safeguard: If a user's active own firm becomes locked (e.g. 24h rewarded unlock expired),
  // automatically switch back to the first unlocked own firm.
  useEffect(() => {
    if (activeFirmId.startsWith('shared__')) return;
    const currentOwn = firms.find((f) => f.id === activeFirmId);
    if (!currentOwn) return;
    const status = evaluateFormUnlockStatus({
      firm: currentOwn,
      isSharedFirm: false,
      isVip: hasVipAccess,
      remoteSettings,
      userGrant: userAdminGrant,
      userDocUnlockedForms: userAccountFlags.unlockedForms,
      rewardedUnlocks,
      nowMs: nowTick,
    });
    if (!status.unlocked) {
      const firstUnlocked = firms.find((f) =>
        evaluateFormUnlockStatus({
          firm: f,
          isSharedFirm: false,
          isVip: hasVipAccess,
          remoteSettings,
          userGrant: userAdminGrant,
          userDocUnlockedForms: userAccountFlags.unlockedForms,
          rewardedUnlocks,
          nowMs: nowTick,
        }).unlocked
      );
      if (firstUnlocked && firstUnlocked.id !== activeFirmId) {
        setActiveFirmIdState(firstUnlocked.id);
      }
    }
  }, [
    activeFirmId,
    firms,
    hasVipAccess,
    remoteSettings,
    userAdminGrant,
    userAccountFlags.unlockedForms,
    rewardedUnlocks,
    nowTick,
  ]);

  // Subscribe to Firestore `config/admins` (proEmails + appDownloadLink) & `app_config/settings`
  useEffect(() => {
    if (!user) {
      setAdminProEmails([]);
      setAppDownloadLink(DEFAULT_APP_DOWNLOAD_LINK);
      setRemoteSettings(DEFAULT_REMOTE_APP_SETTINGS);
      setUserAdminGrant(null);
      setUserAccountFlags({ isPro: false, isSuspended: false, unlockedForms: {} });
      setAccessFlagsLoaded(true);
      return;
    }

    setAccessFlagsLoaded(isRootMasterAdminEmail(user.email));
    let grantResolved = false;
    let userDocResolved = false;
    let adminConfigResolved = false;
    const maybeMarkLoaded = () => {
      if (grantResolved && userDocResolved && adminConfigResolved) {
        setAccessFlagsLoaded(true);
      }
    };

    // Safety timeout so offline devices never stall waiting for remote grant docs
    const safetyTimer = window.setTimeout(() => setAccessFlagsLoaded(true), 2200);

    void touchUserDirectoryRecord(user.uid, user.email);

    const unsubAdmin = subscribeAdminConfig((cfg) => {
      setAdminProEmails(cfg.proEmails);
      setAppDownloadLink(cfg.appDownloadLink || DEFAULT_APP_DOWNLOAD_LINK);
      adminConfigResolved = true;
      maybeMarkLoaded();
    });

    const unsubRemote = subscribeRemoteAppSettings((settings) => {
      setRemoteSettings(settings);
    });

    const unsubGrant = subscribeUserAdminGrant(user.email || '', (grant) => {
      setUserAdminGrant(grant);
      grantResolved = true;
      maybeMarkLoaded();
    });

    const unsubUserDoc = subscribeUserAccountFlags(user.uid, (flags) => {
      setUserAccountFlags(flags);
      userDocResolved = true;
      maybeMarkLoaded();
    });

    return () => {
      window.clearTimeout(safetyTimer);
      unsubAdmin();
      unsubRemote();
      unsubGrant();
      unsubUserDoc();
    };
  }, [user]);

  // Subscribe to Firestore `sharedAccess` for firms shared WITH this user's email
  useEffect(() => {
    if (!user?.email) {
      setSharedAccessRecords([]);
      setSharedWorkspaces({});
      lastPushedSharedFirmFpsRef.current = {};
      return;
    }
    const unsub = subscribeSharedFirmsForMember(
      user.email,
      (records) => {
        setSharedAccessRecords(records);
      },
      (err) => {
        setCloudSyncError(err.message || 'Unable to read sharedAccess permissions');
      }
    );
    return () => unsub();
  }, [user?.email]);

  // Subscribe live to each shared firm's workspace at `users/{ownerUid}/firms/{firmId}`
  useEffect(() => {
    if (!user || sharedAccessRecords.length === 0) return;

    const unsubs: Array<() => void> = [];
    for (const rec of sharedAccessRecords) {
      if (rec.ownerUid === user.uid) continue;
      const wsKey = buildSharedWorkspaceKey(rec.ownerUid, rec.firmId);
      const unsub = subscribeSharedFirmWorkspace(rec.ownerUid, rec.firmId, SESSION_CLIENT_ID, {
        onData: (ws, isSameClientEcho) => {
          if (isSameClientEcho && lastPushedSharedFirmFpsRef.current[wsKey]) return;
          lastPushedSharedFirmFpsRef.current[wsKey] = JSON.stringify(ws);
          setSharedWorkspaces((prev) => ({
            ...prev,
            [wsKey]: ws,
          }));
          if (activeFirmIdRef.current === wsKey) {
            setSelectedCustomerId((prev) =>
              ws.customers.some((c) => c.id === prev) ? prev : ws.customers[0]?.id ?? ''
            );
            setSelectedSupplierId((prev) =>
              ws.suppliers.some((s) => s.id === prev) ? prev : ws.suppliers[0]?.id ?? ''
            );
            setSelectedInvoiceId((prev) =>
              ws.salesInvoices.some((inv) => inv.id === prev)
                ? prev
                : ws.salesInvoices[0]?.id ?? ''
            );
          }
          setCloudSyncState(navigator.onLine ? 'synced' : 'offline-pending');
          setCloudSyncError(null);
          setLastCloudSyncAt(formatSyncTime());
        },
        onError: (err) => {
          setCloudSyncError(
            `Shared firm "${rec.firmName}" sync blocked: ${err.message || 'Check Firestore rules for users/{ownerUid}/firms/{firmId}'}`
          );
        },
      });
      unsubs.push(unsub);
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [user, sharedAccessRecords]);

  const grantProEmail = useCallback(
    async (email: string) => {
      const added = await addProEmailToAdmins(email, user?.email);
      showToast(`Granted Lifetime Pro access to ${added}`);
    },
    [user?.email]
  );

  const revokeProEmail = useCallback(
    async (email: string) => {
      const removed = await removeProEmailFromAdmins(email, user?.email);
      showToast(`Removed ${removed} from Lifetime Pro list`);
    },
    [user?.email]
  );

  const updateAppDownloadLink = useCallback(
    async (link: string) => {
      const saved = await saveAppDownloadLinkToAdmins(link, user?.email);
      setAppDownloadLink(saved);
      showToast('App Download Link saved');
    },
    [user?.email]
  );

  const updateRemoteSettings = useCallback(
    async (patch: Partial<RemoteAppSettings>) => {
      await saveRemoteAppSettings(patch, user?.email);
      setRemoteSettings((prev) => ({
        ...prev,
        ...patch,
        freeForms: patch.freeForms ? { ...prev.freeForms, ...patch.freeForms } : prev.freeForms,
        noticeBanner: patch.noticeBanner ? { ...prev.noticeBanner, ...patch.noticeBanner } : prev.noticeBanner,
      }));
    },
    [user?.email]
  );

  const getFormUnlockStatus = useCallback(
    (firm: Pick<FirmProfile, 'id' | 'slotNumber'>, isSharedFirm = false): FormUnlockStatus =>
      evaluateFormUnlockStatus({
        firm,
        isSharedFirm,
        isVip: hasVipAccess,
        remoteSettings,
        userGrant: userAdminGrant,
        userDocUnlockedForms: userAccountFlags.unlockedForms,
        rewardedUnlocks,
        nowMs: nowTick,
      }),
    [
      hasVipAccess,
      remoteSettings,
      userAdminGrant,
      userAccountFlags.unlockedForms,
      rewardedUnlocks,
      nowTick,
    ]
  );

  const unlockFormWithRewardedAd = useCallback(
    async (firm: FirmProfile): Promise<{ earned: boolean; message?: string }> => {
      const result = await adMobController.showRewardedUnlockAd();
      if (!result.earned) {
        if (result.message) showToast(result.message);
        return result;
      }
      const expiresAt = Date.now() + REWARDED_UNLOCK_DURATION_MS;
      const canonicalId = getCanonicalFormIdForFirm(firm);
      setRewardedUnlocks((prev) => {
        const next = {
          ...prev,
          [canonicalId]: expiresAt,
          [firm.id]: expiresAt,
        };
        try {
          localStorage.setItem(
            `${REWARD_UNLOCKS_STORAGE_PREFIX}${user?.uid || 'local'}`,
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        return next;
      });
      setNowTick(Date.now());
      showToast(`Unlocked "${firm.name}" for 24 hours!`);
      return { earned: true };
    },
    [user?.uid]
  );

  const ownedFirmEntries = useMemo(
    () =>
      firms.map((firm) => ({
        firm,
        access: {
          workspaceKey: firm.id,
          firmId: firm.id,
          ownerUid: user?.uid || 'local',
          ownerEmail: user?.email || undefined,
          role: 'owner' as FirmAccessRole,
          isShared: false,
        },
      })),
    [firms, user?.uid, user?.email]
  );

  const sharedFirms = useMemo(() => {
    if (!user) return [];
    return sharedAccessRecords
      .filter((rec) => rec.ownerUid !== user.uid)
      .map((rec) => {
        const wsKey = buildSharedWorkspaceKey(rec.ownerUid, rec.firmId);
        const baseProfile = rec.firmProfile;
        const firm: FirmProfile = baseProfile
          ? {
              ...baseProfile,
              id: wsKey,
              name: rec.firmName || baseProfile.name,
            }
          : {
              id: wsKey,
              slotNumber: 1,
              firmType: 'general',
              initials: (rec.firmName || 'SH').trim().slice(0, 2).toUpperCase() || 'SH',
              name: rec.firmName || 'Shared Business',
              businessType: 'General Trade',
              owner: rec.ownerEmail || 'Firm Owner',
              fy: activeFy === 'ALL' ? 'FY 2026-27' : activeFy,
              gstin: '',
              drugLicence: '',
              invoicePrefix: 'INV/26-27/',
              bankName: '',
              bankAccount: '',
              address: '',
              jurisdiction: '',
            };
        return {
          firm,
          access: {
            workspaceKey: wsKey,
            firmId: rec.firmId,
            ownerUid: rec.ownerUid,
            ownerEmail: rec.ownerEmail,
            role: rec.role,
            isShared: true,
          } as FirmAccessDescriptor,
        };
      });
  }, [user, sharedAccessRecords, activeFy]);

  const allAccessibleFirms = useMemo(
    () => [...ownedFirmEntries, ...sharedFirms],
    [ownedFirmEntries, sharedFirms]
  );

  const activeFirmEntry = useMemo(
    () =>
      allAccessibleFirms.find((entry) => entry.access.workspaceKey === activeFirmId) ||
      allAccessibleFirms[0],
    [allAccessibleFirms, activeFirmId]
  );

  // Reactive auto-switch when shared firms arrive live or when access is revoked
  useEffect(() => {
    if (!user) return;
    if (activeFirmId.startsWith('shared__')) {
      const stillValid = sharedFirms.some((entry) => entry.access.workspaceKey === activeFirmId);
      if (!stillValid && sharedAccessRecords.length === 0) {
        // Only fall back once user loses access to the currently open shared firm
        const fallbackId = firms[0]?.id || 'firm-1';
        setActiveFirmIdState(fallbackId);
      }
      return;
    }

    if (sharedFirms.length > 0 && !userExplicitlyPickedOwnFirmRef.current) {
      let savedForUid: string | null = null;
      try {
        savedForUid = localStorage.getItem(`${STORAGE_ACTIVE_FIRM_PREFIX}${user.uid}`);
      } catch {
        // ignore
      }
      const preferredEntry =
        (savedForUid && savedForUid.startsWith('shared__')
          ? sharedFirms.find((entry) => entry.access.workspaceKey === savedForUid)
          : undefined) || sharedFirms[0];
      setActiveFirmIdState(preferredEntry.access.workspaceKey);
      try {
        localStorage.setItem(
          `${STORAGE_ACTIVE_FIRM_PREFIX}${user.uid}`,
          preferredEntry.access.workspaceKey
        );
      } catch {
        // ignore
      }
    }
  }, [user, sharedFirms, sharedAccessRecords.length, activeFirmId, firms]);

  const activeFirm = activeFirmEntry.firm;
  const activeFirmAccess = activeFirmEntry.access;
  const activeFirmRole: FirmAccessRole = activeFirmAccess.role;
  const isActiveFirmShared = activeFirmAccess.isShared;
  const canCreateOrEdit = activeFirmRole === 'owner' || activeFirmRole === 'editor';
  const canDeleteRecords = activeFirmRole === 'owner';
  const canManageFirmSettings = activeFirmRole === 'owner';

  const isPharmacy = useMemo(() => isPharmacyFirm(activeFirm), [activeFirm]);
  const itemLabel = isPharmacy ? 'Medicine' : 'Product';
  const itemNameLabel = isPharmacy ? 'Medicine Name' : 'Product Name';

  const workspace = useMemo(() => {
    const map = isActiveFirmShared ? sharedWorkspaces : workspaces;
    return (
      map[activeFirm.id] ||
      createEmptyWorkspace(
        activeFirm.name,
        activeFirm.drugLicence,
        activeFirm.firmType || (activeFirm.slotNumber === 1 ? 'pharmacy' : 'general')
      )
    );
  }, [isActiveFirmShared, sharedWorkspaces, workspaces, activeFirm]);

  const availableFys = useMemo(() => {
    const set = new Set<string>(DEFAULT_FINANCIAL_YEARS);
    firms.forEach((f) => {
      if (f.fy) set.add(normalizeFyLabel(f.fy));
    });
    if (activeFirm.fy) {
      set.add(normalizeFyLabel(activeFirm.fy));
    }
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
  }, [firms, activeFirm.fy, customFys, workspace.salesInvoices, workspace.purchaseEntries, workspace.returnNotes, activeFy]);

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
    if (!canCreateOrEdit) {
      showToast('View-Only Mode: editing is disabled for this firm');
      return;
    }

    if (isActiveFirmShared) {
      const wsKey = activeFirmAccess.workspaceKey;
      const targetOwnerUid = activeFirmAccess.ownerUid;
      const targetFirmId = activeFirmAccess.firmId;

      setSharedWorkspaces((prev) => {
        const currentWs =
          prev[wsKey] ||
          createEmptyWorkspace(
            activeFirm.name,
            activeFirm.drugLicence,
            activeFirm.firmType || (activeFirm.slotNumber === 1 ? 'pharmacy' : 'general')
          );
        const nextWs = updater(currentWs);

        if (user) {
          if (sharedPushTimersRef.current[wsKey]) {
            window.clearTimeout(sharedPushTimersRef.current[wsKey]);
          }
          const fp = JSON.stringify(nextWs);
          sharedPushTimersRef.current[wsKey] = window.setTimeout(() => {
            lastPushedSharedFirmFpsRef.current[wsKey] = fp;
            setCloudSyncState(navigator.onLine ? 'syncing' : 'offline-pending');
            pushSharedFirmWorkspace(targetOwnerUid, targetFirmId, nextWs, SESSION_CLIENT_ID)
              .then(() => {
                setCloudSyncState('synced');
                setLastCloudSyncAt(formatSyncTime());
              })
              .catch((err) => {
                setCloudSyncState('error');
                setCloudSyncError(err instanceof Error ? err.message : 'Shared firm sync failed');
              });
          }, 550);
        }

        return {
          ...prev,
          [wsKey]: nextWs,
        };
      });
      return;
    }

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
    if (opts?.invoiceId) {
      setSelectedInvoiceId(opts.invoiceId);
      setPreviewInvoiceDraft(null);
    }
    if (opts?.medicineId !== undefined) {
      setEditingMedicineId(opts.medicineId);
    } else if (nextScreen === 'add-medicine') {
      setEditingMedicineId(null);
    }
    if (opts?.editInvoiceId !== undefined) {
      setEditingInvoiceId(opts.editInvoiceId);
    } else if (nextScreen === 'sales-invoice' && screen !== 'invoice-print-preview') {
      setEditingInvoiceId(null);
    }
    if (opts?.editPurchaseId !== undefined) {
      setEditingPurchaseId(opts.editPurchaseId);
    } else if (nextScreen === 'purchase-entry') {
      setEditingPurchaseId(null);
    }
    if (nextScreen !== 'invoice-print-preview') {
      setPreviewInvoiceDraft(null);
    }
    if (nextScreen !== 'billing-docs') {
      setPreviewChallanDraft(null);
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
    const previousFirmId = activeFirmIdRef.current;
    const isSharedTarget = firmId.startsWith('shared__');
    if (!isSharedTarget) {
      const targetFirm = firms.find((f) => f.id === firmId);
      if (targetFirm && !getFormUnlockStatus(targetFirm, false).unlocked) {
        showToast('This form is locked. Watch a short video ad to unlock for 24 hours.');
        return;
      }
    }

    setActiveFirmIdState(firmId);
    if (!isSharedTarget) {
      userExplicitlyPickedOwnFirmRef.current = true;
    }
    if (user?.uid) {
      try {
        localStorage.setItem(`${STORAGE_ACTIVE_FIRM_PREFIX}${user.uid}`, firmId);
      } catch {
        // ignore
      }
    }
    const ws = sharedWorkspaces[firmId] || workspaces[firmId];
    if (ws) {
      setSelectedCustomerId(ws.customers[0]?.id ?? '');
      setSelectedSupplierId(ws.suppliers[0]?.id ?? '');
      setSelectedInvoiceId(ws.salesInvoices[0]?.id ?? '');
    } else {
      setSelectedCustomerId('');
      setSelectedSupplierId('');
      setSelectedInvoiceId('');
    }
    setEditingMedicineId(null);
    setEditingInvoiceId(null);
    setEditingPurchaseId(null);
    setPreviewInvoiceDraft(null);
    setPreviewChallanDraft(null);

    // Rule C: Form Switch Interstitial Ad for non-Pro Android users (respects 45s cooldown)
    if (previousFirmId && previousFirmId !== firmId) {
      adMobController.triggerFormSwitchInterstitial();
    }
  };

  const saveFirmProfile = (firm: FirmProfile) => {
    const targetAccess = allAccessibleFirms.find((entry) => entry.access.workspaceKey === firm.id)?.access;
    if (targetAccess?.isShared && targetAccess.role !== 'owner') {
      showToast('Only the Firm Owner can edit firm, bank, or QR settings');
      return;
    }
    if (targetAccess?.isShared) {
      showToast('Firm settings can only be modified from the primary Owner account');
      return;
    }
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
    if (user?.uid) {
      void syncSharedAccessFirmProfile(user.uid, normalizedFirm);
    }
    showToast(`Saved profile for ${normalizedFirm.name}`);
    triggerSaveSuccess('Business Profile Saved!', normalizedFirm.name);
  };

  const toggleDarkMode = () => setDarkMode((d) => !d);
  const toggleLanguage = () => setLanguage((l) => (l === 'en' ? 'hi' : 'en'));
  const t = (en: string, hi: string) => (language === 'hi' ? hi : en);

  const saveSalesInvoice = (
    inv: Omit<SalesInvoiceRecord, 'id'>,
    existingInvoiceId?: string | null
  ): SalesInvoiceRecord | null => {
    if (!canCreateOrEdit) {
      showToast('View-Only Mode: saving invoices is disabled for this firm');
      return null;
    }
    const cleanInvoiceNo = inv.invoiceNo.trim();
    const resolvedFy = inv.fy ? normalizeFyLabel(inv.fy) : getFinancialYearFromDate(inv.date);

    // Strict Duplicate Sales Invoice Number Check (within active firm & FY)
    const duplicate = findDuplicateSalesInvoice(
      workspace.salesInvoices,
      cleanInvoiceNo,
      resolvedFy,
      existingInvoiceId
    );
    if (duplicate) {
      showErrorAlert(
        `Error: Duplicate Invoice Number! Invoice #${cleanInvoiceNo} already exists. Please enter a unique invoice number.`,
        'Duplicate Invoice Number'
      );
      return null;
    }

    const existingRecord = existingInvoiceId
      ? workspace.salesInvoices.find((s) => s.id === existingInvoiceId)
      : undefined;

    const newInv: SalesInvoiceRecord = {
      ...inv,
      invoiceNo: cleanInvoiceNo || inv.invoiceNo,
      fy: resolvedFy,
      id: existingRecord ? existingRecord.id : `inv-${Date.now()}`,
    };

    updateWorkspace((prev) => {
      let workingBatches = [...prev.batches];
      let workingCustomers = [...prev.customers];
      let workingLedger = [...prev.ledgerEntries];
      let workingCompliance = [...prev.complianceRecords];
      const newMovements = [...prev.stockMovements];

      // Edit Safety: Reverse previous invoice stock, credit balance, ledger, and compliance entries first
      if (existingRecord) {
        workingBatches = reverseSalesStockImpact(workingBatches, existingRecord);
        if (existingRecord.paymentMode === 'Credit') {
          workingCustomers = workingCustomers.map((c) =>
            c.id === existingRecord.customerId
              ? { ...c, currentBalance: Math.max(0, c.currentBalance - existingRecord.grandTotal) }
              : c
          );
        }
        workingLedger = workingLedger.filter(
          (le) =>
            !(
              le.partyType === 'customer' &&
              le.partyId === existingRecord.customerId &&
              normText(le.refNo) === normText(existingRecord.invoiceNo)
            )
        );
        workingCompliance = workingCompliance.filter(
          (cr) =>
            !(
              cr.recordType === 'sales' &&
              normText(cr.invoiceNo) === normText(existingRecord.invoiceNo)
            )
        );
      }

      // Apply exact Batch-Wise Stock Deduction (exact Name + Batch first, then FEFO earliest expiry)
      workingBatches = applySalesStockDeduction(workingBatches, newInv.items);

      // Two-Way Auto-Sync: Update Medicine / Item Master total stock immediately
      const syncedMedicines = syncMedicinesWithBatches(prev.medicines, workingBatches);

      for (const item of newInv.items) {
        const totalOut = (Number(item.qty) || 0) + (Number(item.freeQty) || 0);
        if (totalOut > 0) {
          newMovements.unshift({
            id: `mov-${Date.now()}-${item.id}`,
            title: `${existingRecord ? 'Updated ' : ''}Sales Invoice ${newInv.invoiceNo}`,
            deltaText: `-${totalOut} ${isPharmacy ? 'Strips' : 'Units'}`,
            isPositive: false,
            detail: `${item.medicineName}${item.batchNo ? ` (${item.batchNo})` : ''} · Just now`,
            timestamp: 'Just now',
          });
        }
        const matchedMed = syncedMedicines.find(
          (m) =>
            (item.medicineId && m.id === item.medicineId) ||
            normText(m.name) === normText(item.medicineName)
        );
        const matchedBatch = workingBatches.find(
          (b) =>
            ((item.medicineId && b.medicineId === item.medicineId) ||
              normText(b.medicineName) === normText(item.medicineName)) &&
            (!item.batchNo?.trim() || normText(b.batchNo) === normText(item.batchNo))
        );
        const resolvedSchedule =
          (item.schedule && item.schedule !== 'None'
            ? item.schedule
            : matchedBatch?.schedule && matchedBatch.schedule !== 'None'
              ? matchedBatch.schedule
              : matchedMed?.schedule) || 'None';

        if (
          isPharmacy &&
          (resolvedSchedule === 'H1' || resolvedSchedule === 'H' || resolvedSchedule === 'X')
        ) {
          workingCompliance.unshift({
            id: `comp-${Date.now()}-${item.id}`,
            date: newInv.date.slice(0, 8),
            invoiceNo: newInv.invoiceNo,
            medicineName: item.medicineName,
            batchNo: item.batchNo,
            buyerName: newInv.customerName,
            prescriber: newInv.prescriber || 'On File Rx',
            qty: item.qty,
            schedule: resolvedSchedule,
            recordType: 'sales',
            fy: resolvedFy,
          });
        }
      }

      if (newInv.paymentMode === 'Credit') {
        const cust = workingCustomers.find((c) => c.id === newInv.customerId);
        const nextBal = (cust?.currentBalance ?? 0) + newInv.grandTotal;
        workingCustomers = workingCustomers.map((c) =>
          c.id === newInv.customerId ? { ...c, currentBalance: nextBal } : c
        );
        workingLedger.unshift({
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

      const nextInvoices = existingRecord
        ? prev.salesInvoices.map((s) => (s.id === existingRecord.id ? newInv : s))
        : [newInv, ...prev.salesInvoices];

      return {
        ...prev,
        medicines: syncedMedicines,
        salesInvoices: nextInvoices,
        batches: workingBatches,
        stockMovements: newMovements.slice(0, 30),
        customers: workingCustomers,
        ledgerEntries: workingLedger,
        complianceRecords: workingCompliance,
      };
    });
    setSelectedInvoiceId(newInv.id);
    setPreviewInvoiceDraft(null);
    showToast(
      existingRecord
        ? `Updated ${newInv.invoiceNo} · Stock & Master synced`
        : `Saved ${newInv.invoiceNo} · Stock & Ledger updated`
    );
    triggerSaveSuccess(
      existingRecord ? 'Invoice Updated Successfully!' : 'Invoice Saved Successfully!',
      `${newInv.invoiceNo} · Stock & Master Synced`
    );
    return newInv;
  };

  const deleteSalesInvoice = (invoiceId: string) => {
    if (!canDeleteRecords) {
      showToast('Only the Firm Owner can delete saved invoices');
      return;
    }
    const existingRecord = workspace.salesInvoices.find((s) => s.id === invoiceId);
    if (!existingRecord) return;
    updateWorkspace((prev) => {
      const restoredBatches = reverseSalesStockImpact(prev.batches, existingRecord);
      const syncedMedicines = syncMedicinesWithBatches(prev.medicines, restoredBatches);

      const updatedCustomers =
        existingRecord.paymentMode === 'Credit'
          ? prev.customers.map((c) =>
              c.id === existingRecord.customerId
                ? { ...c, currentBalance: Math.max(0, c.currentBalance - existingRecord.grandTotal) }
                : c
            )
          : prev.customers;

      const updatedLedger = prev.ledgerEntries.filter(
        (le) =>
          !(
            le.partyType === 'customer' &&
            le.partyId === existingRecord.customerId &&
            normText(le.refNo) === normText(existingRecord.invoiceNo)
          )
      );

      const updatedCompliance = prev.complianceRecords.filter(
        (cr) =>
          !(
            cr.recordType === 'sales' &&
            normText(cr.invoiceNo) === normText(existingRecord.invoiceNo)
          )
      );

      const totalRestored = existingRecord.items.reduce(
        (sum, it) => sum + (Number(it.qty) || 0) + (Number(it.freeQty) || 0),
        0
      );

      return {
        ...prev,
        medicines: syncedMedicines,
        batches: restoredBatches,
        salesInvoices: prev.salesInvoices.filter((s) => s.id !== invoiceId),
        customers: updatedCustomers,
        ledgerEntries: updatedLedger,
        complianceRecords: updatedCompliance,
        stockMovements: [
          {
            id: `mov-del-inv-${Date.now()}`,
            title: `Deleted Invoice ${existingRecord.invoiceNo} (Stock Reversed)`,
            deltaText: `+${totalRestored} ${isPharmacy ? 'Strips' : 'Units'}`,
            isPositive: true,
            detail: `${existingRecord.customerName} · ${existingRecord.items.length} item(s) restored`,
            timestamp: 'Just now',
          },
          ...prev.stockMovements.slice(0, 29),
        ],
      };
    });
    if (selectedInvoiceId === invoiceId) {
      const remaining = workspace.salesInvoices.filter((s) => s.id !== invoiceId);
      setSelectedInvoiceId(remaining[0]?.id ?? '');
    }
    showToast(`Deleted ${existingRecord.invoiceNo} & reversed stock impact`);
  };

  const savePurchaseEntry = (
    pur: Omit<PurchaseEntryRecord, 'id'>,
    existingPurchaseId?: string | null
  ): PurchaseEntryRecord | null => {
    if (!canCreateOrEdit) {
      showToast('View-Only Mode: saving purchase entries is disabled for this firm');
      return null;
    }
    const resolvedFy = pur.fy ? normalizeFyLabel(pur.fy) : getFinancialYearFromDate(pur.date);
    const cleanBillNo = (pur.supplierInvNo || '').trim();

    // Strict Duplicate Supplier Bill / Invoice Number Check (within active firm & FY)
    if (cleanBillNo) {
      const duplicate = findDuplicatePurchaseBill(
        workspace.purchaseEntries,
        pur.supplierName || '',
        cleanBillNo,
        resolvedFy,
        existingPurchaseId
      );
      if (duplicate) {
        showErrorAlert(
          `Error: Duplicate Purchase Bill! Invoice #${cleanBillNo} already exists for this supplier.`,
          'Duplicate Purchase Bill'
        );
        return null;
      }
    }

    const existingRecord = existingPurchaseId
      ? workspace.purchaseEntries.find((p) => p.id === existingPurchaseId)
      : undefined;

    const newPur: PurchaseEntryRecord = {
      ...pur,
      supplierInvNo: cleanBillNo || pur.supplierInvNo,
      fy: resolvedFy,
      id: existingRecord ? existingRecord.id : `pur-${Date.now()}`,
    };

    updateWorkspace((prev) => {
      const updatedMedicines = [...prev.medicines];
      let updatedBatches = [...prev.batches];
      let workingSuppliers = [...prev.suppliers];
      let workingLedger = [...prev.ledgerEntries];
      let workingCompliance = [...prev.complianceRecords];
      const newMovements = [...prev.stockMovements];

      // Edit Safety: Reverse previous purchase stock & supplier balance before applying new items
      if (existingRecord) {
        updatedBatches = reversePurchaseStockImpact(updatedBatches, existingRecord);
        workingSuppliers = workingSuppliers.map((s) =>
          s.id === existingRecord.supplierId
            ? { ...s, currentBalance: Math.max(0, s.currentBalance - existingRecord.netTotal) }
            : s
        );
        workingLedger = workingLedger.filter(
          (le) =>
            !(
              le.partyType === 'supplier' &&
              le.partyId === existingRecord.supplierId &&
              normText(le.refNo) === normText(existingRecord.purchaseNo)
            )
        );
        workingCompliance = workingCompliance.filter(
          (cr) =>
            !(
              cr.recordType === 'purchase' &&
              normText(cr.invoiceNo) ===
                normText(existingRecord.supplierInvNo || existingRecord.purchaseNo)
            )
        );
      }

      for (const item of newPur.items) {
        const totalIn = (Number(item.qty) || 0) + (Number(item.freeQty) || 0);
        const cleanName = item.medicineName.trim();
        const cleanBatch = (item.batchNo || '').trim();
        const cleanExpiry = (item.expiry || '').trim();
        const cleanRack = (item.rackLocation || '').trim().toUpperCase();

        // 1. Sync Medicine / Item Master (update existing or auto-create new item)
        const medIdx = updatedMedicines.findIndex(
          (m) =>
            (item.medicineId && m.id === item.medicineId) ||
            normText(m.name) === normText(cleanName)
        );
        let resolvedMed: MedicineItem;
        if (medIdx >= 0) {
          const existingMed = updatedMedicines[medIdx];
          const computedSaleRate =
            existingMed.saleRate > 0
              ? existingMed.saleRate
              : Math.round((item.purRate || 0) * 1.15 * 100) / 100;
          resolvedMed = {
            ...existingMed,
            oldMrp:
              item.oldMrp !== undefined && item.oldMrp > 0
                ? item.oldMrp
                : existingMed.oldMrp,
            mrp: item.mrp > 0 ? item.mrp : existingMed.mrp,
            purRate: item.purRate > 0 ? item.purRate : existingMed.purRate,
            saleRate: computedSaleRate,
            hsn: item.hsn?.trim() || existingMed.hsn,
            gstPercent: item.gstPercent ?? existingMed.gstPercent,
            manufacturer: item.mfg?.trim() || existingMed.manufacturer,
            pack: item.pack?.trim() || existingMed.pack,
            rackLocation: cleanRack || existingMed.rackLocation || '',
            schedule: isPharmacy && item.schedule ? item.schedule : existingMed.schedule,
            latestBatch: cleanBatch || existingMed.latestBatch || '',
            latestExpiry: cleanExpiry || existingMed.latestExpiry || '',
            supplierName: newPur.supplierName || existingMed.supplierName || '',
          };
          updatedMedicines[medIdx] = resolvedMed;
        } else {
          const newMedId =
            item.medicineId && !item.medicineId.startsWith('med-scan-')
              ? item.medicineId
              : `med-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          resolvedMed = {
            id: newMedId,
            name: cleanName,
            genericSalt: cleanName,
            code: `PRD${(updatedMedicines.length + 101).toString()}`,
            pack: item.pack?.trim() || (isPharmacy ? '1x10' : '1 Pc'),
            manufacturer: item.mfg?.trim() || (isPharmacy ? 'Pharma Mfg' : activeFirm.name),
            category: !isPharmacy
              ? activeFirm.firmType === 'autoparts'
                ? 'Auto Parts'
                : 'General Trade'
              : newPur.formMode === 'surgical'
                ? 'Surgical Supply'
                : newPur.formMode === 'general'
                  ? 'General Trade'
                  : 'Pharmaceuticals',
            hsn: item.hsn?.trim() || (isPharmacy ? '30049099' : ''),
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
            rxRequired:
              isPharmacy &&
              (item.schedule === 'H' || item.schedule === 'H1' || item.schedule === 'X'),
            active: true,
            formType: isPharmacy ? newPur.formMode : 'general',
            latestBatch: cleanBatch,
            latestExpiry: cleanExpiry,
            supplierName: newPur.supplierName || '',
          };
          updatedMedicines.unshift(resolvedMed);
        }

        // 2. Sync Batch-Wise Stock by exact case-insensitive trimmed Item Name + Batch Number
        const resolvedRack = cleanRack || resolvedMed.rackLocation || '';
        const bIdx = findExactBatchIndex(updatedBatches, resolvedMed.name, cleanBatch, resolvedMed.id);
        const resolvedSchedule = (item.schedule || resolvedMed.schedule || 'None') as MedicineItem['schedule'];
        const resolvedOldMrp =
          item.oldMrp !== undefined && item.oldMrp > 0
            ? item.oldMrp
            : resolvedMed.oldMrp || item.mrp || 0;

        if (bIdx >= 0) {
          const existing = updatedBatches[bIdx];
          updatedBatches[bIdx] = {
            ...existing,
            medicineId: resolvedMed.id,
            medicineName: resolvedMed.name,
            manufacturer: item.mfg?.trim() || existing.manufacturer || resolvedMed.manufacturer,
            openPur: existing.openPur + totalIn,
            avail: existing.avail + totalIn,
            mrp: item.mrp > 0 ? item.mrp : existing.mrp,
            oldMrp: resolvedOldMrp > 0 ? resolvedOldMrp : existing.oldMrp,
            ptr: item.purRate > 0 ? item.purRate : existing.ptr,
            saleRate: resolvedMed.saleRate || existing.saleRate,
            hsn: item.hsn?.trim() || existing.hsn || resolvedMed.hsn,
            gstPercent: item.gstPercent ?? existing.gstPercent ?? resolvedMed.gstPercent,
            pack: item.pack?.trim() || existing.pack || resolvedMed.pack,
            schedule: resolvedSchedule,
            supplierName: newPur.supplierName || existing.supplierName || '',
            expiry: cleanExpiry || existing.expiry,
            rackLocation: resolvedRack || existing.rackLocation || '',
          };
        } else {
          updatedBatches.unshift({
            id: `bat-${Date.now()}-${item.id}`,
            medicineId: resolvedMed.id,
            medicineName: resolvedMed.name,
            manufacturer: item.mfg?.trim() || resolvedMed.manufacturer || '',
            batchNo: cleanBatch,
            expiry: cleanExpiry,
            rackLocation: resolvedRack,
            openPur: totalIn,
            soldFree: 0,
            returnsAdj: 0,
            avail: totalIn,
            mrp: item.mrp || resolvedMed.mrp,
            oldMrp: resolvedOldMrp,
            ptr: item.purRate,
            saleRate: resolvedMed.saleRate,
            hsn: item.hsn?.trim() || resolvedMed.hsn,
            gstPercent: item.gstPercent ?? resolvedMed.gstPercent,
            pack: item.pack?.trim() || resolvedMed.pack,
            schedule: resolvedSchedule,
            supplierName: newPur.supplierName || '',
            fefoRank: 1,
          });
        }

        // 3. Log Stock Movement
        newMovements.unshift({
          id: `mov-${Date.now()}-${item.id}`,
          title: `${existingRecord ? 'Updated ' : ''}Purchase ${newPur.purchaseNo}`,
          deltaText: `+${totalIn} ${isPharmacy ? 'Strips' : 'Units'}`,
          isPositive: true,
          detail: `${resolvedMed.name}${cleanBatch ? ` (${cleanBatch})` : ''} · Just now`,
          timestamp: 'Just now',
        });

        // 4. Sync Drug Schedule Compliance Register ONLY for Pharmacy firm with H1 / H / X
        const itemSchedule = item.schedule || resolvedMed.schedule;
        if (
          isPharmacy &&
          (itemSchedule === 'H1' || itemSchedule === 'H' || itemSchedule === 'X')
        ) {
          workingCompliance.unshift({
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

      // Two-Way Auto-Sync: Recompute Medicine Master totalStock from all active batches
      const syncedMedicines = syncMedicinesWithBatches(updatedMedicines, updatedBatches);

      // 5. Sync Supplier Balance & Ledger
      const sup = workingSuppliers.find((s) => s.id === newPur.supplierId);
      const nextSupBal = (sup?.currentBalance ?? 0) + newPur.netTotal;
      workingSuppliers = workingSuppliers.map((s) =>
        s.id === newPur.supplierId ? { ...s, currentBalance: nextSupBal } : s
      );

      workingLedger.unshift({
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
      });

      const nextPurchases = existingRecord
        ? prev.purchaseEntries.map((p) => (p.id === existingRecord.id ? newPur : p))
        : [newPur, ...prev.purchaseEntries];

      return {
        ...prev,
        medicines: syncedMedicines,
        purchaseEntries: nextPurchases,
        batches: updatedBatches,
        stockMovements: newMovements.slice(0, 30),
        suppliers: workingSuppliers,
        ledgerEntries: workingLedger,
        complianceRecords: workingCompliance,
      };
    });
    showToast(
      existingRecord
        ? `Updated ${newPur.purchaseNo} · Stock & Master synced`
        : `Posted ${newPur.purchaseNo} to ${itemLabel} Master, Stock & Supplier Ledger`
    );
    triggerSaveSuccess(
      existingRecord ? 'Purchase Entry Updated!' : 'Purchase Entry Saved!',
      `${newPur.purchaseNo} · Batch Stock & Master Synced`
    );
    return newPur;
  };

  const deletePurchaseEntry = (purchaseId: string) => {
    if (!canDeleteRecords) {
      showToast('Only the Firm Owner can delete saved purchase entries');
      return;
    }
    const existingRecord = workspace.purchaseEntries.find((p) => p.id === purchaseId);
    if (!existingRecord) return;
    updateWorkspace((prev) => {
      const reversedBatches = reversePurchaseStockImpact(prev.batches, existingRecord);
      const syncedMedicines = syncMedicinesWithBatches(prev.medicines, reversedBatches);
      const updatedSuppliers = prev.suppliers.map((s) =>
        s.id === existingRecord.supplierId
          ? { ...s, currentBalance: Math.max(0, s.currentBalance - existingRecord.netTotal) }
          : s
      );
      const updatedLedger = prev.ledgerEntries.filter(
        (le) =>
          !(
            le.partyType === 'supplier' &&
            le.partyId === existingRecord.supplierId &&
            normText(le.refNo) === normText(existingRecord.purchaseNo)
          )
      );
      const updatedCompliance = prev.complianceRecords.filter(
        (cr) =>
          !(
            cr.recordType === 'purchase' &&
            normText(cr.invoiceNo) ===
              normText(existingRecord.supplierInvNo || existingRecord.purchaseNo)
          )
      );
      const totalReversed = existingRecord.items.reduce(
        (sum, it) => sum + (Number(it.qty) || 0) + (Number(it.freeQty) || 0),
        0
      );
      return {
        ...prev,
        medicines: syncedMedicines,
        batches: reversedBatches,
        purchaseEntries: prev.purchaseEntries.filter((p) => p.id !== purchaseId),
        suppliers: updatedSuppliers,
        ledgerEntries: updatedLedger,
        complianceRecords: updatedCompliance,
        stockMovements: [
          {
            id: `mov-del-pur-${Date.now()}`,
            title: `Deleted Purchase ${existingRecord.purchaseNo} (Stock Reversed)`,
            deltaText: `-${totalReversed} ${isPharmacy ? 'Strips' : 'Units'}`,
            isPositive: false,
            detail: `${existingRecord.supplierName} · ${existingRecord.items.length} item(s) reversed`,
            timestamp: 'Just now',
          },
          ...prev.stockMovements.slice(0, 29),
        ],
      };
    });
    showToast(`Deleted ${existingRecord.purchaseNo} & reversed stock impact`);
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
      const nextBatches = prev.batches.map((b) =>
        b.id === batchId
          ? { ...b, returnsAdj: b.returnsAdj + appliedDelta, avail: nextAvail }
          : b
      );
      return {
        ...prev,
        batches: nextBatches,
        medicines: syncMedicinesWithBatches(prev.medicines, nextBatches),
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
    if (!canDeleteRecords) {
      showToast('Only the Firm Owner can delete customers');
      return;
    }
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
    setPreviewChallanDraft(null);
    setDocHubTab('challan');
    setPendingDocPreview(true);
    setScreen('billing-docs');
    showToast(`Generated ${created.challanNo} from ${invoice.invoiceNo}`);
    triggerSaveSuccess('Delivery Challan Created!', `${created.challanNo} from ${invoice.invoiceNo}`);
    return created;
  };

  // Read-only Invoice-to-Challan Preview (NEVER saves to challans or invoices or alters stock)
  const openChallanPreviewFromInvoice = (
    invoice: SalesInvoiceRecord,
    opts: { challanNo?: string; date: string; vehicleNo: string; receiverName: string }
  ): DeliveryChallanRecord => {
    const nextNum = 88 + workspace.challans.length + 1;
    const challanNo = opts.challanNo?.trim() || `DC-2026-${String(nextNum).padStart(3, '0')}`;
    const draft: DeliveryChallanRecord = {
      id: `__preview_dc_${Date.now()}`,
      challanNo,
      date: opts.date || invoice.date,
      vehicleNo: opts.vehicleNo.trim() || 'Pending Vehicle',
      receiverName: opts.receiverName.trim() || invoice.customerName,
      status: 'In Transit',
      sourceInvoiceNo: invoice.invoiceNo,
      fy: invoice.fy || getFinancialYearFromDate(opts.date || invoice.date),
      items: invoice.items.map((item, idx) => ({
        id: `dci-prev-${Date.now()}-${idx}`,
        name: item.medicineName,
        batchNo: item.batchNo || 'STD',
        pack: item.pack || '1x10',
        qty: (Number(item.qty) || 0) + (Number(item.freeQty) || 0),
        status: 'Packed',
      })),
    };
    setPreviewChallanDraft(draft);
    setDocHubTab('challan');
    setPendingDocPreview(true);
    setScreen('billing-docs');
    return draft;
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
    if (!newInv) return;
    setDocHubTab('invoice');
    showToast(`Converted ${quote.quoteNo} into ${newInv.invoiceNo}`);
  };

  const addReturnNote = (note: Omit<ReturnNoteRecord, 'id'>) => {
    const resolvedFy = note.fy ? normalizeFyLabel(note.fy) : getFinancialYearFromDate(note.date);
    const created: ReturnNoteRecord = { ...note, fy: resolvedFy, id: `rn-${Date.now()}` };
    updateWorkspace((prev) => {
      const delta = created.type === 'credit' ? created.qty : -created.qty;
      const exactBatchIdx = findExactBatchIndex(
        prev.batches,
        created.medicineName,
        created.batchNo
      );
      const fallbackBatchIdx =
        exactBatchIdx >= 0
          ? exactBatchIdx
          : prev.batches.findIndex(
              (b) =>
                (created.batchNo.trim() &&
                  normText(b.batchNo) === normText(created.batchNo)) ||
                normText(b.medicineName) === normText(created.medicineName)
            );
      const updatedBatches = prev.batches.map((b, idx) =>
        idx === fallbackBatchIdx
          ? { ...b, returnsAdj: b.returnsAdj + delta, avail: Math.max(0, b.avail + delta) }
          : b
      );

      const newMovements = [
        {
          id: `mov-rn-${Date.now()}`,
          title: `${created.type === 'credit' ? 'Sales Return' : 'Purchase Return'} ${created.noteNo}`,
          deltaText: `${delta >= 0 ? '+' : ''}${delta} ${isPharmacy ? 'Strips' : 'Units'}`,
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
            fy: resolvedFy,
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
            fy: resolvedFy,
          });
        }
      }

      return {
        ...prev,
        returnNotes: [created, ...prev.returnNotes],
        batches: updatedBatches,
        medicines: syncMedicinesWithBatches(prev.medicines, updatedBatches),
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
      if (user) {
        void syncCloudNow();
        triggerSaveSuccess('Saved & Syncing', `All ${firms.length} firms syncing to cloud`);
      } else {
        showToast(`All ${firms.length} firm workspaces saved locally (${now})`);
        triggerSaveSuccess('Workspace Saved', `All ${firms.length} firms synced locally`);
      }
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

  const saveVisitingCard = (card: VisitingCardRecord): VisitingCardRecord => {
    const saved: VisitingCardRecord = {
      ...card,
      id: card.id && card.id.trim() ? card.id : `vcard-${Date.now()}`,
      updatedAt: new Date().toLocaleDateString('en-IN'),
    };
    updateWorkspace((prev) => {
      const list = prev.visitingCards || [];
      const exists = list.some((c) => c.id === saved.id);
      return {
        ...prev,
        visitingCards: exists
          ? list.map((c) => (c.id === saved.id ? saved : c))
          : [saved, ...list],
      };
    });
    showToast(`Saved Visiting Card${saved.businessName ? ` · ${saved.businessName}` : ''}`);
    triggerSaveSuccess('Visiting Card Saved!', saved.businessName || saved.contactPerson || activeFirm.name);
    return saved;
  };

  const deleteVisitingCard = (cardId: string) => {
    if (!canDeleteRecords) {
      showToast('Only the Firm Owner can delete visiting cards');
      return;
    }
    updateWorkspace((prev) => ({
      ...prev,
      visitingCards: (prev.visitingCards || []).filter((c) => c.id !== cardId),
    }));
    showToast('Deleted Visiting Card');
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
        activeFirmAccess,
        activeFirmRole,
        isActiveFirmShared,
        canCreateOrEdit,
        canDeleteRecords,
        canManageFirmSettings,
        allAccessibleFirms,
        sharedFirms,
        entitlements,
        adminProEmails,
        appDownloadLink,
        grantProEmail,
        revokeProEmail,
        updateAppDownloadLink,
        hasVipAccess,
        isNativeAndroid,
        isDesktopWebBlocked,
        isAccountSuspended,
        shouldShowAds,
        remoteSettings,
        updateRemoteSettings,
        getFormUnlockStatus,
        unlockFormWithRewardedAd,
        recordAdActivity,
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
        editingInvoiceId,
        setEditingInvoiceId,
        editingPurchaseId,
        setEditingPurchaseId,
        previewInvoiceDraft,
        setPreviewInvoiceDraft,
        previewChallanDraft,
        setPreviewChallanDraft,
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
        errorAlert,
        showErrorAlert,
        clearErrorAlert,
        saveSalesInvoice,
        deleteSalesInvoice,
        savePurchaseEntry,
        deletePurchaseEntry,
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
        openChallanPreviewFromInvoice,
        convertQuotationToInvoice,
        addReturnNote,
        saveVisitingCard,
        deleteVisitingCard,
        updateQuickActionIds,
        activeFy,
        availableFys,
        setActiveFy,
        addCustomFy,
        resetDemoData,
        lastSavedAt,
        saveStateNow,
        cloudSyncState,
        lastCloudSyncAt,
        cloudSyncError,
        isOnline,
        syncCloudNow,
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
