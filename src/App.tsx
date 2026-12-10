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
  const { user, authLoading, localMode, authPromptOpen } = useAuth();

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

  return (
    <>
      <SplashScreen />
      <SaveSuccessOverlay />
      <ActiveScreenRouter />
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
