/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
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
import { MoreReportsView } from './views/MoreReportsView';

const ActiveScreenRouter: React.FC = () => {
  const { screen } = useApp();

  switch (screen) {
    case 'business-selection':
      return <BusinessSelectionView />;
    case 'dashboard':
      return <DashboardView />;
    case 'sales-invoice':
      return <SalesInvoiceView />;
    case 'purchase-entry':
      return <PurchaseEntryView />;
    case 'ai-scanner':
      return <AIScannerView />;
    case 'batch-stock':
      return <BatchStockView />;
    case 'medicine-master':
      return <MedicineMasterView />;
    case 'add-medicine':
      return <AddMedicineView />;
    case 'column-manager':
      return <ColumnManagerView />;
    case 'billing-docs':
      return <BillingDocsView />;
    case 'invoice-print-preview':
      return <InvoicePrintPreviewView />;
    case 'customer-master':
      return <CustomerMasterView />;
    case 'customer-ledger':
      return <CustomerLedgerView />;
    case 'supplier-master':
      return <SupplierMasterView />;
    case 'supplier-ledger':
      return <SupplierLedgerView />;
    case 'drug-compliance':
      return <DrugComplianceView />;
    case 'more-reports':
      return <MoreReportsView />;
    default:
      return <DashboardView />;
  }
};

export default function App() {
  return (
    <AppProvider>
      <ActiveScreenRouter />
    </AppProvider>
  );
}
