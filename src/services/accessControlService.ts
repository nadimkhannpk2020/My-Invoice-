import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  FirmAccessRole,
  FirmProfile,
  SharedAccessRecord,
  UserEntitlements,
} from '../types';

/**
 * Permanent Root Master Admin email — the ONLY account allowed to render
 * the hidden Super Admin Console UI and manage Firestore `config/admins`.
 */
export const ROOT_MASTER_ADMIN_EMAIL = 'nadimkhannpk2020@gmail.com';
export const MASTER_ADMIN_EMAILS = [ROOT_MASTER_ADMIN_EMAIL] as const;
export const DEFAULT_APP_DOWNLOAD_LINK = 'https://my-invoice-831f1.web.app';
export const MAX_FREE_FIRMS = 2;
export const MAX_PRO_FIRMS = 8;

export interface AdminConfigSnapshot {
  proEmails: string[];
  appDownloadLink: string;
}

export function sanitizeAppDownloadLink(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_APP_DOWNLOAD_LINK;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    // fall through
  }
  return DEFAULT_APP_DOWNLOAD_LINK;
}

export function buildWhatsAppTeamInviteUrl(params: {
  memberEmail: string;
  role: FirmAccessRole;
  firmName: string;
  appDownloadLink?: string;
}): string {
  const cleanEmail = normalizeEmail(params.memberEmail);
  const roleLabel = params.role.toUpperCase();
  const firmName = (params.firmName || 'MY INVOICE').trim();
  const appLink = sanitizeAppDownloadLink(params.appDownloadLink);
  const message = [
    `Hello! You have been granted *${roleLabel}* access to *${firmName}* on *MY INVOICE*.`,
    `Registered Gmail: ${cleanEmail}`,
    `App Link: ${appLink}`,
    `Steps: Open the link / install MY INVOICE and tap "Continue with Google" using ${cleanEmail} to automatically open ${firmName}.`,
  ].join('\n');
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const clean = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

export function isRootMasterAdminEmail(email?: string | null): boolean {
  const clean = normalizeEmail(email);
  return (MASTER_ADMIN_EMAILS as readonly string[]).includes(clean);
}

/**
 * Computes clean, deterministic plan & feature entitlements.
 * - Permanent Root Master Admin OR any email in `config/admins.proEmails`
 *   gets Lifetime Pro (Ad-Free, 8 firms, Multi-User, Desktop Sync).
 * - All non-listed users receive clean Free Plan flags ready for Play Store monetization.
 */
export function computeUserEntitlements(
  email?: string | null,
  proEmails: string[] = [],
  extraVipAccess = false
): UserEntitlements {
  const cleanEmail = normalizeEmail(email);
  const isRootMasterAdmin = isRootMasterAdminEmail(cleanEmail);
  const normalizedProList = proEmails.map((e) => normalizeEmail(e)).filter(Boolean);
  const isSuperAdmin =
    Boolean(cleanEmail) &&
    (isRootMasterAdmin || normalizedProList.includes(cleanEmail) || extraVipAccess);

  if (isSuperAdmin) {
    return {
      isRootMasterAdmin,
      isSuperAdmin: true,
      plan: 'pro',
      maxFreeFirms: MAX_FREE_FIRMS,
      maxAllowedFirms: MAX_PRO_FIRMS,
      adsEnabled: false,
      multiUserEnabled: true,
      desktopSyncEnabled: true,
      planLabel: isRootMasterAdmin ? 'Master Admin · Lifetime Pro' : 'Pro Plan — Ad-Free',
    };
  }

  return {
    isRootMasterAdmin: false,
    isSuperAdmin: false,
    plan: 'free',
    maxFreeFirms: MAX_FREE_FIRMS,
    maxAllowedFirms: MAX_FREE_FIRMS,
    adsEnabled: true,
    multiUserEnabled: false,
    desktopSyncEnabled: false,
    planLabel: 'Free Plan',
  };
}

function getAdminsConfigDocRef() {
  return doc(db, 'config', 'admins');
}

function getSharedAccessCollectionRef() {
  return collection(db, 'sharedAccess');
}

export function sanitizeEmailForDocId(email: string): string {
  return normalizeEmail(email).replace(/[^a-z0-9]/g, '_');
}

export function buildSharedAccessDocId(
  ownerUid: string,
  firmId: string,
  memberEmail: string
): string {
  const safeEmail = sanitizeEmailForDocId(memberEmail);
  const safeFirm = firmId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${ownerUid}_${safeFirm}_${safeEmail}`;
}

function buildLegacySharedAccessDocId(
  ownerUid: string,
  firmId: string,
  memberEmail: string
): string {
  const safeEmail = normalizeEmail(memberEmail).replace(/[^a-z0-9@._-]/g, '_');
  const safeFirm = firmId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${ownerUid}__${safeFirm}__${safeEmail}`;
}

export function buildSharedWorkspaceKey(ownerUid: string, firmId: string): string {
  return `shared__${ownerUid}__${firmId}`;
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Live subscription to Firestore `config/admins` (`proEmails` + `appDownloadLink`).
 * Gracefully degrades to defaults if document does not exist yet or rules restrict reads.
 */
export function subscribeAdminConfig(
  onUpdate: (config: AdminConfigSnapshot) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    getAdminsConfigDocRef(),
    (snap) => {
      if (!snap.exists()) {
        onUpdate({
          proEmails: [],
          appDownloadLink: DEFAULT_APP_DOWNLOAD_LINK,
        });
        return;
      }
      const data = snap.data() as { proEmails?: unknown; appDownloadLink?: unknown };
      const list = Array.isArray(data.proEmails)
        ? Array.from(
            new Set(
              data.proEmails
                .filter((item): item is string => typeof item === 'string')
                .map((e) => normalizeEmail(e))
                .filter(Boolean)
            )
          ).sort((a, b) => a.localeCompare(b))
        : [];
      const link =
        typeof data.appDownloadLink === 'string' && data.appDownloadLink.trim()
          ? sanitizeAppDownloadLink(data.appDownloadLink)
          : DEFAULT_APP_DOWNLOAD_LINK;
      onUpdate({
        proEmails: list,
        appDownloadLink: link,
      });
    },
    (err) => {
      onUpdate({
        proEmails: [],
        appDownloadLink: DEFAULT_APP_DOWNLOAD_LINK,
      });
      onError?.(err);
    }
  );
}

/**
 * Live subscription to Firestore `config/admins` (`proEmails: string[]`).
 */
export function subscribeAdminProEmails(
  onUpdate: (proEmails: string[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return subscribeAdminConfig((cfg) => onUpdate(cfg.proEmails), onError);
}

/**
 * Saves the configurable App Download / Play Store Link in Firestore `config/admins`.
 * Guarded so only the permanent Root Master Admin can invoke this action.
 */
export async function saveAppDownloadLinkToAdmins(
  rawLink: string,
  actorEmail?: string | null
): Promise<string> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: only the Root Master Admin can update the App Download Link.');
  }
  const trimmed = rawLink.trim();
  if (!trimmed) {
    throw new Error('Please enter a valid App Download or Play Store URL.');
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let validUrl: string;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Invalid URL protocol');
    }
    validUrl = parsed.toString().replace(/\/$/, '');
  } catch {
    throw new Error('Please enter a valid URL starting with https:// (e.g. https://my-invoice-831f1.web.app).');
  }

  await setDoc(
    getAdminsConfigDocRef(),
    {
      appDownloadLink: validUrl,
      updatedBy: normalizeEmail(actorEmail),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return validUrl;
}

/**
 * Adds an email address to Firestore `config/admins.proEmails` for instant Lifetime Pro access.
 * Guarded so only the permanent Root Master Admin can invoke this action from the UI.
 */
export async function addProEmailToAdmins(
  emailToAdd: string,
  actorEmail?: string | null
): Promise<string> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: only the Root Master Admin can modify Lifetime Pro access.');
  }
  const clean = normalizeEmail(emailToAdd);
  if (!isValidEmailFormat(clean)) {
    throw new Error('Please enter a valid email address.');
  }
  await setDoc(
    getAdminsConfigDocRef(),
    {
      proEmails: arrayUnion(clean),
      updatedBy: normalizeEmail(actorEmail),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return clean;
}

/**
 * Removes an email address from Firestore `config/admins.proEmails`.
 */
export async function removeProEmailFromAdmins(
  emailToRemove: string,
  actorEmail?: string | null
): Promise<string> {
  if (!isRootMasterAdminEmail(actorEmail)) {
    throw new Error('Unauthorized: only the Root Master Admin can modify Lifetime Pro access.');
  }
  const clean = normalizeEmail(emailToRemove);
  if (clean === ROOT_MASTER_ADMIN_EMAIL) {
    throw new Error('The permanent Root Master Admin account cannot be removed.');
  }
  await setDoc(
    getAdminsConfigDocRef(),
    {
      proEmails: arrayRemove(clean),
      updatedBy: normalizeEmail(actorEmail),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return clean;
}

function parseSharedAccessDoc(id: string, raw: Record<string, unknown>): SharedAccessRecord | null {
  const memberEmail = normalizeEmail(typeof raw.memberEmail === 'string' ? raw.memberEmail : '');
  const ownerUid = typeof raw.ownerUid === 'string' ? raw.ownerUid.trim() : '';
  const firmId = typeof raw.firmId === 'string' ? raw.firmId.trim() : '';
  const firmName = typeof raw.firmName === 'string' ? raw.firmName.trim() : 'Shared Business';
  const roleRaw = typeof raw.role === 'string' ? raw.role.toLowerCase() : 'viewer';
  const role: FirmAccessRole =
    roleRaw === 'owner' || roleRaw === 'editor' || roleRaw === 'viewer' ? roleRaw : 'viewer';

  if (!memberEmail || !ownerUid || !firmId) return null;

  return {
    id,
    memberEmail,
    ownerUid,
    ownerEmail: typeof raw.ownerEmail === 'string' ? normalizeEmail(raw.ownerEmail) : undefined,
    firmId,
    firmName,
    firmProfile:
      raw.firmProfile && typeof raw.firmProfile === 'object'
        ? (raw.firmProfile as FirmProfile)
        : undefined,
    role,
    createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : 0,
    updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : 0,
  };
}

function deduplicateSharedRecords(records: SharedAccessRecord[]): SharedAccessRecord[] {
  const map = new Map<string, SharedAccessRecord>();
  for (const rec of records) {
    const key = `${rec.ownerUid}::${rec.firmId}::${rec.memberEmail}`;
    const existing = map.get(key);
    if (!existing || rec.updatedAtMs >= existing.updatedAtMs) {
      map.set(key, rec);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.firmName.localeCompare(b.firmName));
}

/**
 * One-shot fetch of all firms shared WITH the signed-in member's lowercase email.
 * Used during login bootstrap so invited members immediately load their shared firm
 * instead of landing on an empty brand-new account.
 */
export async function fetchSharedFirmsForMember(
  memberEmail: string
): Promise<SharedAccessRecord[]> {
  const cleanEmail = normalizeEmail(memberEmail);
  if (!cleanEmail) return [];
  try {
    const q = query(getSharedAccessCollectionRef(), where('memberEmail', '==', cleanEmail));
    const snap = await getDocs(q);
    const list: SharedAccessRecord[] = [];
    snap.forEach((docSnap) => {
      const parsed = parseSharedAccessDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
      if (parsed) list.push(parsed);
    });
    return deduplicateSharedRecords(list);
  } catch {
    return [];
  }
}

/**
 * Live subscription to all firms shared WITH the signed-in member's lowercase email.
 * Uses a single-field `where('memberEmail', '==', ...)` query (no composite index required).
 */
export function subscribeSharedFirmsForMember(
  memberEmail: string,
  onUpdate: (records: SharedAccessRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const cleanEmail = normalizeEmail(memberEmail);
  if (!cleanEmail) {
    onUpdate([]);
    return () => {};
  }

  const q = query(getSharedAccessCollectionRef(), where('memberEmail', '==', cleanEmail));
  return onSnapshot(
    q,
    (snap) => {
      const list: SharedAccessRecord[] = [];
      snap.forEach((docSnap) => {
        const parsed = parseSharedAccessDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) list.push(parsed);
      });
      onUpdate(deduplicateSharedRecords(list));
    },
    (err) => {
      onUpdate([]);
      onError?.(err);
    }
  );
}

/**
 * Live subscription to all team members added by an Owner across their firms,
 * filtered client-side by `firmId` (avoids requiring a Firestore composite index).
 */
export function subscribeTeamMembersForOwnerFirm(
  ownerUid: string,
  firmId: string,
  onUpdate: (members: SharedAccessRecord[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!ownerUid || !firmId) {
    onUpdate([]);
    return () => {};
  }

  const q = query(getSharedAccessCollectionRef(), where('ownerUid', '==', ownerUid));
  return onSnapshot(
    q,
    (snap) => {
      const members: SharedAccessRecord[] = [];
      snap.forEach((docSnap) => {
        const parsed = parseSharedAccessDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed && parsed.firmId === firmId) {
          members.push(parsed);
        }
      });
      const deduped = deduplicateSharedRecords(members).sort((a, b) =>
        a.memberEmail.localeCompare(b.memberEmail)
      );
      onUpdate(deduped);
    },
    (err) => {
      onUpdate([]);
      onError?.(err);
    }
  );
}

/**
 * Adds or updates a team member's role (`owner` | `editor` | `viewer`) in Firestore
 * root collection `sharedAccess/{ownerUid}_{firmId}_{memberEmail_sanitized}`.
 */
export async function upsertSharedAccessMember(params: {
  ownerUid: string;
  ownerEmail?: string | null;
  firm: FirmProfile;
  realFirmId?: string;
  memberEmail: string;
  role: FirmAccessRole;
}): Promise<SharedAccessRecord> {
  const cleanMember = normalizeEmail(params.memberEmail);
  const cleanOwner = normalizeEmail(params.ownerEmail);
  const targetFirmId = (params.realFirmId || params.firm.id).trim();

  if (!isValidEmailFormat(cleanMember)) {
    throw new Error('Please enter a valid team member email address.');
  }
  if (cleanOwner && cleanMember === cleanOwner) {
    throw new Error('You are already the Owner of this firm.');
  }

  const nowMs = Date.now();
  const docId = buildSharedAccessDocId(params.ownerUid, targetFirmId, cleanMember);
  const legacyDocId = buildLegacySharedAccessDocId(params.ownerUid, targetFirmId, cleanMember);
  const cleanProfile = stripUndefinedDeep({
    ...params.firm,
    id: targetFirmId,
  });

  const record: SharedAccessRecord = {
    id: docId,
    memberEmail: cleanMember,
    ownerUid: params.ownerUid,
    ownerEmail: cleanOwner || undefined,
    firmId: targetFirmId,
    firmName: params.firm.name,
    firmProfile: cleanProfile,
    role: params.role,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
  };

  await setDoc(
    doc(db, 'sharedAccess', docId),
    {
      ...stripUndefinedDeep(record),
      updatedAt: serverTimestamp(),
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Clean up any legacy double-underscore doc if it existed from earlier builds
  if (legacyDocId !== docId) {
    deleteDoc(doc(db, 'sharedAccess', legacyDocId)).catch(() => {
      // Ignore if legacy doc did not exist
    });
  }

  return record;
}

/**
 * Removes a team member's access mapping from Firestore `sharedAccess`.
 * Deletes both the deterministic `{ownerUid}_{firmId}_{memberEmail_sanitized}` doc
 * and any legacy doc ID if provided.
 */
export async function removeSharedAccessMember(
  docId: string,
  meta?: { ownerUid: string; firmId: string; memberEmail: string }
): Promise<void> {
  const idsToDelete = new Set<string>();
  if (docId.trim()) idsToDelete.add(docId.trim());
  if (meta) {
    idsToDelete.add(buildSharedAccessDocId(meta.ownerUid, meta.firmId, meta.memberEmail));
    idsToDelete.add(buildLegacySharedAccessDocId(meta.ownerUid, meta.firmId, meta.memberEmail));
  }
  await Promise.all(
    Array.from(idsToDelete).map((id) =>
      deleteDoc(doc(db, 'sharedAccess', id)).catch(() => {
        // Ignore missing alternate doc ID
      })
    )
  );
}

/**
 * Keeps `firmName` and `firmProfile` snapshots in `sharedAccess` fresh whenever the Firm Owner
 * edits their Firm Profile (name, GSTIN, logo, bank details, prefix).
 */
export async function syncSharedAccessFirmProfile(
  ownerUid: string,
  firm: FirmProfile
): Promise<void> {
  if (!ownerUid || !firm.id) return;
  try {
    const q = query(getSharedAccessCollectionRef(), where('ownerUid', '==', ownerUid));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    let count = 0;
    const cleanProfile = stripUndefinedDeep(firm);
    snap.forEach((docSnap) => {
      const data = docSnap.data() as { firmId?: string };
      if (data.firmId === firm.id) {
        batch.set(
          docSnap.ref,
          {
            firmName: firm.name,
            firmProfile: cleanProfile,
            updatedAtMs: Date.now(),
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        count += 1;
      }
    });
    if (count > 0) {
      await batch.commit();
    }
  } catch {
    // Non-blocking: team member snapshot update will retry on next profile save
  }
}
