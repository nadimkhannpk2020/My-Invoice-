import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_APP_DOWNLOAD_LINK,
  isRootMasterAdminEmail,
  ROOT_MASTER_ADMIN_EMAIL,
} from '../services/accessControlService';
import {
  APP_CURRENT_VERSION,
  fetchRegisteredUsersOverview,
  lookupUserGrantByEmail,
  MANAGED_FORM_SLOTS,
  saveUserAdminGrant,
} from '../services/remoteConfigService';
import { RegisteredUserSummary, UserAdminGrant } from '../types';
import { triggerActionFeedback } from '../utils/haptics';

type AdminTab = 'users' | 'ads-forms' | 'notice-update';

/**
 * Hidden Dynamic Super Admin Control Panel (6 Remote Features).
 * STRICT VISIBILITY RULE: Renders ONLY for the Root Master Admin.
 * Completely invisible (returns null) for all regular users, staff, and Pro users.
 */
export const SuperAdminConsole: React.FC = () => {
  const { user } = useAuth();
  const {
    adminProEmails,
    appDownloadLink,
    remoteSettings,
    grantProEmail,
    revokeProEmail,
    updateAppDownloadLink,
    updateRemoteSettings,
    showToast,
  } = useApp();

  const isMaster = isRootMasterAdminEmail(user?.email);

  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  // Feature 1: User Pro & Individual Form Unlocker
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookingUpUser, setLookingUpUser] = useState(false);
  const [loadedGrant, setLoadedGrant] = useState<UserAdminGrant | null>(null);
  const [savingGrant, setSavingGrant] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);

  // Feature 2: Ad Frequency & Global Ad Switch
  const [adsEnabledDraft, setAdsEnabledDraft] = useState(remoteSettings.adsEnabled);
  const [adThresholdDraft, setAdThresholdDraft] = useState(String(remoteSettings.adThreshold));
  const [savingAdSettings, setSavingAdSettings] = useState(false);

  // Feature 3: Dynamic Form Free/Lock Toggle
  const [freeFormsDraft, setFreeFormsDraft] = useState<Record<string, boolean>>(
    remoteSettings.freeForms
  );
  const [savingFreeForms, setSavingFreeForms] = useState(false);

  // Feature 4: Global Notice Banner
  const [noticeEnabledDraft, setNoticeEnabledDraft] = useState(
    remoteSettings.noticeBanner.enabled
  );
  const [noticeMessageDraft, setNoticeMessageDraft] = useState(
    remoteSettings.noticeBanner.message
  );
  const [savingNotice, setSavingNotice] = useState(false);

  // Feature 5: Force / Soft App Update Control
  const [minVersionDraft, setMinVersionDraft] = useState(remoteSettings.minAppVersion);
  const [updateMsgDraft, setUpdateMsgDraft] = useState(remoteSettings.updateMessage);
  const [forceUpdateDraft, setForceUpdateDraft] = useState(remoteSettings.forceUpdate);
  const [savingUpdateCtrl, setSavingUpdateCtrl] = useState(false);

  // Feature 6: Live User Stats & Account Suspension
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [suspendingEmail, setSuspendingEmail] = useState<string | null>(null);
  const [userStats, setUserStats] = useState<{
    totalUsers: number;
    proCount: number;
    freeCount: number;
    suspendedCount: number;
    users: RegisteredUserSummary[];
  }>({
    totalUsers: 0,
    proCount: 0,
    freeCount: 0,
    suspendedCount: 0,
    users: [],
  });

  // App Download Link & Legacy config/admins.proEmails quick list
  const [linkInput, setLinkInput] = useState(appDownloadLink || DEFAULT_APP_DOWNLOAD_LINK);
  const [savingLink, setSavingLink] = useState(false);
  const [linkErrorMsg, setLinkErrorMsg] = useState<string | null>(null);
  const [linkSavedNote, setLinkSavedNote] = useState(false);

  const [newProEmail, setNewProEmail] = useState('');
  const [submittingPro, setSubmittingPro] = useState(false);
  const [removingProEmail, setRemovingProEmail] = useState<string | null>(null);
  const [proErrorMsg, setProErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setAdsEnabledDraft(remoteSettings.adsEnabled);
    setAdThresholdDraft(String(remoteSettings.adThreshold));
    setFreeFormsDraft(remoteSettings.freeForms);
    setNoticeEnabledDraft(remoteSettings.noticeBanner.enabled);
    setNoticeMessageDraft(remoteSettings.noticeBanner.message);
    setMinVersionDraft(remoteSettings.minAppVersion);
    setUpdateMsgDraft(remoteSettings.updateMessage);
    setForceUpdateDraft(remoteSettings.forceUpdate);
  }, [remoteSettings]);

  useEffect(() => {
    setLinkInput(appDownloadLink || DEFAULT_APP_DOWNLOAD_LINK);
  }, [appDownloadLink]);

  const loadUserStats = useCallback(async () => {
    if (!isMaster) return;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const overview = await fetchRegisteredUsersOverview(user?.email, adminProEmails);
      setUserStats(overview);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Unable to load user directory stats');
    } finally {
      setStatsLoading(false);
    }
  }, [isMaster, user?.email, adminProEmails]);

  useEffect(() => {
    if (isMaster) {
      void loadUserStats();
    }
  }, [isMaster, loadUserStats]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return userStats.users;
    return userStats.users.filter((u) => u.email.toLowerCase().includes(q));
  }, [userStats.users, userSearch]);

  if (!isMaster) {
    return null;
  }

  // ---------- Handlers ----------

  const handleLookupUser = async (emailOverride?: string) => {
    const target = (emailOverride ?? lookupEmail).trim();
    setGrantError(null);
    if (!target) {
      setGrantError('Enter a user Gmail address to inspect or edit access.');
      return;
    }
    setLookingUpUser(true);
    try {
      const result = await lookupUserGrantByEmail(target, user?.email);
      setLookupEmail(result.email);
      setLoadedGrant(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load user access record';
      setGrantError(msg);
      showToast(msg);
    } finally {
      setLookingUpUser(false);
    }
  };

  const handleSaveUserGrant = async () => {
    if (!loadedGrant) return;
    setGrantError(null);
    setSavingGrant(true);
    try {
      const saved = await saveUserAdminGrant(loadedGrant, user?.email);
      setLoadedGrant(saved);
      showToast(`Saved Pro & form access for ${saved.email}`);
      void loadUserStats();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save user access';
      setGrantError(msg);
      showToast(msg);
    } finally {
      setSavingGrant(false);
    }
  };

  const handleQuickSuspendToggle = async (targetUser: RegisteredUserSummary) => {
    if (isRootMasterAdminEmail(targetUser.email)) {
      showToast('Master Admin account cannot be suspended.');
      return;
    }
    setSuspendingEmail(targetUser.email);
    try {
      const nextSuspended = !targetUser.isSuspended;
      await saveUserAdminGrant(
        {
          email: targetUser.email,
          uid: targetUser.uid || undefined,
          isPro: targetUser.isPro,
          unlockedForms: targetUser.unlockedForms || {},
          isSuspended: nextSuspended,
        },
        user?.email
      );
      if (loadedGrant?.email === targetUser.email) {
        setLoadedGrant({ ...loadedGrant, isSuspended: nextSuspended });
      }
      showToast(
        nextSuspended
          ? `Suspended ${targetUser.email}`
          : `Unsuspended ${targetUser.email}`
      );
      await loadUserStats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update suspension status');
    } finally {
      setSuspendingEmail(null);
    }
  };

  const handleSaveAdSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedThreshold = Math.max(1, Math.min(50, parseInt(adThresholdDraft, 10) || 5));
    setSavingAdSettings(true);
    try {
      await updateRemoteSettings({
        adsEnabled: adsEnabledDraft,
        adThreshold: parsedThreshold,
      });
      setAdThresholdDraft(String(parsedThreshold));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save ad settings');
    } finally {
      setSavingAdSettings(false);
    }
  };

  const handleSaveFreeForms = async () => {
    setSavingFreeForms(true);
    try {
      await updateRemoteSettings({
        freeForms: freeFormsDraft,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save free form toggles');
    } finally {
      setSavingFreeForms(false);
    }
  };

  const handleSaveNoticeBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotice(true);
    try {
      await updateRemoteSettings({
        noticeBanner: {
          enabled: noticeEnabledDraft,
          message: noticeMessageDraft.trim(),
        },
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save notice banner');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleSaveUpdateControl = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUpdateCtrl(true);
    try {
      await updateRemoteSettings({
        minAppVersion: minVersionDraft.trim() || APP_CURRENT_VERSION,
        updateMessage:
          updateMsgDraft.trim() ||
          'A new version of MY INVOICE is available. Update now for the latest features and fixes.',
        forceUpdate: forceUpdateDraft,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save update control');
    } finally {
      setSavingUpdateCtrl(false);
    }
  };

  const handleSaveDownloadLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkErrorMsg(null);
    setLinkSavedNote(false);
    setSavingLink(true);
    try {
      await updateAppDownloadLink(linkInput);
      setLinkSavedNote(true);
      window.setTimeout(() => setLinkSavedNote(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save App Download Link';
      setLinkErrorMsg(msg);
      showToast(msg);
    } finally {
      setSavingLink(false);
    }
  };

  const handleGrantProList = async (e: React.FormEvent) => {
    e.preventDefault();
    setProErrorMsg(null);
    if (!newProEmail.trim()) {
      setProErrorMsg('Enter an email address to grant Lifetime Pro access.');
      return;
    }
    setSubmittingPro(true);
    try {
      await grantProEmail(newProEmail);
      setNewProEmail('');
      void loadUserStats();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update config/admins';
      setProErrorMsg(msg);
      showToast(msg);
    } finally {
      setSubmittingPro(false);
    }
  };

  const handleRevokeProList = async (email: string) => {
    setProErrorMsg(null);
    setRemovingProEmail(email);
    try {
      await revokeProEmail(email);
      void loadUserStats();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove email';
      setProErrorMsg(msg);
      showToast(msg);
    } finally {
      setRemovingProEmail(null);
    }
  };

  return (
    <section className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-[#0F2C59] text-white border border-amber-400/40 shadow-md flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/30 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              admin_panel_settings
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-[16px] font-bold text-white">
                Super Admin Control
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30 text-[10.5px] font-bold">
                Lifetime Pro — Ad-Free
              </span>
            </div>
            <p className="text-[11.5px] text-slate-300 mt-0.5">
              Root Master Admin:{' '}
              <span className="font-mono text-amber-200">{ROOT_MASTER_ADMIN_EMAIL}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-white/10 border border-white/15">
        {(
          [
            { id: 'users', label: 'Users & Grants', icon: 'manage_accounts' },
            { id: 'ads-forms', label: 'Ads & Forms', icon: 'tune' },
            { id: 'notice-update', label: 'Notice & Update', icon: 'campaign' },
          ] as Array<{ id: AdminTab; label: string; icon: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11.5px] font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-amber-400 text-slate-950 shadow-xs'
                  : 'text-slate-200 hover:bg-white/10'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ================= TAB 1: USERS & GRANTS (Features 1 & 6) ================= */}
      {activeTab === 'users' && (
        <div className="flex flex-col gap-4">
          {/* Feature 1: User Pro & Individual Form Unlocker */}
          <div className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3">
            <div>
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  key
                </span>
                <span>1. User Pro &amp; Individual Form Unlocker</span>
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Search any user Gmail to toggle Full Pro Access, unlock individual forms, or suspend access live via{' '}
                <code className="font-mono text-[10.5px] bg-white/10 px-1 rounded">admin_grants</code>.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleLookupUser();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <input
                type="email"
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                placeholder="Enter user Gmail (e.g. buyer@gmail.com)"
                aria-label="Search user Gmail"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 text-[13px] focus:outline-none focus:ring-2 focus:ring-amber-300/60"
                required
              />
              <button
                type="submit"
                disabled={lookingUpUser}
                onClick={(e) => triggerActionFeedback(e)}
                className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  search
                </span>
                <span>{lookingUpUser ? 'Loading...' : 'Load User'}</span>
              </button>
            </form>

            {grantError && (
              <p className="text-[11.5px] font-semibold text-rose-300">{grantError}</p>
            )}

            {loadedGrant && (
              <div className="p-3 rounded-xl bg-slate-950/55 border border-amber-300/30 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold font-mono text-white break-all">
                      {loadedGrant.email}
                    </p>
                    <p className="text-[10.5px] text-slate-300">
                      {loadedGrant.uid
                        ? `Linked UID: ${loadedGrant.uid.slice(0, 12)}...`
                        : 'Pre-grant active (applies automatically when this Gmail logs in)'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        loadedGrant.isPro
                          ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
                          : 'bg-white/10 text-slate-200'
                      }`}
                    >
                      {loadedGrant.isPro ? 'PRO ACTIVE' : 'FREE'}
                    </span>
                    {loadedGrant.isSuspended && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-500/30 text-rose-200 border border-rose-400/40 text-[10px] font-bold">
                        SUSPENDED
                      </span>
                    )}
                  </div>
                </div>

                {/* Master Toggles: Full Pro & Suspend */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="p-2.5 rounded-xl bg-white/8 border border-white/15 flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <span className="block text-[12px] font-bold text-white">
                        Full Pro Access (All 8 Forms)
                      </span>
                      <span className="block text-[10.5px] text-slate-300">
                        Multi-User, Desktop Web, Ad-Free
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={loadedGrant.isPro}
                      onChange={(e) =>
                        setLoadedGrant({ ...loadedGrant, isPro: e.target.checked })
                      }
                      className="w-5 h-5 accent-emerald-400 shrink-0"
                    />
                  </label>

                  <label className="p-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 flex items-center justify-between gap-2 cursor-pointer">
                    <div>
                      <span className="block text-[12px] font-bold text-rose-200">
                        Suspend Account
                      </span>
                      <span className="block text-[10.5px] text-rose-200/80">
                        Blocks app access on login
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={loadedGrant.isSuspended}
                      disabled={isRootMasterAdminEmail(loadedGrant.email)}
                      onChange={(e) =>
                        setLoadedGrant({ ...loadedGrant, isSuspended: e.target.checked })
                      }
                      className="w-5 h-5 accent-rose-500 shrink-0"
                    />
                  </label>
                </div>

                {/* Individual Form Unlock Checkboxes */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Individual Form Unlocks (Even Without Full Pro)
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {MANAGED_FORM_SLOTS.map((slot) => {
                      const checked = Boolean(loadedGrant.unlockedForms?.[slot.id]);
                      return (
                        <label
                          key={slot.id}
                          className={`px-2.5 py-2 rounded-lg border text-[11.5px] flex items-center justify-between gap-2 cursor-pointer ${
                            checked
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                              : 'bg-white/5 border-white/10 text-slate-200'
                          }`}
                        >
                          <span className="truncate">{slot.label}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setLoadedGrant({
                                ...loadedGrant,
                                unlockedForms: {
                                  ...(loadedGrant.unlockedForms || {}),
                                  [slot.id]: e.target.checked,
                                },
                              })
                            }
                            className="w-4 h-4 accent-emerald-400 shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={savingGrant}
                  onClick={(e) => {
                    triggerActionFeedback(e);
                    void handleSaveUserGrant();
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-[13px] inline-flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    save
                  </span>
                  <span>{savingGrant ? 'Saving Access...' : 'Save User Access'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Feature 6: Live User Stats & Account Suspension */}
          <div className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  analytics
                </span>
                <span>6. Live User Stats &amp; Suspension</span>
              </h3>
              <button
                type="button"
                disabled={statsLoading}
                onClick={() => void loadUserStats()}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  refresh
                </span>
                <span>{statsLoading ? 'Loading...' : 'Refresh'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-xl bg-white/10 border border-white/10 text-center">
                <span className="block text-[10px] uppercase tracking-wider text-slate-300">
                  Total Users
                </span>
                <span className="font-mono text-[18px] font-bold text-white">
                  {userStats.totalUsers}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-center">
                <span className="block text-[10px] uppercase tracking-wider text-emerald-200">
                  Pro / VIP
                </span>
                <span className="font-mono text-[18px] font-bold text-emerald-200">
                  {userStats.proCount}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-400/30 text-center">
                <span className="block text-[10px] uppercase tracking-wider text-blue-200">
                  Free Users
                </span>
                <span className="font-mono text-[18px] font-bold text-blue-200">
                  {userStats.freeCount}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-center">
                <span className="block text-[10px] uppercase tracking-wider text-rose-200">
                  Suspended
                </span>
                <span className="font-mono text-[18px] font-bold text-rose-200">
                  {userStats.suspendedCount}
                </span>
              </div>
            </div>

            {statsError && (
              <p className="text-[11.5px] font-semibold text-rose-300">{statsError}</p>
            )}

            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Filter registered users by Gmail..."
              className="w-full min-h-[38px] px-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-amber-300/60"
            />

            <div className="flex flex-col gap-1.5 max-h-[240px] overflow-y-auto pr-0.5">
              {filteredUsers.length === 0 ? (
                <p className="text-[11.5px] text-slate-300 p-3 rounded-xl bg-white/5 text-center">
                  {statsLoading
                    ? 'Loading registered accounts...'
                    : 'No matching registered accounts found.'}
                </p>
              ) : (
                filteredUsers.map((u) => {
                  const isAdminRow = isRootMasterAdminEmail(u.email);
                  const unlockedCount = Object.values(u.unlockedForms || {}).filter(Boolean).length;
                  return (
                    <div
                      key={`${u.email}-${u.uid}`}
                      className="p-2.5 rounded-xl bg-white/8 border border-white/12 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[12px] font-mono font-semibold text-white truncate">
                          {u.email}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold ${
                              u.isPro
                                ? 'bg-emerald-500/25 text-emerald-200'
                                : 'bg-white/15 text-slate-200'
                            }`}
                          >
                            {u.isPro ? 'PRO' : 'FREE'}
                          </span>
                          {unlockedCount > 0 && !u.isPro && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 text-[9.5px] font-bold">
                              +{unlockedCount} Form{unlockedCount > 1 ? 's' : ''}
                            </span>
                          )}
                          {u.isSuspended && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200 text-[9.5px] font-bold">
                              SUSPENDED
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {u.email.includes('@') && (
                          <button
                            type="button"
                            onClick={() => void handleLookupUser(u.email)}
                            className="px-2 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-white text-[10.5px] font-bold"
                          >
                            Manage
                          </button>
                        )}
                        {!isAdminRow && u.email.includes('@') && (
                          <button
                            type="button"
                            disabled={suspendingEmail === u.email}
                            onClick={() => void handleQuickSuspendToggle(u)}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-bold disabled:opacity-50 ${
                              u.isSuspended
                                ? 'bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100'
                                : 'bg-rose-500/25 hover:bg-rose-500/40 text-rose-100'
                            }`}
                          >
                            {suspendingEmail === u.email
                              ? '...'
                              : u.isSuspended
                                ? 'Unsuspend'
                                : 'Suspend'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Legacy config/admins.proEmails Quick List */}
          <div className="p-3.5 rounded-xl bg-white/6 border border-white/12 flex flex-col gap-2.5">
            <span className="text-[11.5px] font-bold text-slate-200">
              VIP Lifetime Pro List (<code className="font-mono text-[10.5px]">config/admins.proEmails</code> · {adminProEmails.length})
            </span>
            <form onSubmit={handleGrantProList} className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={newProEmail}
                onChange={(e) => setNewProEmail(e.target.value)}
                placeholder="Add VIP Gmail to permanent Pro list..."
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder:text-slate-300 text-[12.5px]"
                required
              />
              <button
                type="submit"
                disabled={submittingPro}
                className="min-h-[40px] px-3.5 rounded-xl bg-amber-400/90 hover:bg-amber-300 text-slate-950 font-bold text-[12px] shrink-0 disabled:opacity-60"
              >
                {submittingPro ? 'Adding...' : '+ Add VIP'}
              </button>
            </form>
            {proErrorMsg && (
              <p className="text-[11px] font-semibold text-rose-300">{proErrorMsg}</p>
            )}
            {adminProEmails.length > 0 && (
              <div className="flex flex-col gap-1.5">
                {adminProEmails.map((proEmail) => (
                  <div
                    key={proEmail}
                    className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/10 flex items-center justify-between gap-2"
                  >
                    <span className="text-[12px] font-mono text-white truncate">{proEmail}</span>
                    {!isRootMasterAdminEmail(proEmail) ? (
                      <button
                        type="button"
                        disabled={removingProEmail === proEmail}
                        onClick={() => handleRevokeProList(proEmail)}
                        className="px-2 py-0.5 rounded bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 text-[11px] font-bold shrink-0"
                      >
                        {removingProEmail === proEmail ? '...' : 'Remove'}
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-amber-300 shrink-0">Permanent</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: ADS & FORMS (Features 2 & 3) ================= */}
      {activeTab === 'ads-forms' && (
        <div className="flex flex-col gap-4">
          {/* Feature 2: Ad Frequency & Global Ad Switch */}
          <form
            onSubmit={handleSaveAdSettings}
            className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3"
          >
            <div>
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  ad_units
                </span>
                <span>2. Ad Frequency &amp; Global Ad Switch</span>
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Controls Google AdMob (Test Mode) on Android for regular free users. Master Admin, VIP/Pro users, and your team are always 100% Ad-Free.
              </p>
            </div>

            <label className="p-3 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <span className="block text-[12.5px] font-bold text-white">
                  Global Ads Master Switch ({adsEnabledDraft ? 'ON' : 'OFF'})
                </span>
                <span className="block text-[11px] text-slate-300">
                  Turn OFF to disable all Banner, Interstitial &amp; Rewarded ads globally.
                </span>
              </div>
              <input
                type="checkbox"
                checked={adsEnabledDraft}
                onChange={(e) => setAdsEnabledDraft(e.target.checked)}
                className="w-5 h-5 accent-emerald-400 shrink-0"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2 items-end">
              <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-semibold text-slate-200">
                  Interstitial Activity Threshold (Default: 5 actions)
                </span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={adThresholdDraft}
                  onChange={(e) => setAdThresholdDraft(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-white/10 border border-white/25 text-white font-mono text-[13.5px] focus:outline-none focus:ring-2 focus:ring-amber-300/60"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={savingAdSettings}
                onClick={(e) => triggerActionFeedback(e)}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  save
                </span>
                <span>{savingAdSettings ? 'Saving...' : 'Save Ad Settings'}</span>
              </button>
            </div>
          </form>

          {/* Feature 3: Dynamic Form Free/Lock Toggle */}
          <div className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3">
            <div>
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  lock_open
                </span>
                <span>3. Dynamic Form Free / Lock Toggle</span>
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Choose which of the 8 forms are globally FREE vs LOCKED for regular users (synced via{' '}
                <code className="font-mono text-[10.5px] bg-white/10 px-1 rounded">app_config/settings.freeForms</code>).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MANAGED_FORM_SLOTS.map((slot) => {
                const isFree =
                  typeof freeFormsDraft[slot.id] === 'boolean'
                    ? freeFormsDraft[slot.id]
                    : slot.defaultFree;
                return (
                  <label
                    key={slot.id}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isFree
                        ? 'bg-emerald-500/15 border-emerald-400/40'
                        : 'bg-white/6 border-white/15'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-[12px] font-bold text-white truncate">
                        {slot.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase ${
                          isFree ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {isFree ? 'FREE FOR ALL' : 'LOCKED (REWARDED / PRO)'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isFree}
                      onChange={(e) =>
                        setFreeFormsDraft((prev) => ({
                          ...prev,
                          [slot.id]: e.target.checked,
                        }))
                      }
                      className="w-5 h-5 accent-emerald-400 shrink-0"
                    />
                  </label>
                );
              })}
            </div>

            <button
              type="button"
              disabled={savingFreeForms}
              onClick={(e) => {
                triggerActionFeedback(e);
                void handleSaveFreeForms();
              }}
              className="w-full min-h-[42px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-[13px] inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                save
              </span>
              <span>{savingFreeForms ? 'Saving Form Locks...' : 'Save Form Free / Lock Rules'}</span>
            </button>
          </div>
        </div>
      )}

      {/* ================= TAB 3: NOTICE & UPDATE (Features 4 & 5 + Download Link) ================= */}
      {activeTab === 'notice-update' && (
        <div className="flex flex-col gap-4">
          {/* Feature 4: Global Notice Banner */}
          <form
            onSubmit={handleSaveNoticeBanner}
            className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  campaign
                </span>
                <span>4. Global Notice Banner</span>
              </h3>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11.5px] font-bold text-white">
                <input
                  type="checkbox"
                  checked={noticeEnabledDraft}
                  onChange={(e) => setNoticeEnabledDraft(e.target.checked)}
                  className="w-4 h-4 accent-emerald-400"
                />
                <span>{noticeEnabledDraft ? 'Visible' : 'Hidden'}</span>
              </label>
            </div>
            <textarea
              rows={2}
              value={noticeMessageDraft}
              onChange={(e) => setNoticeMessageDraft(e.target.value)}
              placeholder="Write announcement shown at the top of every user's Home Dashboard..."
              className="w-full px-3 py-2.5 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 text-[12.5px] focus:outline-none focus:ring-2 focus:ring-amber-300/60"
            />
            <button
              type="submit"
              disabled={savingNotice}
              onClick={(e) => triggerActionFeedback(e)}
              className="w-full min-h-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                save
              </span>
              <span>{savingNotice ? 'Publishing...' : 'Save Notice Banner'}</span>
            </button>
          </form>

          {/* Feature 5: Force / Soft App Update Control */}
          <form
            onSubmit={handleSaveUpdateControl}
            className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-bold text-amber-200 flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                  system_update
                </span>
                <span>5. Force / Soft App Update Control</span>
              </h3>
              <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10.5px] text-slate-200">
                App v{APP_CURRENT_VERSION}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-slate-200">
                  Minimum App Version
                </span>
                <input
                  type="text"
                  value={minVersionDraft}
                  onChange={(e) => setMinVersionDraft(e.target.value)}
                  placeholder="e.g. 1.0 or 1.2"
                  className="min-h-[40px] px-3 rounded-xl bg-white/10 border border-white/25 text-white font-mono text-[13px]"
                />
              </label>

              <label className="p-2.5 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between gap-2 cursor-pointer self-end min-h-[40px]">
                <span className="text-[11.5px] font-bold text-white">
                  {forceUpdateDraft ? 'Force Update (Blocking)' : 'Soft Update (Dismissible)'}
                </span>
                <input
                  type="checkbox"
                  checked={forceUpdateDraft}
                  onChange={(e) => setForceUpdateDraft(e.target.checked)}
                  className="w-4 h-4 accent-rose-400 shrink-0"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-slate-200">Update Message</span>
              <textarea
                rows={2}
                value={updateMsgDraft}
                onChange={(e) => setUpdateMsgDraft(e.target.value)}
                placeholder="Message displayed to users on older app versions..."
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 text-[12.5px]"
              />
            </label>

            <button
              type="submit"
              disabled={savingUpdateCtrl}
              onClick={(e) => triggerActionFeedback(e)}
              className="w-full min-h-[40px] rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                save
              </span>
              <span>{savingUpdateCtrl ? 'Saving...' : 'Save Update Control'}</span>
            </button>
          </form>

          {/* App Download / Play Store Link */}
          <form
            onSubmit={handleSaveDownloadLink}
            className="p-3.5 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="super-admin-app-download-link"
                className="text-[12px] font-bold text-amber-200 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  link
                </span>
                <span>App Download / Play Store Link</span>
              </label>
              {linkSavedNote && (
                <span className="text-[11px] font-bold text-emerald-300">Saved</span>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="super-admin-app-download-link"
                type="url"
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                placeholder={DEFAULT_APP_DOWNLOAD_LINK}
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 font-mono text-[12px]"
                required
              />
              <button
                type="submit"
                disabled={savingLink}
                onClick={(e) => triggerActionFeedback(e)}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-[12px] inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  save
                </span>
                <span>{savingLink ? 'Saving...' : 'Save Link'}</span>
              </button>
            </div>
            <p className="text-[10.5px] text-slate-300">
              Used automatically in Update App prompts and Team WhatsApp Invites.
            </p>
            {linkErrorMsg && (
              <p className="text-[11px] font-semibold text-rose-300">{linkErrorMsg}</p>
            )}
          </form>
        </div>
      )}
    </section>
  );
};
