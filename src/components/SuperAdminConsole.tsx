import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_APP_DOWNLOAD_LINK,
  isRootMasterAdminEmail,
  ROOT_MASTER_ADMIN_EMAIL,
} from '../services/accessControlService';
import { triggerActionFeedback } from '../utils/haptics';

/**
 * Hidden Dynamic Super Admin Console.
 * STRICT VISIBILITY RULE: Renders ONLY when
 * `currentUser?.email?.toLowerCase() === 'nadimkhannpk2020@gmail.com'`.
 * Completely invisible (returns null) for all regular users and added Pro users.
 */
export const SuperAdminConsole: React.FC = () => {
  const { user } = useAuth();
  const {
    adminProEmails,
    appDownloadLink,
    grantProEmail,
    revokeProEmail,
    updateAppDownloadLink,
    showToast,
  } = useApp();

  const [newEmail, setNewEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [linkInput, setLinkInput] = useState(appDownloadLink || DEFAULT_APP_DOWNLOAD_LINK);
  const [savingLink, setSavingLink] = useState(false);
  const [linkErrorMsg, setLinkErrorMsg] = useState<string | null>(null);
  const [linkSavedNote, setLinkSavedNote] = useState(false);

  useEffect(() => {
    setLinkInput(appDownloadLink || DEFAULT_APP_DOWNLOAD_LINK);
  }, [appDownloadLink]);

  if (!isRootMasterAdminEmail(user?.email)) {
    return null;
  }

  const handleGrantPro = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newEmail.trim()) {
      setErrorMsg('Enter an email address to grant Lifetime Pro access.');
      return;
    }
    setSubmitting(true);
    try {
      await grantProEmail(newEmail);
      setNewEmail('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update config/admins';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokePro = async (email: string) => {
    setErrorMsg(null);
    setRemovingEmail(email);
    try {
      await revokeProEmail(email);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to remove email';
      setErrorMsg(msg);
      showToast(msg);
    } finally {
      setRemovingEmail(null);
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

  return (
    <section className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-[#0F2C59] text-white border border-amber-400/40 shadow-md flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-300 border border-amber-300/30 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              admin_panel_settings
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-headline text-[15.5px] font-bold text-white">
                Super Admin Console
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/30 text-[10.5px] font-bold">
                Lifetime Pro — Ad-Free
              </span>
            </div>
            <p className="text-[11.5px] text-slate-300 mt-0.5">
              Root Master Admin: <span className="font-mono text-amber-200">{ROOT_MASTER_ADMIN_EMAIL}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Configurable App Download / Play Store Link */}
      <form
        onSubmit={handleSaveDownloadLink}
        className="p-3 rounded-xl bg-white/8 border border-white/15 flex flex-col gap-2"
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
            <span className="text-[11px] font-bold text-emerald-300">Saved to Firestore</span>
          )}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id="super-admin-app-download-link"
            type="url"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder={DEFAULT_APP_DOWNLOAD_LINK}
            className="flex-1 min-h-[42px] px-3 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 font-mono text-[12.5px] focus:outline-none focus:ring-2 focus:ring-emerald-300/60"
            required
          />
          <button
            type="submit"
            disabled={savingLink}
            onClick={(e) => triggerActionFeedback(e)}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-[12.5px] inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              save
            </span>
            <span>{savingLink ? 'Saving...' : 'Save Link'}</span>
          </button>
        </div>
        <p className="text-[11px] text-slate-300 leading-snug">
          Stored in <code className="px-1 py-0.5 rounded bg-white/10 font-mono text-[10.5px]">config/admins.appDownloadLink</code> and used automatically in all Team WhatsApp Invites.
        </p>
        {linkErrorMsg && (
          <p className="text-[11.5px] font-semibold text-rose-300">{linkErrorMsg}</p>
        )}
      </form>

      <p className="text-[12px] text-slate-200 leading-relaxed">
        Add any personal or VIP Gmail address to Firestore <code className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[11px]">config/admins</code> (<code className="px-1 py-0.5 rounded bg-white/10 font-mono text-[11px]">proEmails</code>) for instant Lifetime Pro access (all 8 firms, Multi-User access, Desktop Web sync, zero ads) without rebuilding the APK.
      </p>

      <form onSubmit={handleGrantPro} className="flex flex-col sm:flex-row gap-2">
        <input
          type="email"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="Enter VIP Gmail address..."
          aria-label="VIP Gmail address for Lifetime Pro"
          className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-white/10 border border-white/25 text-white placeholder:text-slate-300 text-[13.5px] focus:outline-none focus:ring-2 focus:ring-amber-300/60"
          required
        />
        <button
          type="submit"
          disabled={submitting}
          onClick={(e) => triggerActionFeedback(e)}
          className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-[13px] inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            workspace_premium
          </span>
          <span>{submitting ? 'Saving...' : 'Grant Lifetime Pro'}</span>
        </button>
      </form>

      {errorMsg && (
        <p className="text-[12px] font-semibold text-rose-300">{errorMsg}</p>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
          Active Lifetime Pro Emails ({adminProEmails.length})
        </span>
        {adminProEmails.length === 0 ? (
          <p className="text-[12px] text-slate-300 p-2.5 rounded-xl bg-white/5 border border-white/10">
            No extra emails added in <code className="font-mono">config/admins.proEmails</code> yet. Root Master Admin always has permanent Lifetime Pro access.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {adminProEmails.map((proEmail) => (
              <div
                key={proEmail}
                className="px-3 py-2 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between gap-2"
              >
                <span className="text-[12.5px] font-mono text-white truncate">{proEmail}</span>
                {proEmail !== ROOT_MASTER_ADMIN_EMAIL ? (
                  <button
                    type="button"
                    disabled={removingEmail === proEmail}
                    onClick={() => handleRevokePro(proEmail)}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 text-[11.5px] font-bold shrink-0 disabled:opacity-50"
                  >
                    {removingEmail === proEmail ? 'Removing...' : 'Remove'}
                  </button>
                ) : (
                  <span className="text-[10.5px] font-bold text-amber-300 shrink-0">Permanent</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
