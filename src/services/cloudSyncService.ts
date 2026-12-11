import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import { FirmProfile, FirmWorkspaceData } from '../types';
import { InvoiceAccentId } from '../data/invoiceTemplates';
import { UiAccentId } from '../data/uiThemes';

export interface CloudPersistedPayload {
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

export interface CloudMetaDoc {
  schemaVersion: number;
  email?: string;
  firms: FirmProfile[];
  activeFirmId: string;
  darkMode: boolean;
  language: 'en' | 'hi';
  printThemeId: string;
  printColorId?: InvoiceAccentId;
  uiStyleId?: string;
  uiAccentId?: UiAccentId;
  activeFy?: string;
  customFys?: string[];
  updatedAtMs: number;
  lastWriterClientId?: string;
}

export type CloudSyncState =
  | 'local'
  | 'syncing'
  | 'synced'
  | 'offline-pending'
  | 'error';

export const SESSION_CLIENT_ID = `client-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

/**
 * Recursively strips `undefined` properties so Firestore setDoc/writeBatch
 * never rejects optional TypeScript fields (e.g. oldMrp, rackLocation, logoDataUrl).
 */
function stripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function getMetaDocRef(userId: string) {
  return doc(db, 'users', userId, 'appData', 'meta');
}

function getFirmDocRef(userId: string, firmId: string) {
  return doc(db, 'users', userId, 'firms', firmId);
}

function getFirmsCollectionRef(userId: string) {
  return collection(db, 'users', userId, 'firms');
}

function extractWorkspaceData(raw: Record<string, unknown>): FirmWorkspaceData {
  const {
    firmId: _firmId,
    updatedAtMs: _updatedAtMs,
    lastWriterClientId: _lastWriterClientId,
    serverUpdatedAt: _serverUpdatedAt,
    ...rest
  } = raw;
  return rest as unknown as FirmWorkspaceData;
}

export function extractMetaFromPayload(
  payload: CloudPersistedPayload,
  email: string | null,
  updatedAtMs: number,
  clientId: string
): CloudMetaDoc {
  return stripUndefined({
    schemaVersion: 1,
    email: email || undefined,
    firms: payload.firms,
    activeFirmId: payload.activeFirmId,
    darkMode: payload.darkMode,
    language: payload.language,
    printThemeId: payload.printThemeId,
    printColorId: payload.printColorId,
    uiStyleId: payload.uiStyleId,
    uiAccentId: payload.uiAccentId,
    activeFy: payload.activeFy,
    customFys: payload.customFys,
    updatedAtMs,
    lastWriterClientId: clientId,
  });
}

export function buildMetaFingerprint(payload: CloudPersistedPayload): string {
  return JSON.stringify({
    firms: payload.firms,
    activeFirmId: payload.activeFirmId,
    darkMode: payload.darkMode,
    language: payload.language,
    printThemeId: payload.printThemeId,
    printColorId: payload.printColorId,
    uiStyleId: payload.uiStyleId,
    uiAccentId: payload.uiAccentId,
    activeFy: payload.activeFy,
    customFys: payload.customFys,
  });
}

export interface LoadedCloudState {
  exists: boolean;
  payload: CloudPersistedPayload | null;
  updatedAtMs: number;
  fromCache: boolean;
}

/**
 * Fetches user data strictly under `users/{userId}/appData/meta` and `users/{userId}/firms/*`.
 * Works both online and offline via Firestore's IndexedDB persistent local cache.
 */
export async function loadUserCloudState(userId: string): Promise<LoadedCloudState> {
  const metaSnap = await getDoc(getMetaDocRef(userId));
  if (!metaSnap.exists()) {
    return {
      exists: false,
      payload: null,
      updatedAtMs: 0,
      fromCache: metaSnap.metadata.fromCache,
    };
  }

  const meta = metaSnap.data() as CloudMetaDoc;
  const firmsSnap = await getDocs(getFirmsCollectionRef(userId));
  const workspaces: Record<string, FirmWorkspaceData> = {};
  firmsSnap.forEach((docSnap) => {
    workspaces[docSnap.id] = extractWorkspaceData(docSnap.data() as Record<string, unknown>);
  });

  if (!Array.isArray(meta.firms) || meta.firms.length === 0) {
    return {
      exists: false,
      payload: null,
      updatedAtMs: 0,
      fromCache: metaSnap.metadata.fromCache,
    };
  }

  return {
    exists: true,
    payload: {
      firms: meta.firms,
      activeFirmId: meta.activeFirmId,
      workspaces,
      darkMode: Boolean(meta.darkMode),
      language: meta.language === 'hi' ? 'hi' : 'en',
      printThemeId: meta.printThemeId || 'classic-pharma',
      printColorId: meta.printColorId,
      uiStyleId: meta.uiStyleId,
      uiAccentId: meta.uiAccentId,
      activeFy: meta.activeFy,
      customFys: Array.isArray(meta.customFys) ? meta.customFys : [],
    },
    updatedAtMs: typeof meta.updatedAtMs === 'number' ? meta.updatedAtMs : 0,
    fromCache: metaSnap.metadata.fromCache || firmsSnap.metadata.fromCache,
  };
}

/**
 * Atomically uploads the complete user state (all 8 firm profiles + settings + each firm's workspace)
 * strictly under `users/{userId}/...`.
 */
export async function pushFullCloudState(
  userId: string,
  email: string | null,
  payload: CloudPersistedPayload,
  clientId: string = SESSION_CLIENT_ID
): Promise<number> {
  const nowMs = Date.now();
  const batch = writeBatch(db);

  const metaDoc = extractMetaFromPayload(payload, email, nowMs, clientId);
  batch.set(getMetaDocRef(userId), {
    ...metaDoc,
    serverUpdatedAt: serverTimestamp(),
  });

  for (const firm of payload.firms) {
    const ws = payload.workspaces[firm.id];
    if (!ws) continue;
    batch.set(getFirmDocRef(userId, firm.id), {
      ...stripUndefined(ws),
      firmId: firm.id,
      updatedAtMs: nowMs,
      lastWriterClientId: clientId,
      serverUpdatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return nowMs;
}

/**
 * Diff-based cloud push: writes only the modified meta document and/or modified firm workspace doc(s).
 */
export async function pushChangedCloudState(
  userId: string,
  email: string | null,
  payload: CloudPersistedPayload,
  changedMeta: boolean,
  changedFirmIds: string[],
  clientId: string = SESSION_CLIENT_ID
): Promise<number> {
  if (!changedMeta && changedFirmIds.length === 0) return Date.now();

  const nowMs = Date.now();
  const batch = writeBatch(db);

  if (changedMeta) {
    const metaDoc = extractMetaFromPayload(payload, email, nowMs, clientId);
    batch.set(getMetaDocRef(userId), {
      ...metaDoc,
      serverUpdatedAt: serverTimestamp(),
    });
  }

  for (const firmId of changedFirmIds) {
    const ws = payload.workspaces[firmId];
    if (!ws) continue;
    batch.set(getFirmDocRef(userId, firmId), {
      ...stripUndefined(ws),
      firmId,
      updatedAtMs: nowMs,
      lastWriterClientId: clientId,
      serverUpdatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return nowMs;
}

export interface RemoteCloudPatch {
  meta?: CloudMetaDoc;
  firms?: Record<string, FirmWorkspaceData>;
}

/**
 * Subscribes to live two-way updates under `users/{userId}/appData/meta` and `users/{userId}/firms`.
 * Ignores echoes written by the same device session so local typing never flickers.
 */
export function subscribeUserCloudState(
  userId: string,
  clientId: string,
  callbacks: {
    onRemotePatch: (patch: RemoteCloudPatch) => void;
    onMetadataChange: (info: { fromCache: boolean; hasPendingWrites: boolean }) => void;
    onError: (error: Error) => void;
  }
): Unsubscribe {
  let metaFromCache = false;
  let metaPending = false;
  let firmsFromCache = false;
  let firmsPending = false;

  const emitMetadata = () => {
    callbacks.onMetadataChange({
      fromCache: metaFromCache || firmsFromCache,
      hasPendingWrites: metaPending || firmsPending,
    });
  };

  const unsubMeta = onSnapshot(
    getMetaDocRef(userId),
    { includeMetadataChanges: true },
    (snap) => {
      metaFromCache = snap.metadata.fromCache;
      metaPending = snap.metadata.hasPendingWrites;
      emitMetadata();

      if (!snap.exists()) return;
      if (snap.metadata.hasPendingWrites) return;
      const data = snap.data() as CloudMetaDoc;
      if (data.lastWriterClientId === clientId) return;
      callbacks.onRemotePatch({ meta: data });
    },
    (err) => {
      callbacks.onError(err);
    }
  );

  const unsubFirms = onSnapshot(
    getFirmsCollectionRef(userId),
    { includeMetadataChanges: true },
    (snap) => {
      firmsFromCache = snap.metadata.fromCache;
      firmsPending = snap.metadata.hasPendingWrites;
      emitMetadata();

      if (snap.metadata.hasPendingWrites) return;
      const updatedFirms: Record<string, FirmWorkspaceData> = {};
      let hasRemoteChanges = false;
      snap.docChanges().forEach((change) => {
        if (change.type === 'added' || change.type === 'modified') {
          const raw = change.doc.data() as Record<string, unknown>;
          if (raw.lastWriterClientId === clientId) return;
          updatedFirms[change.doc.id] = extractWorkspaceData(raw);
          hasRemoteChanges = true;
        }
      });
      if (hasRemoteChanges) {
        callbacks.onRemotePatch({ firms: updatedFirms });
      }
    },
    (err) => {
      callbacks.onError(err);
    }
  );

  return () => {
    unsubMeta();
    unsubFirms();
  };
}

/**
 * Pushes a single shared firm workspace directly to the owner's primary Firestore path
 * `users/{ownerUid}/firms/{firmId}` (used only by Owner / Editor roles).
 */
export async function pushSharedFirmWorkspace(
  ownerUid: string,
  firmId: string,
  workspace: FirmWorkspaceData,
  clientId: string = SESSION_CLIENT_ID
): Promise<number> {
  const nowMs = Date.now();
  await setDoc(getFirmDocRef(ownerUid, firmId), {
    ...stripUndefined(workspace),
    firmId,
    updatedAtMs: nowMs,
    lastWriterClientId: clientId,
    serverUpdatedAt: serverTimestamp(),
  });
  return nowMs;
}

function normalizeSharedWorkspace(raw: Record<string, unknown>): FirmWorkspaceData {
  const base = extractWorkspaceData(raw) as Partial<FirmWorkspaceData>;
  return {
    ...base,
    medicines: Array.isArray(base.medicines) ? base.medicines : [],
    batches: Array.isArray(base.batches) ? base.batches : [],
    stockMovements: Array.isArray(base.stockMovements) ? base.stockMovements : [],
    customers: Array.isArray(base.customers) ? base.customers : [],
    suppliers: Array.isArray(base.suppliers) ? base.suppliers : [],
    salesInvoices: Array.isArray(base.salesInvoices) ? base.salesInvoices : [],
    purchaseEntries: Array.isArray(base.purchaseEntries) ? base.purchaseEntries : [],
    quotations: Array.isArray(base.quotations) ? base.quotations : [],
    challans: Array.isArray(base.challans) ? base.challans : [],
    returnNotes: Array.isArray(base.returnNotes) ? base.returnNotes : [],
    ledgerEntries: Array.isArray(base.ledgerEntries) ? base.ledgerEntries : [],
    complianceRecords: Array.isArray(base.complianceRecords) ? base.complianceRecords : [],
    monthlyChart: Array.isArray(base.monthlyChart) ? base.monthlyChart : [],
    quickActionIds: Array.isArray(base.quickActionIds) ? base.quickActionIds : [],
    visitingCards: Array.isArray(base.visitingCards) ? base.visitingCards : [],
    letterPad: base.letterPad || {
      date: new Date().toISOString().slice(0, 10),
      toSubject: '',
      body: '',
    },
    columnProfiles: base.columnProfiles || {
      pharma: [],
      surgical: [],
      general: [],
      purchase: [],
      stock: [],
    },
  };
}

/**
 * Subscribes to live two-way updates for a single shared firm stored at
 * `users/{ownerUid}/firms/{firmId}` so team members always stay synced with the owner.
 */
export function subscribeSharedFirmWorkspace(
  ownerUid: string,
  firmId: string,
  clientId: string,
  callbacks: {
    onData: (workspace: FirmWorkspaceData, isRemoteEcho: boolean) => void;
    onMetadataChange?: (info: { fromCache: boolean; hasPendingWrites: boolean }) => void;
    onError?: (error: Error) => void;
  }
): Unsubscribe {
  return onSnapshot(
    getFirmDocRef(ownerUid, firmId),
    { includeMetadataChanges: true },
    (snap) => {
      callbacks.onMetadataChange?.({
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
      if (!snap.exists()) return;
      if (snap.metadata.hasPendingWrites) return;
      const raw = snap.data() as Record<string, unknown>;
      const isSameClientEcho = raw.lastWriterClientId === clientId;
      callbacks.onData(normalizeSharedWorkspace(raw), isSameClientEcho);
    },
    (err) => {
      callbacks.onError?.(err);
    }
  );
}

