export type ScreenId =
  | 'business-selection'
  | 'dashboard'
  | 'sales-invoice'
  | 'purchase-entry'
  | 'ai-scanner'
  | 'batch-stock'
  | 'medicine-master'
  | 'add-medicine'
  | 'column-manager'
  | 'billing-docs'
  | 'invoice-print-preview'
  | 'customer-master'
  | 'customer-ledger'
  | 'supplier-master'
  | 'supplier-ledger'
  | 'drug-compliance'
  | 'gst-report'
  | 'more-reports';

export type FormMode = 'pharma' | 'surgical' | 'general';
export type FirmIndustryType = 'pharmacy' | 'general' | 'autoparts';
export type SupplyType = 'intra' | 'inter';
export type TaxMode = 'excl' | 'incl';
export type PaymentMode = 'Credit' | 'UPI' | 'Cash' | 'NEFT';
export type DrugSchedule = 'None' | 'H1' | 'H' | 'X' | 'OTC';

export type ColumnTarget =
  | 'pharma'
  | 'surgical'
  | 'general'
  | 'purchase'
  | 'stock';

export interface ColumnConfig {
  id: string;
  label: string;
  subtitle: string;
  mandatory?: boolean;
  visible: boolean;
  isCustom?: boolean;
}

export interface FirmProfile {
  id: string;
  slotNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  firmType?: FirmIndustryType;
  initials: string;
  name: string;
  businessType:
    | 'Pharmacy / Medicine'
    | 'Wholesale'
    | 'Retail'
    | 'General Supplier'
    | 'Auto Parts Supplier'
    | 'General Trade';
  owner: string;
  fy: string;
  gstin: string;
  drugLicence: string;
  invoicePrefix: string;
  bankName: string;
  bankAccount: string;
  bankIfsc?: string;
  bankBranch?: string;
  printBankDetails?: boolean;
  address: string;
  jurisdiction: string;
  phone?: string;
  email?: string;
  logoDataUrl?: string;
  paymentQrDataUrl?: string;
  defaultShowPaymentQr?: boolean;
  defaultShowDigitalInvoiceQr?: boolean;
  termsAndConditions?: string;
  defaultShowTermsOnInvoice?: boolean;
  defaultShowTermsOnQuotation?: boolean;
  customFields?: Array<{ id: string; label: string; value: string }>;
}

export function isPharmacyFirm(firm?: FirmProfile | null): boolean {
  if (!firm) return true;
  if (firm.firmType) return firm.firmType === 'pharmacy';
  return firm.slotNumber === 1 || firm.slotNumber === 6;
}

export function hasAnyBankDetails(firm?: FirmProfile | null): boolean {
  if (!firm) return false;
  return Boolean(
    firm.bankName?.trim() ||
      firm.bankAccount?.trim() ||
      firm.bankIfsc?.trim() ||
      firm.bankBranch?.trim()
  );
}

export function shouldPrintBankDetails(
  firm?: FirmProfile | null,
  overrideToggle?: boolean
): boolean {
  if (!firm) return false;
  if (!hasAnyBankDetails(firm)) return false;
  if (typeof overrideToggle === 'boolean') return overrideToggle;
  return firm.printBankDetails !== false;
}

export function formatBankDetailsParts(firm?: FirmProfile | null): string[] {
  if (!firm) return [];
  const parts: string[] = [];
  if (firm.bankName?.trim()) parts.push(`Bank: ${firm.bankName.trim()}`);
  if (firm.bankAccount?.trim()) parts.push(`A/C: ${firm.bankAccount.trim()}`);
  if (firm.bankIfsc?.trim()) parts.push(`IFSC: ${firm.bankIfsc.trim()}`);
  if (firm.bankBranch?.trim()) parts.push(`Branch: ${firm.bankBranch.trim()}`);
  return parts;
}

export interface MedicineItem {
  id: string;
  name: string;
  genericSalt: string;
  code: string;
  pack: string;
  manufacturer: string;
  category: string;
  hsn: string;
  gstPercent: number;
  oldMrp: number;
  mrp: number;
  purRate: number;
  saleRate: number;
  schedule: DrugSchedule;
  barcode: string;
  rackLocation?: string;
  minStock: number;
  reorderLevel: number;
  rxRequired: boolean;
  active: boolean;
  formType?: FormMode;
  totalStock?: number;
  latestBatch?: string;
  latestExpiry?: string;
  supplierName?: string;
}

export interface BatchStockItem {
  id: string;
  medicineId: string;
  medicineName: string;
  manufacturer: string;
  batchNo: string;
  expiry: string; // MM/YYYY (optional for non-pharmacy)
  rackLocation?: string;
  openPur: number;
  soldFree: number;
  returnsAdj: number;
  avail: number;
  mrp: number;
  oldMrp?: number;
  ptr: number;
  saleRate?: number;
  hsn?: string;
  gstPercent?: number;
  pack?: string;
  schedule?: DrugSchedule;
  supplierName?: string;
  fefoRank?: number;
}

export interface StockMovement {
  id: string;
  title: string;
  deltaText: string;
  isPositive: boolean;
  detail: string;
  timestamp: string;
}

export interface Customer {
  id: string;
  name: string;
  area: string;
  category: string;
  gstin: string;
  drugLicence: string;
  phone?: string;
  email?: string;
  specialDisc: number;
  creditLimit: number;
  openingBalance: number;
  currentBalance: number;
  status: 'Active' | 'Overdue';
}

export interface Supplier {
  id: string;
  name: string;
  location: string;
  category: string;
  gstin: string;
  drugLicence: string;
  phone?: string;
  email?: string;
  termsDays: number;
  paymentModes: string;
  openingBalance: number;
  currentBalance: number;
}

export interface InvoiceLineItem {
  id: string;
  medicineId: string;
  medicineName: string;
  code: string;
  mfg: string;
  pack: string;
  batchNo: string;
  expiry: string;
  hsn: string;
  oldMrp: number;
  mrp: number;
  qty: number;
  freeQty: number;
  rate: number;
  genDiscPercent: number;
  splDiscPercent: number;
  gstPercent: number;
  schedule: DrugSchedule;
  customValues?: Record<string, string>;
}

export interface SalesInvoiceRecord {
  id: string;
  invoiceNo: string;
  date: string;
  formMode: FormMode;
  supplyType: SupplyType;
  taxMode: TaxMode;
  customerId: string;
  customerName: string;
  customerGstin: string;
  customerDl: string;
  customerPhone?: string;
  customerEmail?: string;
  prescriber?: string;
  paymentMode: PaymentMode;
  items: InvoiceLineItem[];
  grossAmount: number;
  genDiscountAmt: number;
  splDiscountAmt: number;
  taxableValue: number;
  cgstAmt: number;
  sgstAmt: number;
  igstAmt: number;
  freightCharges?: number;
  freightGstEnabled?: boolean;
  freightGstPercent?: number;
  freightGstAmt?: number;
  roundOff: number;
  grandTotal: number;
  fy?: string;
  orderNo?: string;
  orderDate?: string;
  remarks?: string;
  showPaymentQr?: boolean;
  showDigitalInvoiceQr?: boolean;
  showTermsAndConditions?: boolean;
}

export interface PurchaseLineItem {
  id: string;
  medicineId: string;
  medicineName: string;
  mfg: string;
  pack: string;
  batchNo: string;
  expiry: string;
  rackLocation?: string;
  hsn: string;
  oldMrp?: number;
  mrp: number;
  purRate: number;
  discountPercent?: number;
  specialDiscPercent?: number;
  qty: number;
  freeQty: number;
  gstPercent: number;
  schedule?: DrugSchedule | '';
  serialNo?: string;
  customValues?: Record<string, string>;
}

export interface PurchaseEntryRecord {
  id: string;
  purchaseNo: string;
  supplierInvNo: string;
  date: string;
  formMode: FormMode;
  taxMode?: TaxMode;
  supplierId: string;
  supplierName: string;
  supplierGstin: string;
  supplierDl: string;
  items: PurchaseLineItem[];
  genDiscountAmt?: number;
  splDiscountAmt?: number;
  taxableValue?: number;
  gstInput: number;
  netTotal: number;
  fy?: string;
  orderNo?: string;
  orderDate?: string;
  remarks?: string;
}

export interface QuotationRecord {
  id: string;
  quoteNo: string;
  customerName: string;
  validTill: string;
  items: Array<{
    id: string;
    name: string;
    pack: string;
    qty: number;
    rate: number;
    discPercent: number;
    total: number;
  }>;
  totalAmount: number;
  fy?: string;
  showTermsAndConditions?: boolean;
}

export interface DeliveryChallanRecord {
  id: string;
  challanNo: string;
  date: string;
  vehicleNo: string;
  receiverName: string;
  status: 'In Transit' | 'Delivered';
  sourceInvoiceNo?: string;
  fy?: string;
  items: Array<{
    id: string;
    name: string;
    batchNo: string;
    pack: string;
    qty: number;
    status: string;
  }>;
}

export interface ReturnNoteRecord {
  id: string;
  noteNo: string;
  type: 'credit' | 'debit';
  partyName: string;
  medicineName: string;
  batchNo: string;
  qty: number;
  reason: string;
  amount: number;
  date: string;
  fy?: string;
}

export interface LetterPadData {
  toSubject: string;
  body: string;
  date: string;
}

export interface LedgerEntry {
  id: string;
  partyId: string;
  partyType: 'customer' | 'supplier';
  date: string;
  refNo: string;
  particulars: string;
  amount: number;
  drCr: 'Dr' | 'Cr';
  balanceAfter: number;
  fy?: string;
}

export interface ComplianceRecord {
  id: string;
  date: string;
  invoiceNo: string;
  medicineName: string;
  batchNo: string;
  buyerName: string;
  prescriber: string;
  qty: number;
  schedule: DrugSchedule;
  recordType: 'sales' | 'purchase' | 'inspector';
  notes?: string;
  fy?: string;
}

export type VisitingCardThemeId = 'navy' | 'emerald' | 'slate-gold' | 'minimal-white';

export interface VisitingCardRecord {
  id: string;
  businessName: string;
  contactPerson: string;
  designation: string;
  tagline: string;
  primaryPhone: string;
  secondaryPhone?: string;
  email?: string;
  website?: string;
  address: string;
  gstin?: string;
  drugLicence?: string;
  logoDataUrl?: string;
  showContactQr: boolean;
  showPaymentQr: boolean;
  paymentQrDataUrl?: string;
  themeId: VisitingCardThemeId;
  updatedAt: string;
}

export interface FirmWorkspaceData {
  medicines: MedicineItem[];
  batches: BatchStockItem[];
  stockMovements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  salesInvoices: SalesInvoiceRecord[];
  purchaseEntries: PurchaseEntryRecord[];
  quotations: QuotationRecord[];
  challans: DeliveryChallanRecord[];
  returnNotes: ReturnNoteRecord[];
  letterPad: LetterPadData;
  ledgerEntries: LedgerEntry[];
  complianceRecords: ComplianceRecord[];
  columnProfiles: Record<ColumnTarget, ColumnConfig[]>;
  monthlyChart: Array<{ month: string; salesLakhs: number; purchaseLakhs: number }>;
  quickActionIds: string[];
  visitingCards?: VisitingCardRecord[];
}

export interface ScannedPurchaseDraft {
  supplierName: string;
  supplierInvoiceNo: string;
  invoiceDate: string;
  confidence: number;
  lineItems: Array<{
    medicineName: string;
    manufacturer: string;
    pack: string;
    batchNo: string;
    expiry: string;
    qty: number;
    freeQty: number;
    mrp: number;
    purchaseRate: number;
    discountPercent?: number;
    gstPercent: number;
    hsnCode: string;
    rackLocation?: string;
  }>;
}

export type FirmAccessRole = 'owner' | 'editor' | 'viewer';
export type SubscriptionPlan = 'free' | 'pro';

export interface UserEntitlements {
  isRootMasterAdmin: boolean;
  isSuperAdmin: boolean;
  plan: SubscriptionPlan;
  maxFreeFirms: number;
  maxAllowedFirms: number;
  adsEnabled: boolean;
  multiUserEnabled: boolean;
  desktopSyncEnabled: boolean;
  planLabel: string;
}

export interface SharedAccessRecord {
  id: string;
  memberEmail: string;
  ownerUid: string;
  ownerEmail?: string;
  firmId: string;
  firmName: string;
  firmProfile?: FirmProfile;
  role: FirmAccessRole;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FirmAccessDescriptor {
  workspaceKey: string;
  firmId: string;
  ownerUid: string;
  ownerEmail?: string;
  role: FirmAccessRole;
  isShared: boolean;
}

export interface RemoteNoticeBanner {
  enabled: boolean;
  message: string;
}

export interface RemoteAppSettings {
  adsEnabled: boolean;
  adThreshold: number;
  freeForms: Record<string, boolean>;
  noticeBanner: RemoteNoticeBanner;
  minAppVersion: string;
  updateMessage: string;
  forceUpdate?: boolean;
}

export interface UserAdminGrant {
  email: string;
  uid?: string;
  isPro: boolean;
  unlockedForms: Record<string, boolean>;
  isSuspended: boolean;
  updatedAtMs?: number;
}

export interface FormUnlockStatus {
  unlocked: boolean;
  reason: 'vip' | 'free-default' | 'remote-free' | 'admin-grant' | 'rewarded' | 'locked';
  expiresAtMs?: number;
}

export interface RegisteredUserSummary {
  uid: string;
  email: string;
  isPro: boolean;
  isSuspended: boolean;
  unlockedForms: Record<string, boolean>;
  updatedAtMs?: number;
}
