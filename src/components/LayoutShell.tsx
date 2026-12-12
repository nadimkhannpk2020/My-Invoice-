import React from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { FirmProfile, ScreenId } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { Modal } from './Modal';
import { LockedFormModal } from './LockedFormModal';
import { triggerHaptic } from '../utils/haptics';
import { adMobController } from '../services/adMobService';
import { formatRemainingUnlockTime } from '../services/remoteConfigService';

export const LOGO_SRC = '/pwa-192x192.png';

const PRIMARY_SWIPE_TABS: ScreenId[] = [
  'dashboard',
  'sales-invoice',
  'purchase-entry',
  'batch-stock',
  'more-reports',
];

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
  prominentBack?: boolean;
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

function hasHorizontallyScrollableAncestor(
  target: HTMLElement | null,
  boundary: HTMLElement | null
): boolean {
  let el: HTMLElement | null = target;
  while (el && el !== boundary) {
    if (el.scrollWidth > el.clientWidth + 6) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  title,
  subtitle,
  backTo,
  prominentBack = false,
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
    firms,
    sharedFirms,
    activeFirmId,
    setActiveFirm,
    activeFirm,
    activeFirmRole,
    isActiveFirmShared,
    activeFirmAccess,
    canManageFirmSettings,
    cloudSyncError,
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
    saveSuccessBanner,
    errorAlert,
    clearErrorAlert,
    shouldShowAds,
    getFormUnlockStatus,
  } = useApp();

  const roleLabel =
    activeFirmRole === 'owner' ? 'OWNER' : activeFirmRole === 'editor' ? 'EDITOR' : 'VIEWER';

  const sidebarGroups = React.useMemo(() => getSidebarGroups(isPharmacy), [isPharmacy]);

  const [addingCustomFy, setAddingCustomFy] = React.useState(false);
  const [customFyModalOpen, setCustomFyModalOpen] = React.useState(false);
  const [customFyInput, setCustomFyInput] = React.useState('');
  const [firmSwitcherOpen, setFirmSwitcherOpen] = React.useState(false);
  const [lockedFirmPrompt, setLockedFirmPrompt] = React.useState<FirmProfile | null>(null);

  // Rule A: Policy-Safe Adaptive Bottom Banner Ad for regular Android users only.
  // Positioned cleanly above Bottom Navigation Bar (margin 66dp) or at screen bottom (margin 0dp)
  // while stickyFooter lifts above the banner with >= 16px buffer.
  React.useEffect(() => {
    void adMobController.syncBottomBanner({
      shouldDisplay: shouldShowAds,
      bottomMarginDp: showBottomNav ? 66 : 0,
    });
  }, [shouldShowAds, showBottomNav]);

  // Firm Switcher Slide & Glow Transition
  const prevFirmIdRef = React.useRef<string>(activeFirm.id);
  const [firmGlowActive, setFirmGlowActive] = React.useState(false);

  React.useEffect(() => {
    if (prevFirmIdRef.current !== activeFirm.id) {
      prevFirmIdRef.current = activeFirm.id;
      setFirmGlowActive(true);
      const timer = window.setTimeout(() => setFirmGlowActive(false), 820);
      return () => window.clearTimeout(timer);
    }
  }, [activeFirm.id]);

  // Horizontal Swipe Navigation between 5 Primary Tabs (with strict safeguards)
  const swipeStartRef = React.useRef<{ x: number; y: number; time: number } | null>(null);
  const mainContainerRef = React.useRef<HTMLElement | null>(null);

  const handleMainTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    if (!PRIMARY_SWIPE_TABS.includes(screen)) return;
    const touch = e.touches[0];
    // Safeguard: Avoid interfering with Android system edge-back gesture
    if (touch.clientX < 24 || (typeof window !== 'undefined' && touch.clientX > window.innerWidth - 16)) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'input, textarea, select, [contenteditable="true"], [role="dialog"], [data-swipe-ignore="true"]'
      )
    ) {
      return;
    }
    if (hasHorizontallyScrollableAncestor(target, mainContainerRef.current)) {
      return;
    }
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleMainTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const start = swipeStartRef.current;
    swipeStartRef.current = null;

    const endTouch = e.changedTouches[0];
    const dx = endTouch.clientX - start.x;
    const dy = endTouch.clientY - start.y;
    const elapsed = Date.now() - start.time;

    if (elapsed > 650) return;
    if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.65) return;

    const currentIdx = PRIMARY_SWIPE_TABS.indexOf(screen);
    if (currentIdx === -1) return;

    // Swipe Left -> Next Tab, Swipe Right -> Previous Tab
    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    if (nextIdx >= 0 && nextIdx < PRIMARY_SWIPE_TABS.length) {
      triggerHaptic('tap');
      navigate(PRIMARY_SWIPE_TABS[nextIdx]);
    }
  };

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
  const useLargeHighContrastBack = prominentBack || screen === 'sales-invoice';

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
            key={`sidebar-firm-${activeFirm.id}`}
            type="button"
            onClick={() => setFirmSwitcherOpen(true)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md bg-light-primary-container hover:bg-white/15 transition-colors text-left ${
              firmGlowActive ? 'animate-firm-glow' : ''
            }`}
          >
            <div className="min-w-0">
              <span className="block text-[10px] text-light-on-primary-container leading-none">
                {isActiveFirmShared ? `Shared · ${roleLabel}` : t('Active Firm', 'सक्रिय फर्म')} ·{' '}
                {activeFy === 'ALL' ? 'All FYs' : activeFy}
              </span>
              <span className="block text-[15px] font-bold text-white leading-snug break-words mt-1">
                {activeFirm.name}
              </span>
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
        {/* Slim Compact Top App Bar (~50px–54px normal height) */}
        <header className="no-print sticky top-0 z-20 min-h-[50px] md:min-h-[54px] bg-light-primary text-light-on-primary px-3 md:px-5 py-1.5 flex items-center justify-between gap-2 shadow-sm">
          {isDashboardHeader ? (
            <>
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <div className="md:hidden shrink-0">
                  <BrandLogo className="w-7 h-7 rounded-md border border-white/20" />
                </div>
                <button
                  key={`mobile-firm-${activeFirm.id}`}
                  type="button"
                  onClick={() => setFirmSwitcherOpen(true)}
                  className={`flex items-center justify-between gap-1.5 flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-light-primary-container/90 hover:opacity-95 text-left md:hidden border border-white/15 ${
                    firmGlowActive ? 'animate-firm-glow' : ''
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="font-headline text-[14.5px] font-bold text-light-on-primary leading-tight truncate">
                      {activeFirm.name}
                    </span>
                    {isActiveFirmShared && (
                      <span className="px-1.5 py-0.5 rounded bg-white/20 text-[9.5px] font-bold uppercase tracking-wide text-white shrink-0">
                        {roleLabel}
                      </span>
                    )}
                  </div>
                  <span className="material-symbols-outlined text-[18px] shrink-0 opacity-90" aria-hidden="true">
                    unfold_more
                  </span>
                </button>
                <button
                  key={`desktop-firm-${activeFirm.id}`}
                  type="button"
                  onClick={() => setFirmSwitcherOpen(true)}
                  className={`hidden md:flex items-center gap-2.5 min-w-0 rounded-lg px-2 py-0.5 -ml-2 hover:bg-white/10 transition-colors text-left ${
                    firmGlowActive ? 'animate-firm-glow' : ''
                  }`}
                >
                  <h1 className="font-headline text-[17px] font-bold leading-tight truncate text-white">
                    {activeFirm.name}
                  </h1>
                  {isActiveFirmShared && (
                    <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10.5px] font-bold text-white shrink-0">
                      Shared · {roleLabel}
                    </span>
                  )}
                  <span className="material-symbols-outlined text-[18px] shrink-0 opacity-85" aria-hidden="true">
                    unfold_more
                  </span>
                  {subtitle && (
                    <span className="font-body text-[11.5px] text-light-on-primary-container truncate hidden lg:inline">
                      · {subtitle}
                    </span>
                  )}
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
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
                  className="md:hidden h-8 max-w-[82px] px-1.5 rounded-lg bg-light-primary-container text-light-on-primary text-[10.5px] font-semibold border border-white/20"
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
                <div className="hidden sm:block md:hidden">
                  <PWAInstallButton compact />
                </div>
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="hidden md:inline-flex items-center h-8 px-2.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm hover:opacity-90"
                >
                  {language === 'en' ? 'EN / हिं' : 'हिं / EN'}
                </button>
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  aria-label="Notifications"
                  className="relative inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-light-primary-container"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    notifications
                  </span>
                  {notificationCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-light-error text-[9px] text-white font-bold flex items-center justify-center">
                      {notificationCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  aria-label="Settings"
                  title="Settings & App Appearance"
                  className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-light-primary-container"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    settings
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {backTo && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      navigate(backTo);
                    }}
                    aria-label="Back to Dashboard"
                    className={
                      useLargeHighContrastBack
                        ? 'inline-flex items-center justify-center gap-1 h-9 px-3 rounded-lg bg-white text-light-primary font-bold text-[13px] shadow-sm hover:bg-white/95 shrink-0'
                        : 'inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-[12.5px] shrink-0 border border-white/20'
                    }
                  >
                    <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                      arrow_back
                    </span>
                    <span className={useLargeHighContrastBack ? 'inline' : 'hidden sm:inline'}>Back</span>
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="font-headline text-[15.5px] md:text-[17px] font-bold leading-tight truncate">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="font-body text-[11px] text-light-on-primary-container leading-tight truncate">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">{headerRight}</div>
            </>
          )}
        </header>

        {/* Scrollable Content with Horizontal Tab Swipe & Smooth Page Enter Animation */}
        <main
          ref={mainContainerRef}
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className={`flex-1 w-full max-w-[440px] md:max-w-[1160px] mx-auto px-4 md:px-6 py-4 md:py-6 flex flex-col gap-4 md:gap-6 ${
            shouldShowAds
              ? stickyFooter
                ? 'pb-52 md:pb-12'
                : 'pb-48 md:pb-12'
              : stickyFooter || showBottomNav
                ? 'pb-28 md:pb-12'
                : 'pb-28 md:pb-10'
          }`}
        >
          <div key={screen} className="animate-page-enter flex flex-col gap-4 md:gap-6">
            {activeFirmRole === 'viewer' && (
              <div
                role="status"
                className="no-print px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-700/60 flex items-center justify-between gap-2 text-amber-950 dark:text-amber-200"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">
                    visibility
                  </span>
                  <span className="text-[12.5px] font-bold shrink-0">
                    View-Only Mode (Viewer Access)
                  </span>
                  <span className="text-[11.5px] opacity-85 truncate hidden sm:inline">
                    {activeFirmAccess.ownerEmail
                      ? `· Shared by ${activeFirmAccess.ownerEmail} · View, search & export PDF/Print only`
                      : '· View, search & export PDF/Print only'}
                  </span>
                </div>
              </div>
            )}
            {isActiveFirmShared && cloudSyncError && (
              <div
                role="alert"
                className="no-print px-3.5 py-2 rounded-xl bg-light-error-container text-light-on-error-container border border-light-error/40 text-[12px] font-semibold flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                  cloud_off
                </span>
                <span className="truncate">{cloudSyncError}</span>
              </div>
            )}
            {children}
          </div>
        </main>

        {/* Sticky Footer (for forms/previews/ledgers) — lifts cleanly >=16px above AdMob banner on Android */}
        {stickyFooter && (
          <footer
            className={`no-print fixed md:sticky ${
              shouldShowAds ? 'bottom-[76px] md:bottom-0' : 'bottom-0'
            } left-0 right-0 z-30 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-t border-light-outline-variant dark:border-dark-outline-variant px-4 md:px-6 py-3`}
          >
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
                  onClick={() => {
                    triggerHaptic('tap');
                    navigate(tab.target);
                  }}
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

      {/* Global Center-Screen Floating Confirmation Toast (shown when SaveSuccessOverlay & ErrorAlert are not active) */}
      {toastMessage && !saveSuccessBanner && !errorAlert && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9998] pointer-events-none px-5 py-3.5 rounded-2xl bg-light-inverse-surface/95 dark:bg-dark-inverse-surface/95 text-light-inverse-on-surface dark:text-dark-inverse-on-surface shadow-2xl border border-white/15 backdrop-blur-md text-[14px] font-semibold flex items-center gap-2.5 max-w-[90vw] sm:max-w-sm"
        >
          <span className="material-symbols-outlined text-[22px] text-emerald-400 shrink-0" aria-hidden="true">
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Global Center-Screen Red Error Alert (Duplicate Invoice / Purchase Bill Blocking) */}
      {errorAlert &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="global-error-alert-title"
            className="no-print fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
            onClick={clearErrorAlert}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1C1416] border-2 border-red-600 shadow-2xl overflow-hidden animate-page-enter"
            >
              <div className="bg-red-600 text-white px-5 py-3.5 flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[24px] shrink-0" aria-hidden="true">
                  error
                </span>
                <h2 id="global-error-alert-title" className="font-headline text-[16px] font-bold leading-snug">
                  {errorAlert.title}
                </h2>
              </div>
              <div className="p-5 flex flex-col gap-4">
                <p className="text-[14.5px] font-semibold text-red-700 dark:text-red-300 leading-relaxed">
                  {errorAlert.message}
                </p>
                <button
                  type="button"
                  onClick={clearErrorAlert}
                  className="w-full min-h-[46px] rounded-xl bg-red-600 hover:bg-red-700 text-white font-body text-[14.5px] font-bold shadow-sm transition-colors"
                >
                  OK, Got It
                </button>
              </div>
            </div>
          </div>,
          document.body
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

      {/* Instant Top Firm Switcher (Shared With Me + My Firms) */}
      <Modal
        open={firmSwitcherOpen}
        title="Switch Business Firm"
        subtitle={
          sharedFirms.length > 0
            ? `${sharedFirms.length} Shared With Me · ${firms.length} My Firms`
            : `${firms.length} Configured Firms`
        }
        onClose={() => setFirmSwitcherOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <div className="flex flex-col gap-4 pb-6">
          {sharedFirms.length > 0 && (
            <div className="p-3 rounded-2xl bg-emerald-50/85 dark:bg-emerald-950/30 border-2 border-emerald-400/75 dark:border-emerald-600/60 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    group
                  </span>
                  <span>Shared With Me</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wide">
                  Assigned · Live Sync
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {sharedFirms.map(({ firm, access }) => {
                  const isCurrent = access.workspaceKey === activeFirmId;
                  const badgeText = access.role.toUpperCase();
                  const badgeCls =
                    access.role === 'owner'
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                      : access.role === 'editor'
                        ? 'bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-200'
                        : 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200';
                  return (
                    <button
                      key={access.workspaceKey}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        setActiveFirm(access.workspaceKey);
                        setFirmSwitcherOpen(false);
                      }}
                      className={`w-full p-3 rounded-xl text-left flex items-center justify-between gap-2.5 border transition-colors ${
                        isCurrent
                          ? 'bg-white dark:bg-dark-surface-container-low border-2 border-emerald-600 dark:border-emerald-400 shadow-xs'
                          : 'bg-white/90 dark:bg-dark-surface-container border-emerald-300/80 dark:border-emerald-700/60 hover:border-emerald-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-headline text-[14.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                          {firm.name}
                        </p>
                        <p className="text-[11.5px] text-light-on-surface-variant truncate">
                          {access.ownerEmail ? `Owner: ${access.ownerEmail}` : 'Shared Business'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}>
                          {badgeText}
                        </span>
                        {isCurrent && (
                          <span className="material-symbols-outlined text-[18px] text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                            check_circle
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <span className="text-[11.5px] font-bold uppercase tracking-wider text-light-on-surface-variant">
              My Firms ({firms.length})
            </span>
            <div className="flex flex-col gap-1.5 max-h-[260px] overflow-y-auto pr-0.5">
              {firms.map((firm) => {
                const isCurrent = firm.id === activeFirmId;
                const unlockStatus = getFormUnlockStatus(firm, false);
                const isLocked = !unlockStatus.unlocked;
                const rewardedCountdown =
                  unlockStatus.reason === 'rewarded' && unlockStatus.expiresAtMs
                    ? formatRemainingUnlockTime(unlockStatus.expiresAtMs)
                    : null;
                return (
                  <button
                    key={firm.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      if (isLocked) {
                        setFirmSwitcherOpen(false);
                        setLockedFirmPrompt(firm);
                        return;
                      }
                      setActiveFirm(firm.id);
                      setFirmSwitcherOpen(false);
                    }}
                    className={`w-full p-2.5 rounded-xl text-left flex items-center justify-between gap-2.5 border transition-colors ${
                      isLocked
                        ? 'bg-amber-50/40 dark:bg-amber-950/15 border-amber-300/70 dark:border-amber-700/60 hover:border-amber-500'
                        : isCurrent
                          ? 'bg-light-primary/10 border-light-primary dark:border-dark-primary'
                          : 'bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant/80 hover:border-light-primary/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                        {isLocked ? `🔒 ${firm.name}` : firm.name}
                      </p>
                      <p className="text-[11px] text-light-on-surface-variant truncate">
                        Firm {firm.slotNumber} · {firm.businessType}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isLocked ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 text-[10px] font-bold">
                          LOCKED
                        </span>
                      ) : rewardedCountdown ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200 font-mono text-[9.5px] font-bold">
                          {rewardedCountdown}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary dark:text-dark-primary text-[10px] font-bold">
                          OWNER
                        </span>
                      )}
                      {isCurrent && !isLocked && (
                        <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                          check_circle
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setFirmSwitcherOpen(false);
              navigate('business-selection');
            }}
            className="w-full min-h-[44px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary text-[13px] font-bold inline-flex items-center justify-center gap-1.5 hover:bg-light-surface-container"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              storefront
            </span>
            <span>
              {canManageFirmSettings && !isActiveFirmShared
                ? 'Open Full Firm Switcher & Profile Settings'
                : 'Open Full Firm Switcher'}
            </span>
          </button>
        </div>
      </Modal>

      {/* Play Store Policy-Compliant Locked Form Unlock Modal */}
      <LockedFormModal
        firm={lockedFirmPrompt}
        onClose={() => setLockedFirmPrompt(null)}
        onUnlocked={(firm) => {
          setLockedFirmPrompt(null);
          setActiveFirm(firm.id);
        }}
      />
    </div>
  );
};
