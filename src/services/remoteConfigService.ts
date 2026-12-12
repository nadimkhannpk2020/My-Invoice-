import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  FirmProfile,
  FormUnlockStatus,
  RegisteredUserSummary,
  RemoteAppSettings,
  SharedAccessRecord,
  UserAdminGrant,
} from '../types';
import { isRootMasterAdminEmail, normalizeEmail } from './accessControlService';

export const APP_CURRENT_VERSION = '1.0';
export const REWARDED_UNLOCK_DURATION_MS = 24 * 60 * 60 * 1000;

/**
 * Canonical 8 form/firm slots managed by Freemium & Super Admin controls.
 * Form 1 (Medicine / Pharmacy) and Form 2 (General / General Supply) are always free by default.
 */
export interface ManagedFormSlot {
  id: string;
  slotNumber: number;
  label: string;
  category: string;
  defaultFree: boolean;
}

export const MANAGED_FORM_SLOTS: ManagedFormSlot[] = [
  { id: 'firm-apex', slotNumber: 1, label: 'Form 1 · Medicine / Pharmacy', category: 'Pharmacy', defaultFree: true },
  { id: 'firm-general-1', slotNumber: 2, label: 'Form 2 · General / General Supply', category: 'General', defaultFree: true },
  { id: 'firm-general-2', slotNumber: 3, label: 'Form 3 · National Trade & Supplies', category: 'General', defaultFree: false },
  { id: 'firm-autoparts', slotNumber: 4, label: 'Form 4 · Auto Parts & Spares', category: 'Auto Parts', defaultFree: false },
  { id: 'firm-general-3', slotNumber: 5, label: 'Form 5 · Wholesale Mart', category: 'General', defaultFree: false },
  { id: 'firm-pharma-2', slotNumber: 6, label: 'Form 6 · Retail Pharmacy 2', category: 'Pharmacy', defaultFree: false },
  { id: 'firm-general-4', slotNumber: 7, label: 'Form 7 · Hardware & Supplies', category: 'General', defaultFree: false },
  { id: 'firm-autoparts-2', slotNumber: 8, label: 'Form 8 · Auto Spares Depot 2', category: 'Auto Parts', defaultFree: false },
];

export const DEFAULT_FREE_FORM_IDS = new Set<string>(['firm-apex', 'firm-general-1']);

export const DEFAULT_REMOTE_APP_SETTINGS: RemoteAppSettings = {
  adsEnabled: true,
  adThreshold: 5,
  freeForms: {
    'firm-apex': true,
    'firm-general-1': true,
    'firm-general-2': false,
    'firm-autoparts': false,
    'firm-general-3': false,
    'firm-pharma-2': false,
    'firm-general-4': false,
    'firm-autoparts-2': false,
  },
  noticeBanner: {
    enabled: false,
    message: '',
  },
  minAppVersion: '1.0',
  updateMessage: 'A new version of MY INVOICE is available. Update now for the latest features and fixes.',
  forceUpdate: false,
};

export function getCanonicalFormIdForFirm(firm: Pick<FirmProfile, 'id' | 'slotNumber'>): string {
  if (MANAGED_FORM_SLOTS.some((s) => s.id === firm.id)) {
    return firm.id;
  }
  const bySlot = MANAGED_FORM_SLOTS.find((s) => s.slotNumber === firm.slotNumber);
  return bySlot ? bySlot.id : firm.id;
}

/**
 * Compares dotted version strings (e.g. "1.0" vs "1.2.0").
 * Returns true if `currentVersion` is strictly older than `minVersion`.
 */
export function isVersionOlderThan(currentVersion: string, minVersion?: string): boolean {
  const cleanMin = (minVersion || '').trim();
  if (!cleanMin) return false;
  const a = currentVersion.split('.').map((p) => parseInt(p.replace(/[^\d]/g, ''), 10) || 0);
  const b = cleanMin.split('.').map((p) => parseInt(p.replace(/[^\d]/g, ''), 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av < bv) return true;
    if (av > bv) return false;
  }
  return false;
}

/**
 * Highest-priority VIP / Master Admin & Team Bypass check.
 * Returns TRUE if:
 * 1. User is a Master Admin.
 * 2. User is added as OWNER / EDITOR / VIEWER in any firm owned by a Master Admin.
 * 3. User has `isPro: true` in Firestore `users/{uid}` or `admin_grants/{email}`, or is in `config/admins.proEmails`.
 */
export function hasFullVipAccess(params: {
  userEmail?: string | null;
  sharedAccessRecords?: SharedAccessRecord[];
  currentFirmOwnerEmail?: string | null;
  adminProEmails?: string[];
  userGrant?: UserAdminGrant | null;
  userDocIsPro?: boolean;
}): boolean {
  const email = normalizeEmail(params.userEmail);
  if (!email) return false;
  if (isRootMasterAdminEmail(email)) return true;

  if (params.currentFirmOwnerEmail && isRootMasterAdminEmail(params.currentFirmOwnerEmail)) {
    return true;
  }

  if (
    Array.isArray(params.sharedAccessRecords) &&
    params.sharedAccessRecords.some((rec) => isRootMasterAdminEmail(rec.ownerEmail))
  ) {
    return true;
  }

  if (params.userDocIsPro || params.userGrant?.isPro) {
    return true;
  }

  if (
    Array.isArray(params.adminProEmails) &&
    params.adminProEmails.some((e) => normalizeEmail(e) === email)
  ) {
    return true;
  }

  return false;
}

export function hasAnyIndividualUnlockedFormGrant(
  userGrant?: UserAdminGrant | null,
  userDocUnlockedForms?: Record<string, boolean>
): boolean {
  const merged = {
    ...(userDocUnlockedForms || {}),
    ...(userGrant?.unlockedForms || {}),
  };
  return Object.values(merged).some(Boolean);
}

/**
 * Evaluates whether a specific firm/form slot is unlocked for the active user.
 */
export function evaluateFormUnlockStatus(params: {
  firm: Pick<FirmProfile, 'id' | 'slotNumber'>;
  isSharedFirm: boolean;
  isVip: boolean;
  remoteSettings: RemoteAppSettings;
  userGrant?: UserAdminGrant | null;
  userDocUnlockedForms?: Record<string, boolean>;
  rewardedUnlocks: Record<string, number>;
  nowMs?: number;
}): FormUnlockStatus {
  if (params.isVip || params.isSharedFirm) {
    return { unlocked: true, reason: 'vip' };
  }

  const canonicalId = getCanonicalFormIdForFirm(params.firm);
  const rawId = params.firm.id;

  // 1. Default 2 free forms (Medicine / Pharmacy & General / General Supply)
  // Respect Super Admin remote toggle if explicitly defined in app_config/settings.freeForms
  const remoteFreeMap = params.remoteSettings.freeForms || {};
  const remoteFlag =
    typeof remoteFreeMap[canonicalId] === 'boolean'
      ? remoteFreeMap[canonicalId]
      : typeof remoteFreeMap[rawId] === 'boolean'
        ? remoteFreeMap[rawId]
        : undefined;

  if (DEFAULT_FREE_FORM_IDS.has(canonicalId) || params.firm.slotNumber === 1 || params.firm.slotNumber === 2) {
    if (remoteFlag !== false) {
      return { unlocked: true, reason: 'free-default' };
    }
  } else if (remoteFlag === true) {
    return { unlocked: true, reason: 'remote-free' };
  }

  // 2. Individual Admin Unlock Grant (users/{uid} or admin_grants/{email})
  const grantMap = {
    ...(params.userDocUnlockedForms || {}),
    ...(params.userGrant?.unlockedForms || {}),
  };
  if (grantMap[canonicalId] === true || grantMap[rawId] === true) {
    return { unlocked: true, reason: 'admin-grant' };
  }

  // 3. Temporary 24-Hour Rewarded Video Ad Unlock
  const now = params.nowMs ?? Date.now();
  const expiresAt = Math.max(
    params.rewardedUnlocks[canonicalId] || 0,
    params.rewardedUnlocks[rawId] || 0
  );
  if (expiresAt > now) {
    return { unlocked: true, reason: 'rewarded', expiresAtMs: expiresAt };
  }

  return { unlocked: false, reason: 'locked' };
}

export function formatRemainingUnlockTime(expiresAtMs: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, expiresAtMs - nowMs);
  const totalMins = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours <= 0) return `${mins}m left`;
  return `${hours}h ${String(mins).padStart(2, '0')}m left`;
}

// ---------- Firestore `app_config/settings` ----------

function getAppConfigSettingsDocRef() {
  return doc(db, 'app_config', 'settings');
}

function normalizeRemoteSettings(raw?: Record<string, unknown>): RemoteAppSettings {
  if (!raw) return { ...DEFAULT_REMOTE_APP_SETTINGS };
  const rawFreeForms =
    raw.freeForms && typeof raw.freeForms === 'object'
      ? (raw.freeForms as Record<string, unknown>)
      : {};
  const mergedFreeForms: Record<string, boolean> = {
    ...DEFAULT_REMOTE_APP_SETTINGS.freeForms,
  };
  for (const [k, v] of Object.entries(rawFreeForms)) {
    if (typeof v === 'boolean') mergedFreeForms[k] = v;
  }

  const rawBanner =
    raw.noticeBanner && typeof raw.noticeBanner === 'object'
      ? (raw.noticeBanner as { enabled?: unknown; message?: unknown })
      : {};

  const parsedThreshold =
    typeof raw.adThreshold === 'number' && Number.isFinite(raw.adThreshold)
      ? Math.max(1, Math.min(50, Math.round(raw.adThreshold)))
      : DEFAULT_REMOTE_APP_SETTINGS.adThreshold;

  return {
    adsEnabled:
      typeof raw.adsEnabled === 'boolean'
        ? raw.adsEnabled
        : DEFAULT_REMOTE_APP_SETTINGS.adsEnabled,
    adThreshold: parsedThreshold,
    freeForms: mergedFreeForms,
    noticeBanner: {
      enabled: Boolean(rawBanner.enabled),
      message: typeof rawBanner.message === 'string' ? rawBanner.message : '',
    },
    minAppVersion:
      typeof raw.minAppVersion === 'string' && raw.minAppVersion.trim()
        ? raw.minAppVersion.trim()
        : DEFAULT_REMOTE_APP_SETTINGS.minAppVersion,
    updateMessage:
      typeof raw.updateMessage === 'string' && raw.updateMessage.trim()
        ? raw.updateMessage.trim()
        : DEFAULT_REMOTE_APP_SETTINGS.updateMessage,
    forceUpdate: Boolean(raw.forceUpdate),
  };
}

export function subscribeRemoteAppSettings(
  onUpdate: (settings: RemoteAppSettings) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    getAppConfigSettingsDocRef(),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ ...DEFAULT_REMOTE_APP_SETTINGS });
        return;
      }
      onUpdate(normalizeRemoteSettings(snap.data() as Record<string, unknown>));
    },
    (err) => {
      onUpdate({ ...DEFAULT_REMOTE_APP_SETTINGS });
      onError?.(err);
    }
  );
}

export async function saveRemoteAppSettings(
  patch: Partial<RemoteAppSettings>,
  actorEmail?: string | null
): Promise<void> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: only the Master Admin can update remote app settings.');
  }
  await setDoc(
    getAppConfigSettingsDocRef(),
    {
      ...patch,
      updatedBy: normalizeEmail(actorEmail),
      updatedAt: serverTimestamp(),
      updatedAtMs: Date.now(),
    },
    { merge: true }
  );
}

// ---------- Firestore `admin_grants/{email}` & `users/{uid}` Profile Sync ----------

function getAdminGrantDocRef(email: string) {
  return doc(db, 'admin_grants', normalizeEmail(email));
}

function parseUnlockedFormsMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

export function subscribeUserAdminGrant(
  email: string,
  onUpdate: (grant: UserAdminGrant | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail) {
    onUpdate(null);
    return () => {};
  }
  return onSnapshot(
    getAdminGrantDocRef(cleanEmail),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onUpdate({
        email: cleanEmail,
        uid: typeof data.uid === 'string' ? data.uid : undefined,
        isPro: Boolean(data.isPro),
        unlockedForms: parseUnlockedFormsMap(data.unlockedForms),
        isSuspended: Boolean(data.isSuspended),
        updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : undefined,
      });
    },
    (err) => {
      onUpdate(null);
      onError?.(err);
    }
  );
}

export function subscribeUserAccountFlags(
  uid: string,
  onUpdate: (flags: {
    isPro: boolean;
    isSuspended: boolean;
    unlockedForms: Record<string, boolean>;
  }) => void
): Unsubscribe {
  if (!uid) {
    onUpdate({ isPro: false, isSuspended: false, unlockedForms: {} });
    return () => {};
  }
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({ isPro: false, isSuspended: false, unlockedForms: {} });
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onUpdate({
        isPro: Boolean(data.isPro),
        isSuspended: Boolean(data.isSuspended),
        unlockedForms: parseUnlockedFormsMap(data.unlockedForms),
      });
    },
    () => {
      onUpdate({ isPro: false, isSuspended: false, unlockedForms: {} });
    }
  );
}

/**
 * Ensures the signed-in user's root profile document `users/{uid}` records their lowercase email
 * so the Super Admin User Stats & Suspension tools can find and count registered accounts.
 * Does NOT touch `users/{uid}/firms/{firmId}` or any firm billing data.
 */
export async function touchUserDirectoryRecord(
  uid: string,
  email?: string | null
): Promise<void> {
  const cleanEmail = normalizeEmail(email);
  if (!uid || !cleanEmail) return;
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        email: cleanEmail,
        appVersion: APP_CURRENT_VERSION,
        lastSeenAt: serverTimestamp(),
        lastSeenAtMs: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking directory heartbeat
  }
}

/**
 * Fetches a user's merged grant status (`admin_grants/{email}` + matching `users/{uid}`)
 * for the Super Admin Remote Control Panel.
 */
export async function lookupUserGrantByEmail(
  targetEmail: string,
  actorEmail?: string | null
): Promise<UserAdminGrant> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: Master Admin access required.');
  }
  const cleanEmail = normalizeEmail(targetEmail);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    throw new Error('Please enter a valid Gmail address.');
  }

  let matchedUid: string | undefined;
  let userDocData: Record<string, unknown> | null = null;
  try {
    const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
    const snap = await getDocs(q);
    if (!snap.empty) {
      matchedUid = snap.docs[0].id;
      userDocData = snap.docs[0].data() as Record<string, unknown>;
    }
  } catch {
    // Continue with admin_grants lookup even if users query is restricted
  }

  let grantData: Record<string, unknown> | null = null;
  try {
    const grantSnap = await getDoc(getAdminGrantDocRef(cleanEmail));
    if (grantSnap.exists()) {
      grantData = grantSnap.data() as Record<string, unknown>;
    }
  } catch {
    // Ignore read error
  }

  const unlockedForms: Record<string, boolean> = {
    ...parseUnlockedFormsMap(userDocData?.unlockedForms),
    ...parseUnlockedFormsMap(grantData?.unlockedForms),
  };

  return {
    email: cleanEmail,
    uid: matchedUid || (typeof grantData?.uid === 'string' ? grantData.uid : undefined),
    isPro: Boolean(grantData?.isPro ?? userDocData?.isPro),
    isSuspended: Boolean(grantData?.isSuspended ?? userDocData?.isSuspended),
    unlockedForms,
    updatedAtMs:
      typeof grantData?.updatedAtMs === 'number' ? grantData.updatedAtMs : undefined,
  };
}

/**
 * Saves Pro status, individual form unlocks, and/or suspension flag for a user email
 * into `admin_grants/{email}` and mirrors to `users/{uid}` if found.
 */
export async function saveUserAdminGrant(
  grant: UserAdminGrant,
  actorEmail?: string | null
): Promise<UserAdminGrant> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: Master Admin access required.');
  }
  const cleanEmail = normalizeEmail(grant.email);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    throw new Error('Please enter a valid Gmail address.');
  }

  const nowMs = Date.now();
  const payload = {
    email: cleanEmail,
    ...(grant.uid ? { uid: grant.uid } : {}),
    isPro: Boolean(grant.isPro),
    isSuspended: Boolean(grant.isSuspended),
    unlockedForms: grant.unlockedForms || {},
    updatedBy: normalizeEmail(actorEmail),
    updatedAt: serverTimestamp(),
    updatedAtMs: nowMs,
  };

  await setDoc(getAdminGrantDocRef(cleanEmail), payload, { merge: true });

  // Also mirror to users/{uid} if a matching registered user doc exists
  let targetUid = grant.uid;
  if (!targetUid) {
    try {
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);
      if (!snap.empty) {
        targetUid = snap.docs[0].id;
      }
    } catch {
      // Non-blocking
    }
  }

  if (targetUid) {
    try {
      await setDoc(
        doc(db, 'users', targetUid),
        {
          isPro: Boolean(grant.isPro),
          isSuspended: Boolean(grant.isSuspended),
          unlockedForms: grant.unlockedForms || {},
          adminUpdatedAtMs: nowMs,
        },
        { merge: true }
      );
    } catch {
      // Non-blocking if rules only allow admin_grants write
    }
  }

  return {
    ...grant,
    email: cleanEmail,
    uid: targetUid,
    updatedAtMs: nowMs,
  };
}

/**
 * Loads live user stats & registered accounts from Firestore `users` + `admin_grants`
 * for the Master Admin Control Panel.
 */
export async function fetchRegisteredUsersOverview(
  actorEmail?: string | null,
  proEmails: string[] = []
): Promise<{
  totalUsers: number;
  proCount: number;
  freeCount: number;
  suspendedCount: number;
  users: RegisteredUserSummary[];
}> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: Master Admin access required.');
  }

  const proSet = new Set(proEmails.map((e) => normalizeEmail(e)).filter(Boolean));
  const grantsByEmail = new Map<string, UserAdminGrant>();

  try {
    const grantsSnap = await getDocs(collection(db, 'admin_grants'));
    grantsSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const email = normalizeEmail((data.email as string) || docSnap.id);
      if (email) {
        grantsByEmail.set(email, {
          email,
          uid: typeof data.uid === 'string' ? data.uid : undefined,
          isPro: Boolean(data.isPro),
          isSuspended: Boolean(data.isSuspended),
          unlockedForms: parseUnlockedFormsMap(data.unlockedForms),
          updatedAtMs: typeof data.updatedAtMs === 'number' ? data.updatedAtMs : undefined,
        });
      }
    });
  } catch {
    // Continue even if admin_grants is empty
  }

  const usersMap = new Map<string, RegisteredUserSummary>();
  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    usersSnap.forEach((docSnap) => {
      const data = docSnap.data() as Record<string, unknown>;
      const email = normalizeEmail(typeof data.email === 'string' ? data.email : '');
      const key = email || docSnap.id;
      const grant = email ? grantsByEmail.get(email) : undefined;
      const isPro =
        Boolean(grant?.isPro) ||
        Boolean(data.isPro) ||
        (Boolean(email) && (isRootMasterAdminEmail(email) || proSet.has(email)));
      const isSuspended = Boolean(grant?.isSuspended ?? data.isSuspended);
      usersMap.set(key, {
        uid: docSnap.id,
        email: email || `User (${docSnap.id.slice(0, 8)})`,
        isPro,
        isSuspended,
        unlockedForms: {
          ...parseUnlockedFormsMap(data.unlockedForms),
          ...(grant?.unlockedForms || {}),
        },
        updatedAtMs:
          typeof data.lastSeenAtMs === 'number'
            ? data.lastSeenAtMs
            : typeof data.updatedAtMs === 'number'
              ? data.updatedAtMs
              : undefined,
      });
    });
  } catch {
    // Fallback to grants-only list if users collection read is restricted
  }

  // Merge any admin_grants emails not yet in users collection
  for (const [email, grant] of grantsByEmail.entries()) {
    if (!usersMap.has(email)) {
      usersMap.set(email, {
        uid: grant.uid || '',
        email,
        isPro: Boolean(grant.isPro || isRootMasterAdminEmail(email) || proSet.has(email)),
        isSuspended: Boolean(grant.isSuspended),
        unlockedForms: grant.unlockedForms || {},
        updatedAtMs: grant.updatedAtMs,
      });
    }
  }

  const list = Array.from(usersMap.values()).sort((a, b) => a.email.localeCompare(b.email));
  const proCount = list.filter((u) => u.isPro).length;
  const suspendedCount = list.filter((u) => u.isSuspended).length;
  const totalUsers = list.length;
  const freeCount = Math.max(0, totalUsers - proCount);

  return {
    totalUsers,
    proCount,
    freeCount,
    suspendedCount,
    users: list,
  };
}
