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
export const ROOT_MASTER_ADMIN_EMAIL = 'nadimkhannnpk2020@gmail.com';
export const MAX_FREE_FIRMS = 1;
export const MAX_PRO_FIRMS = 8;

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const clean = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean);
}

export function isRootMasterAdminEmail(email?: string | null): boolean {
  return normalizeEmail(email) === ROOT_MASTER_ADMIN_EMAIL;
}

/**
 * Computes clean, deterministic plan & feature entitlements.
 * - Permanent Root Master Admin OR any email in `config/admins.proEmails`
 *   gets Lifetime Pro (Ad-Free, 8 firms, Multi-User, Desktop Sync).
 * - All non-listed users receive clean Free Plan flags ready for Play Store monetization.
 */
export function computeUserEntitlements(
  email?: string | null,
  proEmails: string[] = []
): UserEntitlements {
  const cleanEmail = normalizeEmail(email);
  const isRootMasterAdmin = cleanEmail === ROOT_MASTER_ADMIN_EMAIL;
  const normalizedProList = proEmails.map((e) => normalizeEmail(e)).filter(Boolean);
  const isSuperAdmin =
    Boolean(cleanEmail) && (isRootMasterAdmin || normalizedProList.includes(cleanEmail));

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
      planLabel: 'Lifetime Pro — Ad-Free',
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

export function buildSharedAccessDocId(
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
 * Live subscription to Firestore `config/admins` (`proEmails: string[]`).
 * Gracefully degrades to [] if document does not exist yet or rules restrict reads.
 */
export function subscribeAdminProEmails(
  onUpdate: (proEmails: string[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    getAdminsConfigDocRef(),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const data = snap.data() as { proEmails?: unknown };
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
      onUpdate(list);
    },
    (err) => {
      onUpdate([]);
      onError?.(err);
    }
  );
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
      list.sort((a, b) => a.firmName.localeCompare(b.firmName));
      onUpdate(list);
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
      members.sort((a, b) => a.memberEmail.localeCompare(b.memberEmail));
      onUpdate(members);
    },
    (err) => {
      onUpdate([]);
      onError?.(err);
    }
  );
}

/**
 * Adds or updates a team member's role (`owner` | `editor` | `viewer`) in Firestore `sharedAccess`.
 */
export async function upsertSharedAccessMember(params: {
  ownerUid: string;
  ownerEmail?: string | null;
  firm: FirmProfile;
  memberEmail: string;
  role: FirmAccessRole;
}): Promise<SharedAccessRecord> {
  const cleanMember = normalizeEmail(params.memberEmail);
  const cleanOwner = normalizeEmail(params.ownerEmail);

  if (!isValidEmailFormat(cleanMember)) {
    throw new Error('Please enter a valid team member email address.');
  }
  if (cleanOwner && cleanMember === cleanOwner) {
    throw new Error('You are already the Owner of this firm.');
  }

  const nowMs = Date.now();
  const docId = buildSharedAccessDocId(params.ownerUid, params.firm.id, cleanMember);
  const cleanProfile = stripUndefinedDeep(params.firm);

  const record: SharedAccessRecord = {
    id: docId,
    memberEmail: cleanMember,
    ownerUid: params.ownerUid,
    ownerEmail: cleanOwner || undefined,
    firmId: params.firm.id,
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
      serverUpdatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return record;
}

/**
 * Removes a team member's access mapping from Firestore `sharedAccess`.
 */
export async function removeSharedAccessMember(docId: string): Promise<void> {
  if (!docId.trim()) return;
  await deleteDoc(doc(db, 'sharedAccess', docId));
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
