import React from 'react';
import { useApp } from '../context/AppContext';
import { ScreenId } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { Modal } from './Modal';

export const LOGO_SRC = '/pwa-192x192.png';

export const BrandLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8 rounded-sm' }) => {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <div className={`${className} bg-light-secondary text-light-on-secondary flex items-center justify-center font-headline text-label-md shrink-0`}>
        MI
      </div>
    );
  }
  return (
    <img
      src={LOGO_SRC}
      alt="My Invoice"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} object-cover shrink-0 bg-[#021A46]`}
    />
  );
};

interface LayoutShellProps {
  title: string;
  subtitle?: string;
  backTo?: ScreenId;
  headerRight?: React.ReactNode;
  showBottomNav?: boolean;
  stickyFooter?: React.ReactNode;
  isDashboardHeader?: boolean;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
  notificationCount?: number;
  children: React.ReactNode;
}

function getSidebarGroups(isPharmacy: boolean): Array<{
  heading: string;
  items: Array<{ id: ScreenId; label: string; hiLabel: string; icon: string }>;
}> {
  return [
    {
      heading: 'Overview',
      items: [
        { id: 'dashboard', label: 'Dashboard', hiLabel: 'डैशबोर्ड', icon: 'home' },
        { id: 'business-selection', label: '8-Firm Switcher', hiLabel: '8-फर्म बदलें', icon: 'storefront' },
      ],
    },
    {
      heading: 'Billing & Docs',
      items: [
        { id: 'sales-invoice', label: 'Sales Invoice', hiLabel: 'बिक्री बिल', icon: 'receipt_long' },
        { id: 'purchase-entry', label: 'Purchase Entry', hiLabel: 'खरीद एंट्री', icon: 'add_shopping_cart' },
        { id: 'ai-scanner', label: 'AI Doc Scanner', hiLabel: 'AI स्कैनर', icon: 'document_scanner' },
        { id: 'billing-docs', label: 'Billing & Dispatch Docs', hiLabel: 'बिलिंग दस्तावेज़', icon: 'assignment_return' },
        { id: 'invoice-print-preview', label: 'Print Preview & Themes', hiLabel: 'प्रिंट थीम्स', icon: 'print' },
        { id: 'column-manager', label: 'Column Manager', hiLabel: 'कॉलम मैनेजर', icon: 'view_column' },
      ],
    },
    {
      heading: 'Inventory & Masters',
      items: [
        {
          id: 'batch-stock',
          label: isPharmacy ? 'Batch-Wise Stock' : 'Product Stock',
          hiLabel: isPharmacy ? 'बैच स्टॉक' : 'प्रोडक्ट स्टॉक',
          icon: 'inventory_2',
        },
        {
          id: 'medicine-master',
          label: isPharmacy ? 'Medicine Master' : 'Product Master',
          hiLabel: isPharmacy ? 'दवा मास्टर' : 'प्रोडक्ट मास्टर',
          icon: isPharmacy ? 'medication' : 'category',
        },
        {
          id: 'add-medicine',
          label: isPharmacy ? 'Add Medicine' : 'Add Product',
          hiLabel: isPharmacy ? 'नई दवा जोड़ें' : 'नया प्रोडक्ट जोड़ें',
          icon: 'add_box',
        },
      ],
    },
    {
      heading: 'Ledgers, GST & Reports',
      items: [
        { id: 'customer-master', label: 'Customer Master', hiLabel: 'ग्राहक मास्टर', icon: 'groups' },
        { id: 'customer-ledger', label: 'Customer Ledger', hiLabel: 'ग्राहक खाता', icon: 'menu_book' },
        { id: 'supplier-master', label: 'Supplier Master', hiLabel: 'सप्लायर मास्टर', icon: 'local_shipping' },
        { id: 'supplier-ledger', label: 'Supplier Ledger', hiLabel: 'सप्लायर खाता', icon: 'account_balance_wallet' },
        ...(isPharmacy
          ? [{ id: 'drug-compliance' as ScreenId, label: 'Drug Compliance', hiLabel: 'ड्रग अनुपालन', icon: 'verified_user' }]
          : []),
        { id: 'gst-report', label: 'GST Report', hiLabel: 'जीएसटी रिपोर्ट', icon: 'account_balance' },
        { id: 'more-reports', label: 'Business Reports', hiLabel: 'व्यापार रिपोर्ट्स', icon: 'bar_chart' },
      ],
    },
  ];
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  title,
  subtitle,
  backTo,
  headerRight,
  showBottomNav = false,
  stickyFooter,
  isDashboardHeader = false,
  onOpenNotifications,
  onOpenSettings,
  notificationCount = 0,
  children,
}) => {
  const {
    screen,
    navigate,
    activeFirm,
    isPharmacy,
    activeFy,
    availableFys,
    setActiveFy,
    addCustomFy,
    darkMode,
    toggleDarkMode,
    language,
    toggleLanguage,
    t,
    toastMessage,
  } = useApp();

  const sidebarGroups = React.useMemo(() => getSidebarGroups(isPharmacy), [isPharmacy]);

  const [addingCustomFy, setAddingCustomFy] = React.useState(false);
  const [customFyModalOpen, setCustomFyModalOpen] = React.useState(false);
  const [customFyInput, setCustomFyInput] = React.useState('');

  const handleSaveCustomFy = () => {
    if (!customFyInput.trim()) return;
    addCustomFy(customFyInput.trim());
    setCustomFyInput('');
    setAddingCustomFy(false);
    setCustomFyModalOpen(false);
  };

  const bottomActiveTab = (): 'home' | 'sales' | 'purchase' | 'inventory' | 'more' => {
    if (screen === 'dashboard') return 'home';
    if (screen === 'sales-invoice' || screen === 'invoice-print-preview') return 'sales';
    if (screen === 'purchase-entry' || screen === 'ai-scanner') return 'purchase';
    if (screen === 'batch-stock' || screen === 'medicine-master' || screen === 'add-medicine') return 'inventory';
    return 'more';
  };

  const activeTab = bottomActiveTab();

  return (
    <div className="min-h-screen bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex">
      {/* Desktop Sidebar (visible on md+) */}
      <aside className="no-print hidden md:flex md:w-64 lg:w-72 shrink-0 flex-col bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-r border-light-outline-variant dark:border-dark-outline-variant sticky top-0 h-screen">
        {/* Brand & Active Firm */}
        <div className="p-4 bg-light-primary text-light-on-primary flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo className="w-9 h-9 rounded-md border border-white/20" />
              <div className="min-w-0">
                <p className="font-headline text-title-md leading-tight tracking-tight truncate">My Invoice</p>
                <p className="text-[11px] text-light-on-primary-container truncate">Smart Billing &amp; Trade ERP</p>
              </div>
            </div>
            <button
              type="button"
              onClick={toggleLanguage}
              className="px-2 py-1 rounded-md bg-light-primary-container text-light-on-primary text-label-sm whitespace-nowrap shrink-0 hover:opacity-90"
            >
              {language === 'en' ? 'EN / हिं' : 'हिं / EN'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate('business-selection')}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-light-primary-container hover:bg-white/15 transition-colors text-left"
          >
            <div className="min-w-0">
              <span className="block text-[10px] text-light-on-primary-container leading-none">
                {t('Active Firm', 'सक्रिय फर्म')} · {activeFy === 'ALL' ? 'All FYs' : activeFy}
              </span>
              <span className="block text-label-lg text-white truncate mt-0.5">{activeFirm.name}</span>
            </div>
            <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
              unfold_more
            </span>
          </button>

          {/* Financial Year Selector */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Financial Year"
                value={activeFy}
                onChange={(e) => {
                  if (e.target.value === '__CUSTOM__') {
                    setAddingCustomFy(true);
                  } else {
                    setActiveFy(e.target.value);
                    setAddingCustomFy(false);
                  }
                }}
                className="flex-1 min-w-0 h-8 px-2 rounded-md bg-white/10 border border-white/20 text-white text-label-sm font-medium focus:outline-none focus:ring-1 focus:ring-white/40"
              >
                {availableFys.map((fy) => (
                  <option key={fy} value={fy} className="text-slate-900">
                    {fy}
                  </option>
                ))}
                <option value="ALL" className="text-slate-900">
                  All Financial Years
                </option>
                <option value="__CUSTOM__" className="text-slate-900">
                  + Add Custom Financial Year...
                </option>
              </select>
              <button
                type="button"
                onClick={() => setAddingCustomFy((v) => !v)}
                title="Add / Enter Financial Year manually"
                className="h-8 px-2 rounded-md bg-white/10 hover:bg-white/20 border border-white/20 text-white text-label-sm shrink-0"
              >
                + FY
              </button>
            </div>
            {addingCustomFy && (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={customFyInput}
                  onChange={(e) => setCustomFyInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveCustomFy()}
                  placeholder="e.g. 2028-29"
                  className="flex-1 min-w-0 h-7 px-2 rounded bg-white text-slate-900 text-label-sm placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={handleSaveCustomFy}
                  className="h-7 px-2 rounded bg-light-secondary text-white text-label-sm font-medium"
                >
                  Set
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Workspace Navigation" className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-4">
          {sidebarGroups.map((group) => (
            <div key={group.heading} className="flex flex-col gap-1">
              <p className="px-2.5 text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {group.heading}
              </p>
              {group.items.map((item) => {
                const isActive = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left text-body-md transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-semibold'
                        : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-title-md shrink-0 ${
                        isActive ? 'material-symbols-filled' : ''
                      }`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{language === 'hi' ? item.hiLabel : item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Install & Theme Toggle */}
        <div className="p-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
          <PWAInstallButton className="w-full" />
          <button
            type="button"
            onClick={toggleDarkMode}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-md hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {darkMode ? 'light_mode' : 'dark_mode'}
            </span>
            <span>{darkMode ? t('Light Mode', 'लाइट मोड') : t('Dark Mode', 'डार्क मोड')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Container */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top App Bar (Mobile-exact Stitch bar, and clean desktop top bar) */}
        <header className="no-print sticky top-0 z-20 bg-light-primary text-light-on-primary px-4 md:px-6 py-3 flex items-center justify-between gap-3 shadow-sm">
          {isDashboardHeader ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="md:hidden">
                  <BrandLogo className="w-8 h-8 rounded-sm" />
                </div>
                <button
                  type="button"
                  onClick={() => navigate('business-selection')}
                  className="flex items-center gap-1.5 min-w-0 px-2.5 py-1 rounded-md bg-light-primary-container hover:opacity-90 text-left md:hidden"
                >
                  <div className="min-w-0">
                    <span className="block font-body text-label-sm text-light-on-primary-container leading-none">
                      {t('Active Firm', 'सक्रिय फर्म')} · {activeFy === 'ALL' ? 'All FYs' : activeFy}
                    </span>
                    <span className="block font-body text-title-md text-light-on-primary truncate">
                      {activeFirm.name}
                    </span>
                  </div>
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    unfold_more
                  </span>
                </button>
                <div className="hidden md:block">
                  <h1 className="font-headline text-title-lg leading-tight">{title}</h1>
                  {subtitle && (
                    <p className="font-body text-label-sm text-light-on-primary-container">{subtitle}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Select Financial Year"
                  value={activeFy}
                  onChange={(e) => {
                    if (e.target.value === '__CUSTOM__') {
                      setCustomFyModalOpen(true);
                    } else {
                      setActiveFy(e.target.value);
                    }
                  }}
                  className="md:hidden h-9 max-w-[104px] px-2 rounded-lg bg-light-primary-container text-light-on-primary text-[11px] font-medium border border-white/20"
                >
                  {availableFys.map((fy) => (
                    <option key={fy} value={fy} className="text-slate-900">
                      {fy}
                    </option>
                  ))}
                  <option value="ALL" className="text-slate-900">
                    All FYs
                  </option>
                  <option value="__CUSTOM__" className="text-slate-900">
                    + Add Custom FY...
                  </option>
                </select>
                <div className="md:hidden">
                  <PWAInstallButton compact />
                </div>
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="hidden md:inline-flex items-center px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm hover:opacity-90"
                >
                  {language === 'en' ? 'EN / हिं' : 'हिं / EN'}
                </button>
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  aria-label="Notifications"
                  className="relative inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-light-primary-container"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    notifications
                  </span>
                  {notificationCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-light-error text-[9px] text-white font-bold flex items-center justify-center">
                      {notificationCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Settings"
                  title="Settings & App Appearance"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-full hover:bg-light-primary-container"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    settings
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                {backTo && (
                  <button
                    type="button"
                    onClick={() => navigate(backTo)}
                    aria-label="Back"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-light-primary-container shrink-0"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      arrow_back
                    </span>
                  </button>
                )}
                <div className="min-w-0">
                  <h1 className="font-headline text-title-lg leading-tight truncate">{title}</h1>
                  {subtitle && (
                    <p className="font-body text-label-sm text-light-on-primary-container truncate">{subtitle}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">{headerRight}</div>
            </>
          )}
        </header>

        {/* Scrollable Content */}
        <main
          className={`flex-1 w-full max-w-[440px] md:max-w-[1160px] mx-auto px-4 md:px-6 py-4 md:py-6 flex flex-col gap-4 md:gap-6 ${
            stickyFooter || showBottomNav ? 'pb-24 md:pb-10' : 'pb-8'
          }`}
        >
          {children}
        </main>

        {/* Sticky Footer (for forms/previews/ledgers) */}
        {stickyFooter && (
          <footer className="no-print fixed md:sticky bottom-0 left-0 right-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant px-4 md:px-6 py-3">
            <div className="max-w-[440px] md:max-w-[1160px] mx-auto">{stickyFooter}</div>
          </footer>
        )}

        {/* Mobile Bottom Navigation */}
        {showBottomNav && (
          <nav
            aria-label="Primary Navigation"
            className="no-print md:hidden fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant px-2 py-1 grid grid-cols-5"
          >
            {[
              { id: 'home', target: 'dashboard' as ScreenId, icon: 'home', label: t('Home', 'होम') },
              { id: 'sales', target: 'sales-invoice' as ScreenId, icon: 'receipt_long', label: t('Sales', 'बिक्री') },
              { id: 'purchase', target: 'purchase-entry' as ScreenId, icon: 'shopping_bag', label: t('Purchase', 'खरीद') },
              { id: 'inventory', target: 'batch-stock' as ScreenId, icon: 'inventory_2', label: t('Inventory', 'स्टॉक') },
              { id: 'more', target: 'more-reports' as ScreenId, icon: 'grid_view', label: t('More', 'अधिक') },
            ].map((tab) => {
              const isCurrent = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigate(tab.target)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`flex flex-col items-center gap-0.5 py-1 ${
                    isCurrent
                      ? 'text-light-primary dark:text-dark-primary font-semibold'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-title-lg ${
                      isCurrent ? 'material-symbols-filled' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {tab.icon}
                  </span>
                  <span className="font-body text-label-sm">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Global Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          className="no-print fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 px-4 py-2.5 rounded-lg bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface shadow-lg text-body-md font-medium flex items-center gap-2 max-w-sm"
        >
          <span className="material-symbols-outlined text-title-md text-dark-secondary" aria-hidden="true">
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}
      {/* Add Custom Financial Year Modal (Mobile & Desktop) */}
      <Modal
        open={customFyModalOpen}
        title="Add Custom Financial Year"
        subtitle="Create a future or past financial year with isolated ledgers & reports"
        onClose={() => setCustomFyModalOpen(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSaveCustomFy();
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Financial Year Label *
            </span>
            <input
              type="text"
              required
              value={customFyInput}
              onChange={(e) => setCustomFyInput(e.target.value)}
              placeholder="e.g. 2028-29 or FY 2029-30"
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] font-mono"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {['FY 2027-28', 'FY 2028-29', 'FY 2029-30', 'FY 2030-31'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCustomFyInput(preset)}
                className="px-3 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container text-[13px] font-mono font-medium border border-light-outline-variant dark:border-dark-outline-variant"
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setCustomFyModalOpen(false)}
              className="flex-1 min-h-[48px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[48px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold"
            >
              Add &amp; Switch FY
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
