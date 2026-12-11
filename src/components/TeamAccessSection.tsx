import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { FirmAccessRole, SharedAccessRecord } from '../types';
import {
  removeSharedAccessMember,
  subscribeTeamMembersForOwnerFirm,
  upsertSharedAccessMember,
} from '../services/accessControlService';
import { triggerActionFeedback } from '../utils/haptics';

const ROLE_OPTIONS: Array<{ value: FirmAccessRole; label: string; desc: string }> = [
  {
    value: 'owner',
    label: 'Owner',
    desc: 'Full control: create, edit, delete, firm/bank/QR settings & team access',
  },
  {
    value: 'editor',
    label: 'Editor',
    desc: 'Create & edit bills, purchases, docs, parties & items (no delete or firm settings)',
  },
  {
    value: 'viewer',
    label: 'Viewer',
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

export const TeamAccessSection: React.FC = () => {
  const { user, openAuthPrompt } = useAuth();
  const {
    activeFirm,
    activeFirmAccess,
    activeFirmRole,
    isActiveFirmShared,
    showToast,
  } = useApp();

  const [members, setMembers] = useState<SharedAccessRecord[]>([]);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<FirmAccessRole>('editor');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isPrimaryOwner = Boolean(user && !isActiveFirmShared && activeFirmRole === 'owner');

  useEffect(() => {
    if (!isPrimaryOwner || !user?.uid) {
      setMembers([]);
      return;
    }
    const unsub = subscribeTeamMembersForOwnerFirm(
      user.uid,
      activeFirmAccess.firmId,
      (list) => {
        setMembers(list);
      },
      () => {
        setMembers([]);
      }
    );
    return () => unsub();
  }, [isPrimaryOwner, user?.uid, activeFirmAccess.firmId]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !isPrimaryOwner) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const saved = await upsertSharedAccessMember({
        ownerUid: user.uid,
        ownerEmail: user.email,
        firm: activeFirm,
        memberEmail,
        role: memberRole,
      });
      setMemberEmail('');
      showToast(`Added ${saved.memberEmail} as ${saved.role.toUpperCase()} for ${activeFirm.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to add team member';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (member: SharedAccessRecord, nextRole: FirmAccessRole) => {
    if (!user?.uid || !isPrimaryOwner || member.role === nextRole) return;
    setBusyId(member.id);
    try {
      await upsertSharedAccessMember({
        ownerUid: user.uid,
        ownerEmail: user.email,
        firm: activeFirm,
        memberEmail: member.memberEmail,
        role: nextRole,
      });
      showToast(`Updated ${member.memberEmail} role to ${nextRole.toUpperCase()}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update role');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (member: SharedAccessRecord) => {
    if (!isPrimaryOwner) return;
    setBusyId(member.id);
    try {
      await removeSharedAccessMember(member.id);
      showToast(`Removed ${member.memberEmail} from ${activeFirm.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove member');
    } finally {
      setBusyId(null);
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
              Active Firm: <strong className="text-light-on-surface dark:text-dark-on-surface">{activeFirm.name}</strong>
              {isActiveFirmShared && activeFirmAccess.ownerEmail
                ? ` · Owner: ${activeFirmAccess.ownerEmail}`
                : ''}
            </p>
          </div>
        </div>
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
      ) : !isPrimaryOwner ? (
        <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 flex flex-col gap-1.5">
          <p className="text-[12.5px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            {activeFirmRole === 'viewer'
              ? 'View-Only Access: You can view Dashboard, Reports, Stock, Ledgers, and export/print/share PDFs.'
              : activeFirmRole === 'owner'
                ? 'Shared Owner Access: You have full access to create, edit, and delete records in this shared firm. Only the primary firm owner can modify firm profile settings or manage team members.'
                : 'Editor Access: You can create & edit bills, purchases, docs, parties, and items. Only the Firm Owner can delete records or manage team access.'}
          </p>
          <p className="text-[11.5px] text-light-on-surface-variant">
            Switch to one of your own firms in the Firm Switcher to invite team members.
          </p>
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
                <span>{saving ? 'Adding...' : 'Add'}</span>
              </button>
            </div>
            {errorMsg && (
              <p className="text-[12px] font-semibold text-light-error">{errorMsg}</p>
            )}
          </form>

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

          {/* Active Team Members List */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11.5px] font-semibold text-light-on-surface-variant">
              <span>Shared Members ({members.length})</span>
              <span>Synced live via Cloud Firestore</span>
            </div>
            {members.length === 0 ? (
              <p className="text-[12px] text-light-on-surface-variant py-3 px-3 rounded-xl border border-dashed border-light-outline-variant text-center">
                No team members added for {activeFirm.name} yet. Enter an email above to grant Owner, Editor, or Viewer access.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {members.map((member) => (
                  <div
                    key={member.id}
                    className="p-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                        {member.memberEmail}
                      </p>
                      <p className="text-[11px] text-light-on-surface-variant">
                        Access to {activeFirm.name}
                      </p>
                    </div>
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
                        <option value="owner">Owner</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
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
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
