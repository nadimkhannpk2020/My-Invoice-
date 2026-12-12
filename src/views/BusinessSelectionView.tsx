import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BrandLogo } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { LockedFormModal } from '../components/LockedFormModal';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { FirmIndustryType, FirmProfile, isPharmacyFirm } from '../types';
import { formatRemainingUnlockTime } from '../services/remoteConfigService';
import { adMobController } from '../services/adMobService';

function resizeLogoToDataUrl(file: File, maxDim = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || 1) * scale));
        const h = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const keepAlpha = file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/svg+xml';
        resolve(keepAlpha ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const BusinessSelectionView: React.FC = () => {
  const {
    firms,
    sharedFirms,
    entitlements,
    hasVipAccess,
    shouldShowAds,
    getFormUnlockStatus,
    activeFirmId,
    setActiveFirm,
    saveFirmProfile,
    navigate,
    language,
    toggleLanguage,
    t,
    darkMode,
    toggleDarkMode,
  } = useApp();

  const [editingFirm, setEditingFirm] = useState<FirmProfile | null>(null);
  const [lockedFirmPrompt, setLockedFirmPrompt] = useState<FirmProfile | null>(null);
  const [, setCountdownTick] = useState(0);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const paymentQrInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setCountdownTick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    void adMobController.syncBottomBanner({
      shouldDisplay: shouldShowAds,
      bottomMarginDp: 0,
    });
  }, [shouldShowAds]);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingFirm) return;
    if (!file.type.startsWith('image/')) {
      setLogoError('Please choose a PNG, JPG, or WebP image file.');
      return;
    }
    try {
      setLogoError(null);
      const dataUrl = await resizeLogoToDataUrl(file, 320);
      setEditingFirm({ ...editingFirm, logoDataUrl: dataUrl });
    } catch {
      setLogoError('Could not process that logo image. Please try another file.');
    }
  };

  const handlePaymentQrFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingFirm) return;
    if (!file.type.startsWith('image/')) {
      setQrError('Please choose a PNG, JPG, or WebP QR code image.');
      return;
    }
    try {
      setQrError(null);
      const dataUrl = await resizeLogoToDataUrl(file, 420);
      setEditingFirm({ ...editingFirm, paymentQrDataUrl: dataUrl });
    } catch {
      setQrError('Could not process that Payment QR image. Please try another file.');
    }
  };

  const openAddNextFirm = () => {
    const nextSlot = Math.min(8, firms.length + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    const defaultType: FirmIndustryType =
      nextSlot === 1 || nextSlot === 6
        ? 'pharmacy'
        : nextSlot === 4 || nextSlot === 8
          ? 'autoparts'
          : 'general';
    setEditingFirm({
      id: `firm-${Date.now()}`,
      slotNumber: nextSlot,
      firmType: defaultType,
      initials: defaultType === 'pharmacy' ? 'RX' : defaultType === 'autoparts' ? 'AP' : 'GS',
      name: '',
      businessType:
        defaultType === 'pharmacy'
          ? 'Pharmacy / Medicine'
          : defaultType === 'autoparts'
            ? 'Auto Parts Supplier'
            : 'General Supplier',
      owner: '',
      fy: 'FY 2026-27',
      gstin: '',
      drugLicence: '',
      invoicePrefix: `FRM${nextSlot}/26-27/`,
      bankName: '',
      bankAccount: '',
      bankIfsc: '',
      bankBranch: '',
      printBankDetails: true,
      defaultShowPaymentQr: false,
      defaultShowDigitalInvoiceQr: false,
      termsAndConditions: '',
      defaultShowTermsOnInvoice: false,
      defaultShowTermsOnQuotation: false,
      address: '',
      jurisdiction: '',
      phone: '',
      email: '',
      customFields: [],
    });
  };

  const handleSaveFirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFirm || !editingFirm.name.trim()) return;
    const words = editingFirm.name.trim().split(/\s+/);
    const initials =
      editingFirm.initials.trim() ||
      (words.length >= 2 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
    saveFirmProfile({
      ...editingFirm,
      initials,
      phone: editingFirm.phone?.trim() || '',
      email: editingFirm.email?.trim() || '',
    });
    setEditingFirm(null);
  };

  return (
    <div className="min-h-screen bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background flex flex-col">
      {/* Top App Bar */}
      <header className="sticky top-0 z-20 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant px-4 md:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo className="w-9 h-9 rounded-md border border-light-outline-variant dark:border-dark-outline-variant" />
          <div>
            <h1 className="font-headline text-title-lg text-light-primary dark:text-dark-primary leading-tight">
              My Invoice
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {t('Smart Billing & Business Management', 'स्मार्ट बिलिंग और व्यापार प्रबंधन')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle theme"
            className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {darkMode ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          <button
            type="button"
            onClick={toggleLanguage}
            aria-label="Language EN/HI"
            className="inline-flex items-center justify-center px-2.5 h-8 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-primary dark:text-dark-primary text-label-sm font-body whitespace-nowrap"
          >
            {language === 'en' ? 'EN / हिं' : 'हिं / EN'}
          </button>
        </div>
      </header>

      <main
        className={`flex-1 w-full max-w-[440px] md:max-w-[960px] mx-auto px-4 md:px-6 py-6 flex flex-col gap-5 ${
          shouldShowAds ? 'pb-28 md:pb-10' : ''
        }`}
      >
        {/* Shared With Me (Multi-User Team Access) — Always First When Assigned */}
        {sharedFirms.length > 0 && (
          <section className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/25 border-2 border-emerald-400/70 dark:border-emerald-600/60 flex flex-col gap-3.5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                    group
                  </span>
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-headline text-title-lg text-emerald-950 dark:text-emerald-100 leading-tight">
                      Shared With Me
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10.5px] font-bold uppercase tracking-wide shadow-xs">
                      Assigned Firm · Auto-Synced
                    </span>
                  </div>
                  <p className="text-[12px] text-emerald-900/80 dark:text-emerald-200/80">
                    {sharedFirms.length} {sharedFirms.length === 1 ? 'business' : 'businesses'} shared with your account · Live Cloud Sync
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
              {sharedFirms.map(({ firm, access }) => {
                const isActive = access.workspaceKey === activeFirmId;
                const roleLabel =
                  access.role === 'owner' ? 'OWNER' : access.role === 'editor' ? 'EDITOR' : 'VIEWER';
                const roleBadgeClass =
                  access.role === 'owner'
                    ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                    : access.role === 'editor'
                      ? 'bg-blue-100 text-blue-900 dark:bg-blue-900/60 dark:text-blue-200'
                      : 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200';
                return (
                  <article
                    key={access.workspaceKey}
                    className={`p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col justify-between gap-4 ${
                      isActive
                        ? 'border-2 border-emerald-600 dark:border-emerald-400 shadow-sm'
                        : 'border border-emerald-300/80 dark:border-emerald-700/60'
                    }`}
                  >
                    <div className="flex flex-col gap-3">
                      <header className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {firm.logoDataUrl ? (
                            <div className="w-11 h-11 rounded-md bg-white border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center p-1 shrink-0 overflow-hidden">
                              <img
                                src={firm.logoDataUrl}
                                alt={`${firm.name} logo`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                          ) : (
                            <div
                              className={`w-11 h-11 rounded-md flex items-center justify-center font-headline text-title-lg shrink-0 ${
                                isActive
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                              }`}
                            >
                              {firm.initials}
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="font-body text-label-sm text-emerald-700 dark:text-emerald-400 font-semibold">
                              Shared Firm · {firm.businessType}
                            </span>
                            <h3 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-snug truncate">
                              {firm.name}
                            </h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                              {access.ownerEmail ? `By ${access.ownerEmail}` : `Owner: ${firm.owner}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {isActive && (
                            <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-body text-label-sm font-bold">
                              Active
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded text-[10.5px] font-bold ${roleBadgeClass}`}>
                            {roleLabel}
                          </span>
                        </div>
                      </header>

                      <div className="grid grid-cols-2 gap-2.5 p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
                        <div>
                          <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            GSTIN
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface break-all">
                            {firm.gstin || 'Unregistered'}
                          </span>
                        </div>
                        <div>
                          <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Permissions
                          </span>
                          <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                            {access.role === 'owner'
                              ? 'Full Access'
                              : access.role === 'editor'
                                ? 'Create & Edit'
                                : 'View & Export Only'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <footer className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          cloud_done
                        </span>
                        <span>Cloud Sync</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveFirm(access.workspaceKey);
                          navigate('dashboard');
                        }}
                        className={`inline-flex items-center gap-1 px-4 py-2 rounded-md font-body text-label-lg whitespace-nowrap ${
                          isActive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                        }`}
                      >
                        <span>{isActive ? 'Open Dashboard' : 'Switch to Firm'}</span>
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          arrow_forward
                        </span>
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface">
              {sharedFirms.length > 0
                ? t('My Personal Firms', 'मेरी व्यक्तिगत फ़र्में')
                : t('Select Business Profile', 'व्यापार प्रोफ़ाइल चुनें')}
            </h2>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {hasVipAccess || entitlements.plan === 'pro'
                  ? 'Pro / VIP · All 8 Firms'
                  : 'Free Plan · 2 Free Forms'}
              </span>
              <span className="text-label-sm text-light-secondary dark:text-dark-secondary font-medium">
                {firms.length} of 8 Firms Configured
              </span>
            </div>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty max-w-2xl">
            Manage up to eight completely isolated businesses (Firm 1 through Firm 8) across Pharmacy / Medicine, General Suppliers, and Auto Parts. Every firm keeps its own stock, items, parties, invoices, challans, notes, and reports strictly separated.
          </p>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {firms.map((firm) => {
            const isActive = firm.id === activeFirmId;
            const firmIsPharma = isPharmacyFirm(firm);
            const unlockStatus = getFormUnlockStatus(firm, false);
            const isLocked = !unlockStatus.unlocked;
            const rewardedCountdown =
              unlockStatus.reason === 'rewarded' && unlockStatus.expiresAtMs
                ? formatRemainingUnlockTime(unlockStatus.expiresAtMs)
                : null;
            return (
              <article
                key={firm.id}
                className={`p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col justify-between gap-4 ${
                  isLocked
                    ? 'border border-amber-300/80 dark:border-amber-700/60 opacity-95'
                    : isActive
                      ? 'border-2 border-light-primary dark:border-dark-primary shadow-sm'
                      : 'border border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              >
                <div className="flex flex-col gap-3">
                  <header className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {firm.logoDataUrl ? (
                        <div className="w-11 h-11 rounded-md bg-white border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center p-1 shrink-0 overflow-hidden">
                          <img
                            src={firm.logoDataUrl}
                            alt={`${firm.name} logo`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-md flex items-center justify-center font-headline text-title-lg shrink-0 ${
                            isActive
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
                          }`}
                        >
                          {firm.initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="font-body text-label-sm text-light-secondary dark:text-dark-secondary">
                          Firm {firm.slotNumber} · {firm.businessType}
                        </span>
                        <h3 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-snug truncate">
                          {firm.name}
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          Owner: {firm.owner} · {firm.fy}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {isLocked ? (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 font-body text-[10.5px] font-bold inline-flex items-center gap-1">
                          <span aria-hidden="true">🔒</span>
                          <span>Locked</span>
                        </span>
                      ) : (
                        <>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded bg-success-container text-on-success-container font-body text-label-sm">
                              Active
                            </span>
                          )}
                          {rewardedCountdown ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200 font-mono text-[10px] font-bold">
                              {rewardedCountdown}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-light-primary/10 text-light-primary dark:text-dark-primary font-body text-[10.5px] font-bold">
                              Owner
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </header>

                  <div className="grid grid-cols-2 gap-2.5 p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container">
                    <div>
                      <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        GSTIN
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface break-all">
                        {firm.gstin || 'Unregistered'}
                      </span>
                    </div>
                    {firmIsPharma ? (
                      <div>
                        <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Drug Licence
                        </span>
                        <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface break-all">
                          {firm.drugLicence || 'N/A'}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Schema Mode
                        </span>
                        <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface">
                          Product Name (Non-Pharma)
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Invoice Prefix
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
                        {firm.invoicePrefix}
                      </span>
                    </div>
                    <div>
                      <span className="block text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Bank Details
                      </span>
                      <span className="font-body text-body-sm text-light-on-surface dark:text-dark-on-surface truncate block">
                        {firm.bankName?.trim() || firm.bankAccount?.trim()
                          ? `${firm.bankName || 'Bank'}${firm.bankAccount ? ` · ••${firm.bankAccount.slice(-4)}` : ''}`
                          : 'Not Set (Optional)'}
                      </span>
                    </div>
                    {(firm.phone || firm.email) && (
                      <div className="col-span-2 pt-1.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {firm.phone && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">call</span>
                            {firm.phone}
                          </span>
                        )}
                        {firm.email && (
                          <span className="inline-flex items-center gap-1 text-[11px] truncate">
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">mail</span>
                            {firm.email}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <footer className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    onClick={() => {
                      if (isLocked) {
                        setLockedFirmPrompt(firm);
                      } else {
                        setEditingFirm(firm);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-body text-label-md hover:bg-light-surface-container dark:hover:bg-dark-surface-container whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {isLocked ? 'lock' : 'edit'}
                    </span>
                    <span>{isLocked ? 'Locked' : 'Edit Profile'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isLocked) {
                        setLockedFirmPrompt(firm);
                        return;
                      }
                      setActiveFirm(firm.id);
                      navigate('dashboard');
                    }}
                    className={`inline-flex items-center gap-1 px-4 py-2 rounded-md font-body text-label-lg whitespace-nowrap ${
                      isLocked
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold'
                        : isActive
                          ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                          : 'bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container'
                    }`}
                  >
                    <span>
                      {isLocked
                        ? '🔒 Unlock Form'
                        : isActive
                          ? 'Open Dashboard'
                          : 'Switch to Firm'}
                    </span>
                    {!isLocked && (
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        arrow_forward
                      </span>
                    )}
                  </button>
                </footer>
              </article>
            );
          })}

          {firms.length < 8 && (
            <button
              type="button"
              onClick={openAddNextFirm}
              className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border-2 border-dashed border-light-outline dark:border-dark-outline flex items-center justify-between gap-3 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors text-left"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-md bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                    add_business
                  </span>
                </div>
                <div>
                  <h3 className="font-body text-title-md text-light-primary dark:text-dark-primary">
                    Add Firm {firms.length + 1}
                  </h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Pharmacy, General Supplier, or Auto Parts
                  </p>
                </div>
              </div>
              <span className="material-symbols-outlined text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">
                add_circle
              </span>
            </button>
          )}
        </div>

        {/* Data Isolation Note */}
        <div className="p-3 rounded-md bg-light-secondary-container/50 dark:bg-dark-secondary-container/30 flex items-start gap-2.5">
          <span className="material-symbols-outlined text-light-secondary dark:text-dark-secondary text-title-md shrink-0 mt-0.5" aria-hidden="true">
            verified_user
          </span>
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Local-first offline storage with encrypted backup. Each firm maintains isolated inventory, invoices, GSTIN, and ledgers with zero subscription fees.
          </p>
        </div>
      </main>

      <Modal
        open={Boolean(editingFirm)}
        title={editingFirm && firms.some((f) => f.id === editingFirm.id) ? 'Edit Business Profile' : 'Add Business Profile'}
        subtitle={editingFirm ? `Firm Slot ${editingFirm.slotNumber} · Isolated Workspace` : undefined}
        fullScreenMobile
        maxWidthClass="max-w-2xl"
        onClose={() => {
          setLogoError(null);
          setEditingFirm(null);
        }}
        stickyFooter={
          editingFirm ? (
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setLogoError(null);
                  setEditingFirm(null);
                }}
                className="min-h-[52px] px-5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[14px] font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="business-profile-form"
                className="flex-1 min-h-[52px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[15px] font-bold shadow-sm inline-flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  check_circle
                </span>
                <span>Save Business Profile</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {editingFirm && (
          <form id="business-profile-form" onSubmit={handleSaveFirm} className="flex flex-col gap-4">
            {/* Per-Firm Business Logo Upload (Optional) */}
            <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold text-light-primary dark:text-dark-primary">
                  Business Firm Logo <span className="font-normal opacity-75">(Optional)</span>
                </span>
                {editingFirm.logoDataUrl && (
                  <span className="text-[12px] font-semibold text-light-secondary dark:text-dark-secondary">
                    Uploaded · Prints on Docs
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3.5">
                {editingFirm.logoDataUrl ? (
                  <div className="w-18 h-18 rounded-xl bg-white border border-light-outline-variant dark:border-dark-outline-variant p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src={editingFirm.logoDataUrl}
                      alt="Business firm logo preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-16 h-16 rounded-xl border-2 border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      add_photo_alternate
                    </span>
                    <span className="text-[10px]">No Logo</span>
                  </div>
                )}
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-[14px] font-semibold hover:opacity-95"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        upload
                      </span>
                      <span>{editingFirm.logoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                    </button>
                    {editingFirm.logoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setEditingFirm({ ...editingFirm, logoDataUrl: undefined })}
                        className="inline-flex items-center gap-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-light-error/40 text-light-error dark:text-dark-error text-[14px] font-semibold hover:bg-light-error-container/30"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          delete
                        </span>
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-snug">
                    Stored per firm. Prints cleanly on Invoices, Quotations, Challans &amp; Letterhead.
                  </p>
                </div>
              </div>
              {logoError && (
                <p className="text-[12px] font-medium text-light-error dark:text-dark-error">{logoError}</p>
              )}
            </div>

            {/* Full-Width Business Name */}
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Business / Firm Name *
              </span>
              <input
                required
                type="text"
                value={editingFirm.name}
                onChange={(e) => setEditingFirm({ ...editingFirm, name: e.target.value })}
                placeholder="e.g. Sahyadri Surgical Supplies"
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] font-semibold focus:outline-none focus:ring-2 focus:ring-light-primary/35"
              />
            </label>

            {/* Business Type + Owner Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Business Type
                </span>
                <select
                  value={editingFirm.businessType}
                  onChange={(e) => {
                    const nextBiz = e.target.value as FirmProfile['businessType'];
                    const nextFirmType: FirmIndustryType =
                      nextBiz === 'Pharmacy / Medicine'
                        ? 'pharmacy'
                        : nextBiz === 'Auto Parts Supplier'
                          ? 'autoparts'
                          : editingFirm.slotNumber === 1 && (nextBiz === 'Wholesale' || nextBiz === 'Retail')
                            ? 'pharmacy'
                            : 'general';
                    setEditingFirm({
                      ...editingFirm,
                      businessType: nextBiz,
                      firmType: nextFirmType,
                    });
                  }}
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                >
                  <option value="Pharmacy / Medicine">Pharmacy / Medicine</option>
                  <option value="General Supplier">General Supplier</option>
                  <option value="Auto Parts Supplier">Auto Parts Supplier</option>
                  <option value="Wholesale">Wholesale</option>
                  <option value="Retail">Retail</option>
                  <option value="General Trade">General Trade</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Owner / Proprietor Name
                </span>
                <input
                  type="text"
                  value={editingFirm.owner}
                  onChange={(e) => setEditingFirm({ ...editingFirm, owner: e.target.value })}
                  placeholder="e.g. Rajesh Deshmukh"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
              </label>
            </div>

            {/* GSTIN + Drug Licence (Pharmacy Only) */}
            <div className={`grid ${isPharmacyFirm(editingFirm) ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'} gap-3.5`}>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  GSTIN
                </span>
                <input
                  type="text"
                  value={editingFirm.gstin}
                  onChange={(e) => setEditingFirm({ ...editingFirm, gstin: e.target.value.toUpperCase() })}
                  placeholder="e.g. 27AABCM1234F1Z5"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px] uppercase focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
              </label>
              {isPharmacyFirm(editingFirm) && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Drug Licence No
                  </span>
                  <input
                    type="text"
                    value={editingFirm.drugLicence}
                    onChange={(e) => setEditingFirm({ ...editingFirm, drugLicence: e.target.value.toUpperCase() })}
                    placeholder="e.g. MH-MZ4-20B-112233"
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px] uppercase focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  />
                </label>
              )}
            </div>

            {/* Invoice Prefix + Jurisdiction */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Invoice Prefix
                </span>
                <input
                  type="text"
                  value={editingFirm.invoicePrefix}
                  onChange={(e) => setEditingFirm({ ...editingFirm, invoicePrefix: e.target.value })}
                  placeholder="e.g. INV/26-27/"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Jurisdiction <span className="opacity-70 font-normal">(Optional)</span>
                </span>
                <input
                  type="text"
                  value={editingFirm.jurisdiction}
                  onChange={(e) => setEditingFirm({ ...editingFirm, jurisdiction: e.target.value })}
                  placeholder="Leave blank to hide on invoices"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
                <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Printed on invoices only if filled; completely omitted when left blank.
                </span>
              </label>
            </div>

            {/* 4 Separate Optional Bank Account Fields + Conditional Invoice Print Toggle */}
            <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-bold text-light-primary dark:text-dark-primary">
                  Bank Account Details <span className="font-normal opacity-75">(Optional)</span>
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px] text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <input
                    type="checkbox"
                    checked={editingFirm.printBankDetails !== false}
                    onChange={(e) =>
                      setEditingFirm({ ...editingFirm, printBankDetails: e.target.checked })
                    }
                    className="w-5 h-5 rounded accent-light-primary"
                  />
                  <span>Print Bank Details on Invoice</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    1. Bank Name
                  </span>
                  <input
                    type="text"
                    value={editingFirm.bankName || ''}
                    onChange={(e) => setEditingFirm({ ...editingFirm, bankName: e.target.value })}
                    placeholder="e.g. HDFC Bank"
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    2. Account Number
                  </span>
                  <input
                    type="text"
                    value={editingFirm.bankAccount || ''}
                    onChange={(e) => setEditingFirm({ ...editingFirm, bankAccount: e.target.value })}
                    placeholder="e.g. 50200048219901"
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-mono text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    3. IFSC Code
                  </span>
                  <input
                    type="text"
                    value={editingFirm.bankIfsc || ''}
                    onChange={(e) =>
                      setEditingFirm({ ...editingFirm, bankIfsc: e.target.value.toUpperCase() })
                    }
                    placeholder="e.g. HDFC0000142"
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low font-mono text-[15px] uppercase focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    4. Bank Branch
                  </span>
                  <input
                    type="text"
                    value={editingFirm.bankBranch || ''}
                    onChange={(e) => setEditingFirm({ ...editingFirm, bankBranch: e.target.value })}
                    placeholder="e.g. Andheri East, Mumbai"
                    className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                  />
                </label>
              </div>
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                If unchecked or all 4 fields are left blank, the Bank Account section is completely hidden from printed &amp; PDF invoices.
              </p>
            </div>

            {/* Optional Payment QR Code Upload (Independent of Bank Details) */}
            <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[14px] font-bold text-light-primary dark:text-dark-primary">
                  Upload Payment QR Code <span className="font-normal opacity-75">(Optional)</span>
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer min-h-[36px] text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <input
                    type="checkbox"
                    checked={Boolean(editingFirm.defaultShowPaymentQr)}
                    onChange={(e) =>
                      setEditingFirm({ ...editingFirm, defaultShowPaymentQr: e.target.checked })
                    }
                    className="w-5 h-5 rounded accent-light-primary"
                  />
                  <span>Show Payment QR Code on Invoice</span>
                </label>
              </div>
              <div className="flex items-center gap-3.5">
                {editingFirm.paymentQrDataUrl ? (
                  <div className="w-20 h-20 rounded-xl bg-white border border-light-outline-variant dark:border-dark-outline-variant p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src={editingFirm.paymentQrDataUrl}
                      alt="Payment QR preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="w-20 h-20 rounded-xl border-2 border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low flex flex-col items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0">
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      qr_code_2
                    </span>
                    <span className="text-[10px]">No QR</span>
                  </div>
                )}
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <input
                    ref={paymentQrInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePaymentQrFileChange}
                    className="hidden"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => paymentQrInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-light-primary text-light-on-primary text-[14px] font-semibold hover:opacity-95"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        qr_code_scanner
                      </span>
                      <span>{editingFirm.paymentQrDataUrl ? 'Change Payment QR' : 'Upload Payment QR'}</span>
                    </button>
                    {editingFirm.paymentQrDataUrl && (
                      <button
                        type="button"
                        onClick={() => setEditingFirm({ ...editingFirm, paymentQrDataUrl: undefined })}
                        className="inline-flex items-center gap-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-light-error/40 text-light-error dark:text-dark-error text-[14px] font-semibold hover:bg-light-error-container/30"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          delete
                        </span>
                        <span>Remove QR</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-snug">
                    Independent of Bank Details. Prints cleanly in the invoice footer only when enabled on the invoice.
                  </p>
                </div>
              </div>
              {qrError && (
                <p className="text-[12px] font-medium text-light-error dark:text-dark-error">{qrError}</p>
              )}
            </div>

            {/* Optional Terms & Conditions + Independent Invoice & Quotation Checkboxes */}
            <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
              <div>
                <span className="text-[14px] font-bold text-light-primary dark:text-dark-primary">
                  Terms &amp; Conditions <span className="font-normal opacity-75">(Optional)</span>
                </span>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Type numbered points (e.g. 1. Goods once sold will not be taken back.). Printed only when toggled ON.
                </p>
              </div>
              <textarea
                rows={4}
                value={editingFirm.termsAndConditions || ''}
                onChange={(e) =>
                  setEditingFirm({ ...editingFirm, termsAndConditions: e.target.value })
                }
                placeholder={'1. Goods once sold will not be taken back.\n2. Payment due within 15 days.\n3. Subject to local jurisdiction.'}
                className="w-full px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-[14px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-light-primary/35"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer min-h-[38px] text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <input
                    type="checkbox"
                    checked={Boolean(editingFirm.defaultShowTermsOnInvoice)}
                    onChange={(e) =>
                      setEditingFirm({
                        ...editingFirm,
                        defaultShowTermsOnInvoice: e.target.checked,
                      })
                    }
                    className="w-5 h-5 rounded accent-light-primary"
                  />
                  <span>Show Terms &amp; Conditions on Invoice</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer min-h-[38px] text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <input
                    type="checkbox"
                    checked={Boolean(editingFirm.defaultShowTermsOnQuotation)}
                    onChange={(e) =>
                      setEditingFirm({
                        ...editingFirm,
                        defaultShowTermsOnQuotation: e.target.checked,
                      })
                    }
                    className="w-5 h-5 rounded accent-light-primary"
                  />
                  <span>Show Terms &amp; Conditions on Quotation</span>
                </label>
              </div>
            </div>

            {/* Full-Width Business Address */}
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Business Address
              </span>
              <input
                type="text"
                value={editingFirm.address}
                onChange={(e) => setEditingFirm({ ...editingFirm, address: e.target.value })}
                placeholder="Shop / Building, Street, City, PIN"
                className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
              />
            </label>

            {/* Phone + Email */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Phone Number <span className="opacity-70 font-normal">(Optional)</span>
                </span>
                <input
                  type="tel"
                  value={editingFirm.phone || ''}
                  onChange={(e) => setEditingFirm({ ...editingFirm, phone: e.target.value })}
                  placeholder="e.g. +91 98201 44510"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Email <span className="opacity-70 font-normal">(Optional)</span>
                </span>
                <input
                  type="email"
                  value={editingFirm.email || ''}
                  onChange={(e) => setEditingFirm({ ...editingFirm, email: e.target.value })}
                  placeholder="e.g. billing@yourfirm.com"
                  className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                />
              </label>
            </div>

            {/* Custom Profile Fields (+ Add Custom Field) */}
            <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[14px] font-bold text-light-primary dark:text-dark-primary">
                    Custom Business Fields <span className="font-normal opacity-75">(Optional)</span>
                  </span>
                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    Add FSSAI No., MSME / Udyam No., Food License, CIN, or any extra detail — prints automatically on invoices when filled.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditingFirm({
                      ...editingFirm,
                      customFields: [
                        ...(editingFirm.customFields || []),
                        { id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, label: '', value: '' },
                      ],
                    })
                  }
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-light-primary text-light-on-primary text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add_circle
                  </span>
                  <span>+ Add Custom Field</span>
                </button>
              </div>

              {/* Quick Preset Chips */}
              <div className="flex flex-wrap gap-1.5">
                {['FSSAI No.', 'MSME / Udyam No.', 'Food License', 'Trade License', 'CIN No.'].map((presetLabel) => (
                  <button
                    key={presetLabel}
                    type="button"
                    onClick={() => {
                      const exists = (editingFirm.customFields || []).some(
                        (cf) => cf.label.toLowerCase() === presetLabel.toLowerCase()
                      );
                      if (exists) return;
                      setEditingFirm({
                        ...editingFirm,
                        customFields: [
                          ...(editingFirm.customFields || []),
                          { id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, label: presetLabel, value: '' },
                        ],
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold text-light-primary dark:text-dark-primary hover:border-light-primary"
                  >
                    + {presetLabel}
                  </button>
                ))}
              </div>

              {(editingFirm.customFields || []).length > 0 && (
                <div className="flex flex-col gap-3">
                  {(editingFirm.customFields || []).map((cf, cfIdx) => (
                    <div
                      key={cf.id}
                      className="p-3 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[12px] font-bold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Custom Field #{cfIdx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingFirm({
                              ...editingFirm,
                              customFields: (editingFirm.customFields || []).filter((item) => item.id !== cf.id),
                            })
                          }
                          className="inline-flex items-center gap-1 text-[12px] font-semibold text-light-error dark:text-dark-error px-2 py-1 rounded-lg hover:bg-light-error-container/30"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            delete
                          </span>
                          <span>Remove</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                          <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Field Label
                          </span>
                          <input
                            type="text"
                            value={cf.label}
                            onChange={(e) =>
                              setEditingFirm({
                                ...editingFirm,
                                customFields: (editingFirm.customFields || []).map((item) =>
                                  item.id === cf.id ? { ...item, label: e.target.value } : item
                                ),
                              })
                            }
                            placeholder="e.g. FSSAI No."
                            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14px] font-semibold focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[12px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Field Value
                          </span>
                          <input
                            type="text"
                            value={cf.value}
                            onChange={(e) =>
                              setEditingFirm({
                                ...editingFirm,
                                customFields: (editingFirm.customFields || []).map((item) =>
                                  item.id === cf.id ? { ...item, value: e.target.value } : item
                                ),
                              })
                            }
                            placeholder="e.g. 11524006000192"
                            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[14px] focus:outline-none focus:ring-2 focus:ring-light-primary/35"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </form>
        )}
      </Modal>

      <LockedFormModal
        firm={lockedFirmPrompt}
        onClose={() => setLockedFirmPrompt(null)}
        onUnlocked={(firm) => {
          setLockedFirmPrompt(null);
          setActiveFirm(firm.id);
          navigate('dashboard');
        }}
      />
    </div>
  );
};
