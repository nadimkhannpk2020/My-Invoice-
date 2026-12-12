import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { FirmAccessRole, SharedAccessRecord } from '../types';
import {
  buildWhatsAppTeamInviteUrl,
  removeSharedAccessMember,
  subscribeTeamMembersForOwnerFirm,
  upsertSharedAccessMember,
} from '../services/accessControlService';
import { pushSharedFirmWorkspace, SESSION_CLIENT_ID } from '../services/cloudSyncService';
import { triggerActionFeedback } from '../utils/haptics';
import { Modal } from './Modal';

const ROLE_OPTIONS: Array<{ value: FirmAccessRole; label: string; desc: string }> = [
  {
    value: 'owner',
    label: 'OWNER',
    desc: 'Full control: create, edit, delete, firm/bank/QR settings & team access',
  },
  {
    value: 'editor',
    label: 'EDITOR',
    desc: 'Create & edit bills, purchases, docs, parties & items (no delete or firm/team settings)',
  },
  {
    value: 'viewer',
    label: 'VIEWER',
    desc: 'Read-only view for Dashboard, Reports, Stock, Ledgers & PDF/Print/Share',
  },
];

function roleBadgeClasses(role: FirmAccessRole): string {
  if (role === 'owner') {
    return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200';
  }
  if (role === 'editor') {
    return 'bg-blue-100 text-blue-900 dark:bg-blue-900/50 dark:text-blue-200';
  }
  return 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall back to execCommand below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const TeamAccessSection: React.FC = () => {
  const { user, openAuthPrompt } = useAuth();
  const {
    activeFirm,
    activeFirmAccess,
    activeFirmRole,
    appDownloadLink,
    hasVipAccess,
    workspace,
    showToast,
  } = useApp();

  const [members, setMembers] = useState<SharedAccessRecord[]>([]);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<FirmAccessRole>('editor');
  const [saving, setSaving] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [teamLockModalOpen, setTeamLockModalOpen] = useState(false);
  const [recentInvite, setRecentInvite] = useState<{
    memberEmail: string;
    role: FirmAccessRole;
    firmName: string;
  } | null>(null);

  const isTeamLockedForFreeUser = Boolean(user && !hasVipAccess && !activeFirmAccess.isShared);
  const isFirmOwner = Boolean(user && activeFirmRole === 'owner' && !isTeamLockedForFreeUser);
  const targetOwnerUid = activeFirmAccess.isShared
    ? activeFirmAccess.ownerUid
    : user?.uid || '';
  const targetOwnerEmail = activeFirmAccess.isShared
    ? activeFirmAccess.ownerEmail || user?.email
    : user?.email;
  const targetFirmId = activeFirmAccess.firmId;

  useEffect(() => {
    setRecentInvite(null);
  }, [targetFirmId]);

  useEffect(() => {
    if (!isFirmOwner || !targetOwnerUid || !targetFirmId) {
      setMembers([]);
      return;
    }
    const unsub = subscribeTeamMembersForOwnerFirm(
      targetOwnerUid,
      targetFirmId,
      (list) => {
        setMembers(list);
        setErrorMsg(null);
      },
      (err) => {
        setMembers([]);
        setErrorMsg(err.message || 'Unable to load sharedAccess records from Firestore');
      }
    );
    return () => unsub();
  }, [isFirmOwner, targetOwnerUid, targetFirmId]);

  // Strict role enforcement: hide Team & Multi-User Access management from Viewer and Editor
  if (user && activeFirmRole !== 'owner') {
    return null;
  }

  // Freemium Lock: Multi-User / Team Access is locked across ALL forms for regular free users
  if (isTeamLockedForFreeUser) {
    return (
      <>
        <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-amber-300/80 dark:border-amber-700/60 shadow-sm flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                  lock
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-headline text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface">
                    🔒 Team &amp; Multi-User Access
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-[10px] font-bold uppercase">
                    Pro Plan
                  </span>
                </div>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Invite staff &amp; accountants with Editor or Viewer roles across your business firms.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              setTeamLockModalOpen(true);
            }}
            className="w-full min-h-[44px] px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/60 text-amber-950 dark:text-amber-200 text-[13px] font-bold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              lock
            </span>
            <span>🔒 Unlock Multi-User Team Access</span>
          </button>
        </section>

        <Modal
          open={teamLockModalOpen}
          title="Multi-User Team Access"
          subtitle="Pro Feature"
          onClose={() => setTeamLockModalOpen(false)}
          maxWidthClass="max-w-sm"
        >
          <div className="flex flex-col gap-4 pb-1">
            <div className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                  workspace_premium
                </span>
              </div>
              <p className="text-[13.5px] font-medium text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                Multi-User Team Access is available in Pro Plan (Coming Soon).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTeamLockModalOpen(false)}
              className="w-full min-h-[44px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[13.5px] font-bold"
            >
              OK
            </button>
          </div>
        </Modal>
      </>
    );
  }

  const syncOwnerFirmDocNow = async () => {
    if (!targetOwnerUid || !targetFirmId) return;
    await pushSharedFirmWorkspace(targetOwnerUid, targetFirmId, workspace, SESSION_CLIENT_ID);
  };

  const handleCopyEmail = async (email: string) => {
    const ok = await copyTextToClipboard(email);
    if (ok) {
      setCopiedEmail(email);
      showToast('Gmail copied!');
      window.setTimeout(() => {
        setCopiedEmail((curr) => (curr === email ? null : curr));
      }, 2000);
    } else {
      showToast('Unable to copy email');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !isFirmOwner || !targetOwnerUid) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      // Ensure owner's live firm document exists at users/{ownerUid}/firms/{firmId} before/with sharing
      await syncOwnerFirmDocNow();
      const saved = await upsertSharedAccessMember({
        ownerUid: targetOwnerUid,
        ownerEmail: targetOwnerEmail,
        firm: activeFirm,
        realFirmId: targetFirmId,
        memberEmail,
        role: memberRole,
      });
      setMemberEmail('');
      setRecentInvite({
        memberEmail: saved.memberEmail,
        role: saved.role,
        firmName: activeFirm.name,
      });
      showToast(`Shared ${activeFirm.name} with ${saved.memberEmail} (${saved.role.toUpperCase()})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save team member to Firestore';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (member: SharedAccessRecord, nextRole: FirmAccessRole) => {
    if (!user?.uid || !isFirmOwner || !targetOwnerUid || member.role === nextRole) return;
    setBusyId(member.id);
    setErrorMsg(null);
    try {
      await upsertSharedAccessMember({
        ownerUid: targetOwnerUid,
        ownerEmail: targetOwnerEmail,
        firm: activeFirm,
        realFirmId: targetFirmId,
        memberEmail: member.memberEmail,
        role: nextRole,
      });
      if (recentInvite?.memberEmail === member.memberEmail) {
        setRecentInvite({
          memberEmail: member.memberEmail,
          role: nextRole,
          firmName: activeFirm.name,
        });
      }
      showToast(`Updated ${member.memberEmail} role to ${nextRole.toUpperCase()}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update role';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: SharedAccessRecord) => {
    if (!isFirmOwner) return;
    setBusyId(member.id);
    setErrorMsg(null);
    try {
      await removeSharedAccessMember(member.id, {
        ownerUid: member.ownerUid,
        firmId: member.firmId,
        memberEmail: member.memberEmail,
      });
      if (recentInvite?.memberEmail === member.memberEmail) {
        setRecentInvite(null);
      }
      showToast(`Removed ${member.memberEmail} from ${activeFirm.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove member';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveAllMembers = async () => {
    if (!user?.uid || !isFirmOwner || !targetOwnerUid) return;
    setSyncingAll(true);
    setErrorMsg(null);
    try {
      await syncOwnerFirmDocNow();
      for (const member of members) {
        await upsertSharedAccessMember({
          ownerUid: targetOwnerUid,
          ownerEmail: targetOwnerEmail,
          firm: activeFirm,
          realFirmId: targetFirmId,
          memberEmail: member.memberEmail,
          role: member.role,
        });
      }
      showToast(`Synced ${activeFirm.name} & ${members.length} team access record(s) to Firestore`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sync team access';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-sm flex flex-col gap-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-light-primary/12 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
              group_add
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-[15px] font-bold text-light-on-surface dark:text-dark-on-surface">
                Team &amp; Multi-User Access
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase ${roleBadgeClasses(
                  activeFirmRole
                )}`}
              >
                {activeFirmRole}
              </span>
            </div>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Active Firm:{' '}
              <strong className="text-light-on-surface dark:text-dark-on-surface">
                {activeFirm.name}
              </strong>
            </p>
          </div>
        </div>
        {isFirmOwner && members.length > 0 && (
          <button
            type="button"
            disabled={syncingAll}
            onClick={(e) => {
              triggerActionFeedback(e);
              void handleSaveAllMembers();
            }}
            className="min-h-[36px] px-3 rounded-lg bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[11.5px] font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              cloud_done
            </span>
            <span>{syncingAll ? 'Saving...' : 'Save All'}</span>
          </button>
        )}
      </div>

      {!user ? (
        <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-[12.5px] text-light-on-surface-variant">
            Sign in with your Cloud Account to share this firm with staff or accountants as Owner, Editor, or Viewer.
          </p>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              openAuthPrompt();
            }}
            className="min-h-[40px] px-3.5 rounded-xl bg-light-primary text-light-on-primary text-[12.5px] font-bold shrink-0"
          >
            Sign In
          </button>
        </div>
      ) : (
        <>
          <form onSubmit={handleAddMember} className="flex flex-col gap-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-2">
              <input
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="Staff or accountant Gmail address"
                aria-label="Team member email address"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[13.5px] focus:outline-none focus:ring-2 focus:ring-light-primary/30"
                required
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as FirmAccessRole)}
                aria-label="Team member role"
                className="w-full min-h-[44px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[13px] font-semibold focus:outline-none focus:ring-2 focus:ring-light-primary/30"
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
                <option value="owner">Owner</option>
              </select>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-4 rounded-xl bg-light-primary hover:opacity-95 disabled:opacity-60 text-light-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  person_add
                </span>
                <span>{saving ? 'Saving...' : '+ Add'}</span>
              </button>
            </div>
            {errorMsg && (
              <p className="text-[12px] font-semibold text-light-error bg-light-error-container/40 px-3 py-2 rounded-lg">
                {errorMsg}
              </p>
            )}
          </form>

          {/* Instant Post-Add Quick WhatsApp Invite Toast Banner */}
          {recentInvite && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-400/80 dark:border-emerald-600/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="min-w-0">
                <p className="text-[12px] font-bold text-emerald-950 dark:text-emerald-100">
                  Access granted! Send invite on WhatsApp now:
                </p>
                <p className="text-[12px] text-emerald-900 dark:text-emerald-200 break-all">
                  <strong>{recentInvite.memberEmail}</strong> · {recentInvite.role.toUpperCase()}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildWhatsAppTeamInviteUrl({
                    memberEmail: recentInvite.memberEmail,
                    role: recentInvite.role,
                    firmName: recentInvite.firmName,
                    appDownloadLink,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[12px] font-bold inline-flex items-center gap-1.5 shadow-xs"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    chat
                  </span>
                  <span>WhatsApp Invite</span>
                </a>
                <button
                  type="button"
                  onClick={() => setRecentInvite(null)}
                  aria-label="Dismiss quick invite banner"
                  className="w-8 h-8 rounded-lg text-emerald-900 dark:text-emerald-200 hover:bg-emerald-200/50 dark:hover:bg-emerald-900/50 inline-flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Compact Role Permissions Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {ROLE_OPTIONS.map((opt) => (
              <div
                key={opt.value}
                className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60"
              >
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${roleBadgeClasses(
                    opt.value
                  )}`}
                >
                  {opt.label}
                </span>
                <p className="text-[11px] text-light-on-surface-variant mt-1 leading-snug">
                  {opt.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Registered Team Members Card List */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-light-on-surface-variant">
              <span>Registered Team Members ({members.length})</span>
              <span>Synced live via Firestore sharedAccess</span>
            </div>
            {members.length === 0 ? (
              <p className="text-[12px] text-light-on-surface-variant py-3 px-3 rounded-xl border border-dashed border-light-outline-variant text-center">
                No team members added for {activeFirm.name} yet. Enter a Gmail above to grant OWNER, EDITOR, or VIEWER access.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {members.map((member) => {
                  const whatsappUrl = buildWhatsAppTeamInviteUrl({
                    memberEmail: member.memberEmail,
                    role: member.role,
                    firmName: activeFirm.name,
                    appDownloadLink,
                  });
                  const isCopied = copiedEmail === member.memberEmail;
                  return (
                    <article
                      key={member.id}
                      className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/80 dark:border-dark-outline-variant flex flex-col gap-3"
                    >
                      {/* Top Row: Bold Registered Gmail + Copy Email + Role Badge */}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${roleBadgeClasses(
                                member.role
                              )}`}
                            >
                              {member.role.toUpperCase()}
                            </span>
                            <span className="text-[11px] text-light-on-surface-variant">
                              Registered Gmail · {activeFirm.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-[14px] font-bold text-light-on-surface dark:text-dark-on-surface break-all select-all">
                              {member.memberEmail}
                            </p>
                            <button
                              type="button"
                              onClick={(e) => {
                                triggerActionFeedback(e);
                                void handleCopyEmail(member.memberEmail);
                              }}
                              aria-label={`Copy ${member.memberEmail}`}
                              title="Copy Email"
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
                                isCopied
                                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900 dark:bg-emerald-900/50 dark:border-emerald-600 dark:text-emerald-200'
                                  : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:bg-light-surface-container'
                              }`}
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                {isCopied ? 'check' : 'content_copy'}
                              </span>
                              <span>{isCopied ? 'Copied' : 'Copy Email'}</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Bottom Row: WhatsApp Invite + Role Selector + Remove */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] px-3.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[12px] font-bold inline-flex items-center gap-1.5 shadow-xs shrink-0"
                        >
                          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                            chat
                          </span>
                          <span>WhatsApp Invite</span>
                        </a>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={member.role}
                            disabled={busyId === member.id}
                            onChange={(e) =>
                              handleRoleChange(member, e.target.value as FirmAccessRole)
                            }
                            aria-label={`Change role for ${member.memberEmail}`}
                            className="h-9 px-2.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[12px] font-bold"
                          >
                            <option value="owner">OWNER</option>
                            <option value="editor">EDITOR</option>
                            <option value="viewer">VIEWER</option>
                          </select>
                          <button
                            type="button"
                            disabled={busyId === member.id}
                            onClick={() => handleRemoveMember(member)}
                            aria-label={`Remove ${member.memberEmail}`}
                            className="h-9 px-2.5 rounded-lg border border-light-error/40 text-light-error hover:bg-light-error-container/30 text-[12px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                              person_remove
                            </span>
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
