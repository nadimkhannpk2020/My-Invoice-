/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider, useApp } from './context/AppContext';
import { AuthView } from './views/AuthView';
import { BusinessSelectionView } from './views/BusinessSelectionView';
import { DashboardView } from './views/DashboardView';
import { SalesInvoiceView } from './views/SalesInvoiceView';
import { PurchaseEntryView } from './views/PurchaseEntryView';
import { AIScannerView } from './views/AIScannerView';
import { BatchStockView } from './views/BatchStockView';
import { MedicineMasterView } from './views/MedicineMasterView';
import { AddMedicineView } from './views/AddMedicineView';
import { ColumnManagerView } from './views/ColumnManagerView';
import { BillingDocsView } from './views/BillingDocsView';
import { InvoicePrintPreviewView } from './views/InvoicePrintPreviewView';
import { CustomerMasterView } from './views/CustomerMasterView';
import { CustomerLedgerView } from './views/CustomerLedgerView';
import { SupplierMasterView } from './views/SupplierMasterView';
import { SupplierLedgerView } from './views/SupplierLedgerView';
import { DrugComplianceView } from './views/DrugComplianceView';
import { GSTReportView } from './views/GSTReportView';
import { MoreReportsView } from './views/MoreReportsView';
import { SplashScreen } from './components/SplashScreen';
import { SaveSuccessOverlay } from './components/SaveSuccessOverlay';
import { DigitalInvoicePublicView } from './components/DigitalInvoicePublicView';
import { decodeDigitalInvoiceFromUrl } from './utils/qrCodeUtils';
import { APP_CURRENT_VERSION, isVersionOlderThan } from './services/remoteConfigService';
import { adMobController } from './services/adMobService';

const ActiveScreenRouter: React.FC = () => {
  const { screen, activeFirmId } = useApp();

  if (screen === 'business-selection') {
    return <BusinessSelectionView />;
  }

  // Key every firm-scoped screen by activeFirmId so switching between the 8 firms
  // always resets local form/draft state with zero cross-firm data leakage.
  switch (screen) {
    case 'dashboard':
      return <DashboardView key={activeFirmId} />;
    case 'sales-invoice':
      return <SalesInvoiceView key={activeFirmId} />;
    case 'purchase-entry':
      return <PurchaseEntryView key={activeFirmId} />;
    case 'ai-scanner':
      return <AIScannerView key={activeFirmId} />;
    case 'batch-stock':
      return <BatchStockView key={activeFirmId} />;
    case 'medicine-master':
      return <MedicineMasterView key={activeFirmId} />;
    case 'add-medicine':
      return <AddMedicineView key={activeFirmId} />;
    case 'column-manager':
      return <ColumnManagerView key={activeFirmId} />;
    case 'billing-docs':
      return <BillingDocsView key={activeFirmId} />;
    case 'invoice-print-preview':
      return <InvoicePrintPreviewView key={activeFirmId} />;
    case 'customer-master':
      return <CustomerMasterView key={activeFirmId} />;
    case 'customer-ledger':
      return <CustomerLedgerView key={activeFirmId} />;
    case 'supplier-master':
      return <SupplierMasterView key={activeFirmId} />;
    case 'supplier-ledger':
      return <SupplierLedgerView key={activeFirmId} />;
    case 'drug-compliance':
      return <DrugComplianceView key={activeFirmId} />;
    case 'gst-report':
      return <GSTReportView key={activeFirmId} />;
    case 'more-reports':
      return <MoreReportsView key={activeFirmId} />;
    default:
      return <DashboardView key={activeFirmId} />;
  }
};

const AuthGate: React.FC = () => {
  const { user, authLoading, localMode, authPromptOpen, logout } = useAuth();
  const {
    isAccountSuspended,
    isDesktopWebBlocked,
    remoteSettings,
    appDownloadLink,
    hasVipAccess,
  } = useApp();
  const [dismissedSoftUpdateVersion, setDismissedSoftUpdateVersion] = React.useState<string | null>(
    null
  );

  const needsAppUpdate = isVersionOlderThan(APP_CURRENT_VERSION, remoteSettings.minAppVersion);
  const isForceUpdateBlocked = Boolean(
    user && needsAppUpdate && remoteSettings.forceUpdate && !hasVipAccess
  );
  const showSoftUpdateDialog = Boolean(
    user &&
      needsAppUpdate &&
      !isForceUpdateBlocked &&
      dismissedSoftUpdateVersion !== remoteSettings.minAppVersion
  );

  React.useEffect(() => {
    if (isAccountSuspended || isDesktopWebBlocked || isForceUpdateBlocked || !user) {
      void adMobController.hideAndRemoveBanner();
    }
  }, [isAccountSuspended, isDesktopWebBlocked, isForceUpdateBlocked, user]);

  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface flex flex-col items-center justify-center gap-3 px-4">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0F2C59] to-[#0B6E4F] text-white shadow-lg flex items-center justify-center">
          <span className="material-symbols-outlined text-[30px]" aria-hidden="true">
            receipt_long
          </span>
        </div>
        <p className="font-headline text-[17px] font-bold text-light-primary dark:text-dark-primary">
          MY INVOICE
        </p>
        <p className="text-[12.5px] text-light-on-surface-variant">
          Checking cloud session...
        </p>
      </div>
    );
  }

  if ((!user && !localMode) || authPromptOpen) {
    return <AuthView canDismissToLocal={localMode && authPromptOpen} />;
  }

  // Priority 1: Account Suspension Gate
  if (user && isAccountSuspended) {
    return (
      <div className="min-h-screen w-full bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-rose-300 dark:border-rose-800/70 shadow-xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center">
            <span className="material-symbols-outlined text-[30px]" aria-hidden="true">
              block
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-headline text-[19px] font-bold text-light-on-surface dark:text-dark-on-surface">
              Account Suspended
            </h1>
            <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              Your account has been suspended. Contact support.
            </p>
          </div>
          {user.email && (
            <p className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container font-mono text-[12px] text-light-on-surface-variant break-all">
              {user.email}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="w-full min-h-[46px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-bold text-[14px] inline-flex items-center justify-center gap-2 hover:opacity-95"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  // Priority 2: Desktop Web Access Restriction (Regular Free Users)
  if (user && isDesktopWebBlocked) {
    return (
      <div className="min-h-screen w-full bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#0F2C59] to-[#0B6E4F] text-white shadow-md flex items-center justify-center">
            <span className="material-symbols-outlined text-[32px]" aria-hidden="true">
              devices
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <span className="mx-auto px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-[11px] font-bold uppercase tracking-wide">
              MY INVOICE · Web Portal
            </span>
            <h1 className="font-headline text-[19px] font-bold text-light-on-surface dark:text-dark-on-surface leading-snug">
              Desktop Web Access — Pro Feature (Coming Soon)
            </h1>
            <p className="text-[13.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              Free accounts are supported on our official Android Mobile App. Please sign in on the Android app to continue billing.
            </p>
          </div>
          {user.email && (
            <div className="w-full px-3.5 py-2.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/60 text-[12px] text-light-on-surface-variant">
              Signed in as{' '}
              <strong className="font-mono text-light-on-surface dark:text-dark-on-surface break-all">
                {user.email}
              </strong>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              void logout();
            }}
            className="w-full min-h-[48px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-bold text-[14.5px] inline-flex items-center justify-center gap-2 hover:opacity-95 shadow-sm"
          >
            <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
              logout
            </span>
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  // Priority 3: Force App Update Gate
  if (isForceUpdateBlocked) {
    return (
      <div className="min-h-screen w-full bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-xl p-6 flex flex-col items-center text-center gap-4">
          <div className="w-15 h-15 rounded-2xl bg-light-primary/12 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[32px]" aria-hidden="true">
              system_update
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="mx-auto px-2.5 py-0.5 rounded-full bg-light-primary/10 text-light-primary dark:text-dark-primary text-[11px] font-bold font-mono">
              v{APP_CURRENT_VERSION} → v{remoteSettings.minAppVersion}
            </span>
            <h1 className="font-headline text-[19px] font-bold text-light-on-surface dark:text-dark-on-surface">
              Update Required
            </h1>
            <p className="text-[13.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              {remoteSettings.updateMessage}
            </p>
          </div>
          <div className="w-full flex flex-col gap-2">
            <a
              href={appDownloadLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[48px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-bold text-[14.5px] inline-flex items-center justify-center gap-2 hover:opacity-95 shadow-sm"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                download
              </span>
              <span>Update App Now</span>
            </a>
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="w-full min-h-[42px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant font-semibold text-[13px]"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <SplashScreen />
      <SaveSuccessOverlay />
      <ActiveScreenRouter />
      {showSoftUpdateDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="soft-update-dialog-title"
          className="no-print fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-sm rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-5 flex flex-col gap-3.5">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl bg-light-primary/12 text-light-primary dark:bg-dark-primary/20 dark:text-dark-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  system_update
                </span>
              </div>
              <div className="min-w-0">
                <h2
                  id="soft-update-dialog-title"
                  className="font-headline text-[16px] font-bold text-light-on-surface dark:text-dark-on-surface"
                >
                  New Update Available
                </h2>
                <p className="text-[11.5px] font-mono text-light-secondary dark:text-dark-secondary">
                  Installed v{APP_CURRENT_VERSION} · Latest v{remoteSettings.minAppVersion}
                </p>
              </div>
            </div>
            <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              {remoteSettings.updateMessage}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDismissedSoftUpdateVersion(remoteSettings.minAppVersion)}
                className="flex-1 min-h-[44px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Later
              </button>
              <a
                href={appDownloadLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-h-[44px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  download
                </span>
                <span>Update Now</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default function App() {
  const [sharedInvoice, setSharedInvoice] = React.useState(() => decodeDigitalInvoiceFromUrl());

  if (sharedInvoice) {
    return (
      <DigitalInvoicePublicView
        payload={sharedInvoice}
        onOpenApp={() => {
          try {
            const cleanUrl = `${window.location.origin}${window.location.pathname}`;
            window.history.replaceState({}, '', cleanUrl);
          } catch {
            // ignore history restriction
          }
          setSharedInvoice(null);
        }}
      />
    );
  }

  return (
    <AuthProvider>
      <AppProvider>
        <AuthGate />
      </AppProvider>
    </AuthProvider>
  );
}
