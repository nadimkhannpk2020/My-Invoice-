import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { triggerHaptic } from '../utils/haptics';

type AuthTab = 'login' | 'signup' | 'reset';

interface AuthViewProps {
  /** True when opened from inside Local Mode so user can dismiss back to app */
  canDismissToLocal?: boolean;
}

export const AuthView: React.FC<AuthViewProps> = ({ canDismissToLocal = false }) => {
  const { signIn, signUp, resetPassword, continueOffline, closeAuthPrompt } = useAuth();

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const switchTab = (next: AuthTab) => {
    triggerHaptic('tap');
    setTab(next);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (tab === 'reset') {
      setSubmitting(true);
      try {
        await resetPassword(trimmedEmail);
        triggerHaptic('success');
        setSuccessMsg(
          `Password reset link sent to ${trimmedEmail}. Check your inbox (or spam folder) to reset your password.`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to send password reset email.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    if (tab === 'signup') {
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        await signIn(trimmedEmail, password);
      } else {
        await signUp(trimmedEmail, password);
      }
      triggerHaptic('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOfflineContinue = () => {
    triggerHaptic('tap');
    if (canDismissToLocal) {
      closeAuthPrompt();
    } else {
      continueOffline();
    }
  };

  return (
    <div className="min-h-screen w-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-[440px] flex flex-col gap-5">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#0F2C59] to-[#0B6E4F] text-white shadow-lg flex items-center justify-center">
            <span className="material-symbols-outlined text-[34px]" aria-hidden="true">
              receipt_long
            </span>
          </div>
          <div>
            <h1 className="font-headline text-[24px] font-bold tracking-tight text-light-primary dark:text-dark-primary">
              MY INVOICE
            </h1>
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Cloud-Synced GST Billing, Batch Stock &amp; Multi-Firm ERP
            </p>
          </div>
        </div>

        {/* Auth Card */}
        <div className="rounded-3xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-5 sm:p-6 flex flex-col gap-4">
          {/* Mode Tabs */}
          {tab !== 'reset' ? (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-light-surface-container dark:bg-dark-surface-container">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`min-h-[42px] rounded-lg text-[13.5px] font-bold transition-all ${
                  tab === 'login'
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchTab('signup')}
                className={`min-h-[42px] rounded-lg text-[13.5px] font-bold transition-all ${
                  tab === 'signup'
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                Create Account
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-light-outline-variant/60">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-light-primary dark:text-dark-primary">
                  lock_reset
                </span>
                <h2 className="font-headline text-[16px] font-bold">Reset Password</h2>
              </div>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="text-[12.5px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
              >
                Back to Sign In
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-light-error-container/70 dark:bg-dark-error-container/40 border border-light-error/30 text-light-on-error-container dark:text-dark-on-error-container text-[12.5px] font-medium flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 text-[12.5px] font-medium flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5 text-emerald-600" aria-hidden="true">
                check_circle
              </span>
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-bold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Email Address
              </span>
              <div className="relative w-full">
                <span
                  className="material-symbols-outlined text-[19px] text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  mail
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@business.com"
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14.5px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  required
                />
              </div>
            </label>

            {tab !== 'reset' && (
              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Password
                  </span>
                  {tab === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchTab('reset')}
                      className="text-[12px] font-semibold text-light-primary dark:text-dark-primary hover:underline"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative w-full">
                  <span
                    className="material-symbols-outlined text-[19px] text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  >
                    lock
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
                    className="w-full min-h-[48px] pl-10 pr-11 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14.5px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
                  >
                    <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>
            )}

            {tab === 'signup' && (
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-bold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Confirm Password
                </span>
                <div className="relative w-full">
                  <span
                    className="material-symbols-outlined text-[19px] text-light-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  >
                    verified_user
                  </span>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full min-h-[48px] pl-10 pr-11 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14.5px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
                  >
                    <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                      {showConfirmPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 min-h-[50px] w-full rounded-xl bg-light-primary hover:opacity-95 disabled:opacity-60 text-light-on-primary font-bold text-[14.5px] shadow-md inline-flex items-center justify-center gap-2 transition-all"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {submitting
                  ? 'sync'
                  : tab === 'login'
                    ? 'cloud_done'
                    : tab === 'signup'
                      ? 'person_add'
                      : 'mark_email_read'}
              </span>
              <span>
                {submitting
                  ? 'Please wait...'
                  : tab === 'login'
                    ? 'Sign In & Sync Cloud Data'
                    : tab === 'signup'
                      ? 'Create Cloud Account'
                      : 'Send Password Reset Link'}
              </span>
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 my-0.5">
            <div className="h-px flex-1 bg-light-outline-variant/70 dark:bg-dark-outline-variant/70" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-light-on-surface-variant">
              or
            </span>
            <div className="h-px flex-1 bg-light-outline-variant/70 dark:bg-dark-outline-variant/70" />
          </div>

          {/* Continue Offline / Local Mode */}
          <button
            type="button"
            onClick={handleOfflineContinue}
            className="min-h-[46px] w-full rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container text-[13.5px] font-bold text-light-on-surface dark:text-dark-on-surface inline-flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              {canDismissToLocal ? 'arrow_back' : 'cloud_off'}
            </span>
            <span>
              {canDismissToLocal ? 'Back to App (Local Mode)' : 'Continue Offline / Local Mode'}
            </span>
          </button>
        </div>

        {/* Cloud Sync Trust Note */}
        <div className="px-2 text-center flex flex-col gap-1">
          <p className="text-[11.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
            Syncs all 8 isolated firms, GST invoices, purchase bills, batch stock, and ledgers across Android &amp; Desktop — and keeps working offline automatically.
          </p>
        </div>
      </div>
    </div>
  );
};
