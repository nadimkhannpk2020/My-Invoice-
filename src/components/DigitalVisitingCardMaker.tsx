import React, { useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import { VisitingCardRecord, VisitingCardThemeId } from '../types';
import { buildVCardString, generateQrDataUrl } from '../utils/qrCodeUtils';
import { downloadPDFBlob, shareFileNatively } from '../utils/pdfShareUtils';
import { triggerBlobDownload } from '../utils/exportUtils';
import { triggerActionFeedback } from '../utils/haptics';

const INPUT_CLS =
  'w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[14.5px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[12.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

interface CardThemeDef {
  id: VisitingCardThemeId;
  label: string;
  bgClass: string;
  textClass: string;
  mutedClass: string;
  accentHex: string;
  bgStartHex: string;
  bgEndHex: string;
  textHex: string;
  mutedHex: string;
  badgeBgClass: string;
}

const CARD_THEMES: CardThemeDef[] = [
  {
    id: 'navy',
    label: 'Executive Navy',
    bgClass: 'bg-gradient-to-br from-[#0F2454] via-[#1E3A8A] to-[#172554]',
    textClass: 'text-white',
    mutedClass: 'text-blue-100/85',
    accentHex: '#38BDF8',
    bgStartHex: '#0F2454',
    bgEndHex: '#1E3A8A',
    textHex: '#FFFFFF',
    mutedHex: '#CBD5E1',
    badgeBgClass: 'bg-white/15 text-white',
  },
  {
    id: 'emerald',
    label: 'Emerald Pharma',
    bgClass: 'bg-gradient-to-br from-[#064E3B] via-[#0F766E] to-[#065F46]',
    textClass: 'text-white',
    mutedClass: 'text-emerald-100/85',
    accentHex: '#34D399',
    bgStartHex: '#064E3B',
    bgEndHex: '#0F766E',
    textHex: '#FFFFFF',
    mutedHex: '#D1FAE5',
    badgeBgClass: 'bg-white/15 text-white',
  },
  {
    id: 'slate-gold',
    label: 'Royal Slate Gold',
    bgClass: 'bg-gradient-to-br from-[#18181B] via-[#27272A] to-[#111827]',
    textClass: 'text-amber-50',
    mutedClass: 'text-amber-200/80',
    accentHex: '#F59E0B',
    bgStartHex: '#18181B',
    bgEndHex: '#27272A',
    textHex: '#FFFBEB',
    mutedHex: '#FDE68A',
    badgeBgClass: 'bg-amber-400/20 text-amber-200',
  },
  {
    id: 'minimal-white',
    label: 'Crisp Minimal White',
    bgClass: 'bg-white border-2 border-[#1E3A8A]/20',
    textClass: 'text-slate-900',
    mutedClass: 'text-slate-600',
    accentHex: '#1E3A8A',
    bgStartHex: '#FFFFFF',
    bgEndHex: '#F8FAFC',
    textHex: '#0F172A',
    mutedHex: '#475569',
    badgeBgClass: 'bg-[#EEF2FF] text-[#1E3A8A]',
  },
];

function createBlankCard(defaultLogoDataUrl?: string): VisitingCardRecord {
  return {
    id: '',
    businessName: '',
    contactPerson: '',
    designation: '',
    tagline: '',
    primaryPhone: '',
    secondaryPhone: '',
    email: '',
    website: '',
    address: '',
    gstin: '',
    drugLicence: '',
    logoDataUrl: defaultLogoDataUrl?.trim() || undefined,
    showContactQr: false,
    showPaymentQr: false,
    paymentQrDataUrl: undefined,
    themeId: 'navy',
    updatedAt: '',
  };
}

function resizeImageFile(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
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
        resolve(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export const DigitalVisitingCardMaker: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    workspace,
    saveVisitingCard,
    deleteVisitingCard,
    canDeleteRecords,
    showToast,
  } = useApp();

  const [card, setCard] = useState<VisitingCardRecord>(() =>
    createBlankCard(activeFirm.logoDataUrl)
  );
  const [logoUserTouched, setLogoUserTouched] = useState(false);
  const [contactQrDataUrl, setContactQrDataUrl] = useState<string>('');
  const [busyExport, setBusyExport] = useState<boolean>(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const payQrInputRef = useRef<HTMLInputElement | null>(null);

  // Keep active firm's Business Logo defaulted on fresh unsaved cards unless the user explicitly changed/removed it
  useEffect(() => {
    if (card.id || logoUserTouched) return;
    const firmLogo = activeFirm.logoDataUrl?.trim() || undefined;
    setCard((prev) => (prev.logoDataUrl === firmLogo ? prev : { ...prev, logoDataUrl: firmLogo }));
  }, [activeFirm.id, activeFirm.logoDataUrl, card.id, logoUserTouched]);

  const savedCards = workspace.visitingCards || [];
  const activeTheme = CARD_THEMES.find((t) => t.id === card.themeId) || CARD_THEMES[0];

  // Auto-generate vCard QR whenever Contact QR toggle is ON
  useEffect(() => {
    let active = true;
    if (!card.showContactQr) {
      setContactQrDataUrl('');
      return;
    }
    const vcard = buildVCardString(card);
    generateQrDataUrl(vcard, 220).then((url) => {
      if (active) setContactQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [
    card.showContactQr,
    card.businessName,
    card.contactPerson,
    card.designation,
    card.tagline,
    card.primaryPhone,
    card.secondaryPhone,
    card.email,
    card.website,
    card.address,
    card.gstin,
    card.drugLicence,
  ]);

  const handleAutoFillFromFirm = () => {
    setCard((prev) => ({
      ...prev,
      businessName: activeFirm.name || prev.businessName,
      contactPerson: activeFirm.owner || prev.contactPerson,
      designation: prev.designation || 'Proprietor',
      tagline: activeFirm.businessType || prev.tagline,
      primaryPhone: activeFirm.phone || prev.primaryPhone,
      email: activeFirm.email || prev.email,
      address: activeFirm.address || prev.address,
      gstin: activeFirm.gstin || prev.gstin,
      drugLicence: isPharmacy ? activeFirm.drugLicence || prev.drugLicence : prev.drugLicence,
      logoDataUrl: activeFirm.logoDataUrl || prev.logoDataUrl,
      paymentQrDataUrl: prev.paymentQrDataUrl || activeFirm.paymentQrDataUrl,
    }));
    showToast(`Auto-filled details from ${activeFirm.name}`);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeImageFile(file, 320);
      setLogoUserTouched(true);
      setCard((prev) => ({ ...prev, logoDataUrl: dataUrl }));
    } catch {
      showToast('Unable to read logo image');
    }
  };

  const handlePaymentQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeImageFile(file, 420);
      setCard((prev) => ({ ...prev, paymentQrDataUrl: dataUrl }));
    } catch {
      showToast('Unable to read Payment QR image');
    }
  };

  const handleSaveCard = () => {
    // Non-Mandatory QR Guarantee: saving NEVER requires Contact QR or Payment QR
    if (!card.businessName.trim() && !card.contactPerson.trim()) {
      showToast('Please enter a Business Name or Contact Person Name');
      return;
    }
    const saved = saveVisitingCard(card);
    setCard(saved);
  };

  const renderCardToCanvasBlob = async (): Promise<{ blob: Blob; dataUrl: string }> => {
    const W = 1200;
    const H = 680;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, activeTheme.bgStartHex);
    grad.addColorStop(1, activeTheme.bgEndHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Top accent strip
    ctx.fillStyle = activeTheme.accentHex;
    ctx.fillRect(0, 0, W, 14);

    // Subtle border for minimal-white theme
    if (activeTheme.id === 'minimal-white') {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, W - 4, H - 4);
    }

    const showContactQrNow = card.showContactQr && Boolean(contactQrDataUrl);
    const showPaymentQrNow = card.showPaymentQr && Boolean(card.paymentQrDataUrl);
    const hasAnyQr = showContactQrNow || showPaymentQrNow;
    const qrPanelWidth = showContactQrNow && showPaymentQrNow ? 390 : hasAnyQr ? 220 : 0;
    const contentMaxW = W - 96 - qrPanelWidth;

    let textStartX = 48;
    let headerY = 64;

    // Optional Logo (aspect-ratio preserved / object-contain inside 80x80 frame)
    if (card.logoDataUrl) {
      const logoImg = await loadImageElement(card.logoDataUrl);
      if (logoImg) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(48, 52, 96, 96, 16);
        ctx.fill();
        const box = 80;
        const iw = logoImg.naturalWidth || logoImg.width || 1;
        const ih = logoImg.naturalHeight || logoImg.height || 1;
        const scale = Math.min(box / iw, box / ih);
        const drawW = Math.max(1, iw * scale);
        const drawH = Math.max(1, ih * scale);
        ctx.drawImage(
          logoImg,
          56 + (box - drawW) / 2,
          60 + (box - drawH) / 2,
          drawW,
          drawH
        );
        textStartX = 166;
      }
    }

    // Business Name & Tagline
    ctx.fillStyle = activeTheme.textHex;
    ctx.font = 'bold 42px sans-serif';
    const bizLines = wrapCanvasLines(
      ctx,
      card.businessName.trim() || 'Your Business Name',
      W - textStartX - 48 - qrPanelWidth,
      2
    );
    bizLines.forEach((line, i) => {
      ctx.fillText(line, textStartX, headerY + 34 + i * 48);
    });
    const afterBizY = headerY + 34 + bizLines.length * 48;

    if (card.tagline.trim()) {
      ctx.fillStyle = activeTheme.accentHex;
      ctx.font = '600 22px sans-serif';
      ctx.fillText(card.tagline.trim().slice(0, 56), textStartX, afterBizY + 6);
    }

    // Divider line
    const divY = Math.max(180, afterBizY + 28);
    ctx.fillStyle = activeTheme.accentHex;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(48, divY, contentMaxW, 3);
    ctx.globalAlpha = 1;

    // Contact Person & Designation
    let curY = divY + 46;
    if (card.contactPerson.trim()) {
      ctx.fillStyle = activeTheme.textHex;
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(card.contactPerson.trim(), 48, curY);
      curY += 34;
    }
    if (card.designation.trim()) {
      ctx.fillStyle = activeTheme.mutedHex;
      ctx.font = '600 20px sans-serif';
      ctx.fillText(card.designation.trim(), 48, curY);
      curY += 38;
    } else {
      curY += 12;
    }

    // Contact Info Lines
    ctx.fillStyle = activeTheme.textHex;
    ctx.font = '500 22px sans-serif';
    const phoneLine = [card.primaryPhone?.trim(), card.secondaryPhone?.trim()]
      .filter(Boolean)
      .join('  |  ');
    if (phoneLine) {
      ctx.fillText(`Ph: ${phoneLine}`, 48, curY);
      curY += 34;
    }
    if (card.email?.trim()) {
      ctx.fillStyle = activeTheme.mutedHex;
      ctx.fillText(`Email: ${card.email.trim()}`, 48, curY);
      curY += 34;
    }
    if (card.website?.trim()) {
      ctx.fillStyle = activeTheme.mutedHex;
      ctx.fillText(`Web: ${card.website.trim()}`, 48, curY);
      curY += 34;
    }
    if (card.address?.trim()) {
      ctx.fillStyle = activeTheme.mutedHex;
      ctx.font = '500 20px sans-serif';
      const addrLines = wrapCanvasLines(ctx, `Address: ${card.address.trim()}`, contentMaxW, 2);
      addrLines.forEach((line) => {
        ctx.fillText(line, 48, curY);
        curY += 28;
      });
    }

    // Bottom Statutory Strip (GSTIN / Drug Licence)
    const statParts: string[] = [];
    if (card.gstin?.trim()) statParts.push(`GSTIN: ${card.gstin.trim().toUpperCase()}`);
    if (card.drugLicence?.trim()) statParts.push(`DL No: ${card.drugLicence.trim().toUpperCase()}`);
    if (statParts.length > 0) {
      ctx.fillStyle = activeTheme.accentHex;
      ctx.font = 'bold 18px monospace';
      ctx.fillText(statParts.join('   |   '), 48, H - 36);
    }

    // Dual Optional QR Codes on Right Side (Bottom-Right aligned cleanly)
    const qrItems: Array<{ label: string; src: string }> = [];
    if (showContactQrNow && contactQrDataUrl) {
      qrItems.push({ label: 'Save Contact', src: contactQrDataUrl });
    }
    if (showPaymentQrNow && card.paymentQrDataUrl) {
      qrItems.push({ label: 'Scan & Pay', src: card.paymentQrDataUrl });
    }

    if (qrItems.length > 0) {
      const boxSize = qrItems.length === 2 ? 164 : 186;
      const gap = 20;
      const totalQrW = qrItems.length * boxSize + (qrItems.length - 1) * gap;
      let startX = W - 44 - totalQrW;
      const boxY = H - boxSize - 74;

      for (const qItem of qrItems) {
        const qImg = await loadImageElement(qItem.src);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(startX, boxY, boxSize, boxSize + 34, 14);
        ctx.fill();
        if (qImg) {
          ctx.drawImage(qImg, startX + 10, boxY + 10, boxSize - 20, boxSize - 20);
        }
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(qItem.label, startX + boxSize / 2, boxY + boxSize + 20);
        ctx.textAlign = 'left';
        startX += boxSize + gap;
      }
    }

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), 'image/png');
    });
    return { blob, dataUrl };
  };

  const safeSlug = () =>
    (card.businessName || card.contactPerson || 'Visiting_Card')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 32);

  const handleDownloadPng = async () => {
    try {
      setBusyExport(true);
      const { blob } = await renderCardToCanvasBlob();
      const filename = `${safeSlug()}_Visiting_Card.png`;
      triggerBlobDownload(filename, blob);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast('Unable to export PNG image');
    } finally {
      setBusyExport(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setBusyExport(true);
      const { dataUrl } = await renderCardToCanvasBlob();
      // Landscape business-card-proportioned PDF page
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [150, 88] });
      doc.addImage(dataUrl, 'PNG', 3, 3, 144, 82);
      const blob = doc.output('blob');
      const filename = `${safeSlug()}_Visiting_Card.pdf`;
      await downloadPDFBlob(filename, blob);
      showToast(`Downloaded ${filename}`);
    } catch {
      showToast('Unable to export PDF');
    } finally {
      setBusyExport(false);
    }
  };

  const handleShareCard = async () => {
    try {
      setBusyExport(true);
      const { blob } = await renderCardToCanvasBlob();
      const filename = `${safeSlug()}_Visiting_Card.png`;
      const result = await shareFileNatively(
        filename,
        blob,
        `${card.businessName || 'Digital Visiting Card'}`,
        [card.contactPerson, card.primaryPhone, card.address].filter(Boolean).join(' · ')
      );
      showToast(result === 'shared' ? 'Shared Digital Visiting Card' : `Downloaded ${filename} to share`);
    } catch {
      showToast('Unable to share Visiting Card');
    } finally {
      setBusyExport(false);
    }
  };

  const showContactQrActive = card.showContactQr && Boolean(contactQrDataUrl);
  const showPaymentQrActive = card.showPaymentQr && Boolean(card.paymentQrDataUrl);

  return (
    <div className="flex flex-col gap-4">
      {/* Real-Time Live Card Preview */}
      <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary">
              Digital Visiting Card Maker
            </h2>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Live preview updates as you type · Both QR codes are 100% optional
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleAutoFillFromFirm}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                auto_fix_high
              </span>
              <span>Auto-Fill from Active Business Profile</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLogoUserTouched(false);
                setCard(createBlankCard(activeFirm.logoDataUrl));
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant text-[12px] font-semibold"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              <span>New Blank</span>
            </button>
          </div>
        </div>

        {/* Theme Preset Selector */}
        <div className="flex flex-wrap gap-1.5">
          {CARD_THEMES.map((theme) => {
            const selected = card.themeId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setCard((prev) => ({ ...prev, themeId: theme.id }))}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-semibold border transition-all ${
                  selected
                    ? 'bg-light-primary text-light-on-primary border-light-primary shadow-sm'
                    : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant text-light-on-surface-variant'
                }`}
              >
                <span
                  className="w-3 h-3 rounded-full border border-white/50"
                  style={{ backgroundColor: theme.bgEndHex }}
                />
                <span>{theme.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Card Sheet */}
        <div className="print-only-sheet w-full max-w-[560px] mx-auto">
          <div
            className={`relative rounded-2xl overflow-hidden shadow-lg p-5 sm:p-6 flex flex-col justify-between gap-4 min-h-[260px] ${activeTheme.bgClass} ${activeTheme.textClass}`}
          >
            <div
              className="absolute top-0 left-0 right-0 h-1.5"
              style={{ backgroundColor: activeTheme.accentHex }}
            />

            {/* Header: Logo + Business Name + Tagline */}
            <div className="flex items-start gap-3.5 pt-1">
              {card.logoDataUrl && (
                <div className="w-14 h-14 rounded-xl bg-white p-1.5 shrink-0 flex items-center justify-center shadow-sm overflow-hidden">
                  <img
                    src={card.logoDataUrl}
                    alt="Card Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h3 className="font-headline text-[19px] sm:text-[21px] font-bold leading-tight break-words">
                  {card.businessName.trim() || 'Your Business / Firm Name'}
                </h3>
                {card.tagline.trim() && (
                  <p
                    className="text-[12px] font-semibold mt-0.5"
                    style={{ color: activeTheme.accentHex }}
                  >
                    {card.tagline}
                  </p>
                )}
              </div>
            </div>

            {/* Middle & Bottom: Details Left + Optional QR(s) Right */}
            <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 pt-2 border-t border-white/15">
              <div className="flex flex-col gap-1 min-w-0 flex-1">
                {card.contactPerson.trim() && (
                  <p className="text-[15px] font-bold leading-snug">
                    {card.contactPerson}
                    {card.designation.trim() && (
                      <span className={`font-normal text-[12px] ml-1.5 ${activeTheme.mutedClass}`}>
                        · {card.designation}
                      </span>
                    )}
                  </p>
                )}
                {(card.primaryPhone.trim() || card.secondaryPhone?.trim()) && (
                  <p className="text-[12.5px] font-mono flex items-center gap-1.5 flex-wrap">
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      call
                    </span>
                    <span>
                      {[card.primaryPhone.trim(), card.secondaryPhone?.trim()]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </p>
                )}
                {card.email?.trim() && (
                  <p className={`text-[12px] flex items-center gap-1.5 truncate ${activeTheme.mutedClass}`}>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      mail
                    </span>
                    <span className="truncate">{card.email}</span>
                  </p>
                )}
                {card.website?.trim() && (
                  <p className={`text-[12px] flex items-center gap-1.5 truncate ${activeTheme.mutedClass}`}>
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      language
                    </span>
                    <span className="truncate">{card.website}</span>
                  </p>
                )}
                {card.address.trim() && (
                  <p className={`text-[11.5px] leading-snug mt-0.5 ${activeTheme.mutedClass}`}>
                    {card.address}
                  </p>
                )}
                {(card.gstin?.trim() || card.drugLicence?.trim()) && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5">
                    {card.gstin?.trim() && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${activeTheme.badgeBgClass}`}
                      >
                        GSTIN: {card.gstin.toUpperCase()}
                      </span>
                    )}
                    {card.drugLicence?.trim() && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${activeTheme.badgeBgClass}`}
                      >
                        DL: {card.drugLicence.toUpperCase()}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {(showContactQrActive || showPaymentQrActive) && (
                <div className="flex items-end gap-2 shrink-0">
                  {showContactQrActive && (
                    <div className="bg-white rounded-xl p-1.5 text-center shadow-sm w-[82px]">
                      <img
                        src={contactQrDataUrl}
                        alt="Contact vCard QR"
                        className="w-[70px] h-[70px] object-contain mx-auto"
                      />
                      <span className="block text-[9px] font-bold text-slate-900 mt-0.5">
                        Save Contact
                      </span>
                    </div>
                  )}
                  {showPaymentQrActive && card.paymentQrDataUrl && (
                    <div className="bg-white rounded-xl p-1.5 text-center shadow-sm w-[82px]">
                      <img
                        src={card.paymentQrDataUrl}
                        alt="Payment QR"
                        className="w-[70px] h-[70px] object-contain mx-auto"
                      />
                      <span className="block text-[9px] font-bold text-slate-900 mt-0.5">
                        Scan &amp; Pay
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Save / Export / Share Action Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              handleSaveCard();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-light-primary text-light-on-primary text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              save
            </span>
            <span>Save Card</span>
          </button>
          <button
            type="button"
            disabled={busyExport}
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadPng();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-emerald-600 text-white text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              image
            </span>
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            disabled={busyExport}
            onClick={(e) => {
              triggerActionFeedback(e);
              handleDownloadPdf();
            }}
            className="min-h-[44px] px-3 rounded-xl bg-light-secondary text-light-on-secondary text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              picture_as_pdf
            </span>
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              triggerActionFeedback(e);
              window.print();
            }}
            className="min-h-[44px] px-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              print
            </span>
            <span>Print</span>
          </button>
          <button
            type="button"
            disabled={busyExport}
            onClick={(e) => {
              triggerActionFeedback(e);
              handleShareCard();
            }}
            className="col-span-2 sm:col-span-1 min-h-[44px] px-3 rounded-xl bg-[#16A34A] text-white text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              share
            </span>
            <span>Share</span>
          </button>
        </div>
      </section>

      {/* Editable Visiting Card Form */}
      <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5">
        <h3 className="font-body text-title-sm font-bold text-light-primary dark:text-dark-primary">
          Visiting Card Details (Freely Editable)
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className={LABEL_CLS}>Business / Firm Name</span>
            <input
              type="text"
              value={card.businessName}
              onChange={(e) => setCard((p) => ({ ...p, businessName: e.target.value }))}
              placeholder="e.g. MedCore Pharma Distributors"
              className={`${INPUT_CLS} font-semibold`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Contact Person Name</span>
            <input
              type="text"
              value={card.contactPerson}
              onChange={(e) => setCard((p) => ({ ...p, contactPerson: e.target.value }))}
              placeholder="e.g. Rajesh Deshmukh"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Designation / Title</span>
            <input
              type="text"
              value={card.designation}
              onChange={(e) => setCard((p) => ({ ...p, designation: e.target.value }))}
              placeholder="e.g. Managing Director / Proprietor"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className={LABEL_CLS}>Tagline / Business Category</span>
            <input
              type="text"
              value={card.tagline}
              onChange={(e) => setCard((p) => ({ ...p, tagline: e.target.value }))}
              placeholder="e.g. Wholesale Pharmaceutical & Surgical Distributors"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Primary Mobile / WhatsApp</span>
            <input
              type="tel"
              value={card.primaryPhone}
              onChange={(e) => setCard((p) => ({ ...p, primaryPhone: e.target.value }))}
              placeholder="+91 98XXXXXXXX"
              className={`${INPUT_CLS} font-mono`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Secondary Phone (Optional)</span>
            <input
              type="tel"
              value={card.secondaryPhone || ''}
              onChange={(e) => setCard((p) => ({ ...p, secondaryPhone: e.target.value }))}
              placeholder="Optional alternate phone"
              className={`${INPUT_CLS} font-mono`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Email (Optional)</span>
            <input
              type="email"
              value={card.email || ''}
              onChange={(e) => setCard((p) => ({ ...p, email: e.target.value }))}
              placeholder="e.g. sales@yourfirm.com"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Website (Optional)</span>
            <input
              type="text"
              value={card.website || ''}
              onChange={(e) => setCard((p) => ({ ...p, website: e.target.value }))}
              placeholder="e.g. www.yourfirm.com"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className={LABEL_CLS}>Full Shop / Office Address</span>
            <textarea
              rows={2}
              value={card.address}
              onChange={(e) => setCard((p) => ({ ...p, address: e.target.value }))}
              placeholder="Shop / Building, Street, City, PIN"
              className={INPUT_CLS}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>GSTIN (Optional)</span>
            <input
              type="text"
              value={card.gstin || ''}
              onChange={(e) => setCard((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
              placeholder="Optional GSTIN"
              className={`${INPUT_CLS} font-mono uppercase`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={LABEL_CLS}>Drug License No. (Optional)</span>
            <input
              type="text"
              value={card.drugLicence || ''}
              onChange={(e) => setCard((p) => ({ ...p, drugLicence: e.target.value.toUpperCase() }))}
              placeholder="Optional DL No."
              className={`${INPUT_CLS} font-mono uppercase`}
            />
          </label>
        </div>

        {/* Optional Logo Upload */}
        <div className="p-3 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-light-primary dark:text-dark-primary" aria-hidden="true">
              add_photo_alternate
            </span>
            <div>
              <span className="block text-[13px] font-bold">Logo / Image (Optional)</span>
              <span className="block text-[11px] text-light-on-surface-variant">
                Upload a custom logo or reuse active firm logo
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleLogoUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-[12px] font-semibold"
            >
              {card.logoDataUrl ? 'Change Logo' : 'Upload Logo'}
            </button>
            {activeFirm.logoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setLogoUserTouched(false);
                  setCard((p) => ({ ...p, logoDataUrl: activeFirm.logoDataUrl }));
                }}
                className="px-3 py-1.5 rounded-lg bg-light-secondary-container text-light-on-secondary-container text-[12px] font-semibold"
              >
                Use Firm Logo
              </button>
            )}
            {card.logoDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setLogoUserTouched(true);
                  setCard((p) => ({ ...p, logoDataUrl: undefined }));
                }}
                className="px-2.5 py-1.5 rounded-lg border border-light-error/40 text-light-error text-[12px] font-semibold"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        {/* Dual 100% Optional QR Code Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {/* Optional Control 1: Contact / Phone vCard QR */}
          <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/80 flex flex-col gap-2">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <span className="block text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  Show Contact QR <span className="font-normal opacity-75">(Optional)</span>
                </span>
                <span className="block text-[11px] text-light-on-surface-variant">
                  Scannable vCard QR to save phone &amp; business directly
                </span>
              </div>
              <input
                type="checkbox"
                checked={card.showContactQr}
                onChange={(e) => setCard((p) => ({ ...p, showContactQr: e.target.checked }))}
                className="w-5 h-5 rounded accent-light-primary shrink-0"
              />
            </label>
          </div>

          {/* Optional Control 2: Payment QR Code */}
          <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant/80 flex flex-col gap-2.5">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <div>
                <span className="block text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface">
                  Show Payment QR <span className="font-normal opacity-75">(Optional)</span>
                </span>
                <span className="block text-[11px] text-light-on-surface-variant">
                  Display UPI / Payment QR on the visiting card
                </span>
              </div>
              <input
                type="checkbox"
                checked={card.showPaymentQr}
                onChange={(e) => setCard((p) => ({ ...p, showPaymentQr: e.target.checked }))}
                className="w-5 h-5 rounded accent-light-primary shrink-0"
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              <input
                ref={payQrInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePaymentQrUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => payQrInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-light-primary text-light-on-primary text-[11.5px] font-semibold"
              >
                {card.paymentQrDataUrl ? 'Change Payment QR' : 'Upload Payment QR'}
              </button>
              {activeFirm.paymentQrDataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setCard((p) => ({
                      ...p,
                      paymentQrDataUrl: activeFirm.paymentQrDataUrl,
                      showPaymentQr: true,
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-light-secondary-container text-light-on-secondary-container text-[11.5px] font-semibold"
                >
                  Use Business Profile QR
                </button>
              )}
              {card.paymentQrDataUrl && (
                <button
                  type="button"
                  onClick={() => setCard((p) => ({ ...p, paymentQrDataUrl: undefined }))}
                  className="px-2.5 py-1 rounded-lg border border-light-error/40 text-light-error text-[11.5px] font-semibold"
                >
                  Remove QR
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Saved Visiting Cards List (Per Firm, Isolated) */}
      <section className="p-4 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="font-body text-title-sm font-bold text-light-primary dark:text-dark-primary">
            Saved Visiting Cards ({savedCards.length})
          </h3>
          <span className="text-[11px] text-light-on-surface-variant">
            Saved separately for {activeFirm.name}
          </span>
        </div>

        {savedCards.length === 0 ? (
          <p className="text-[12.5px] text-light-on-surface-variant p-3 rounded-xl border border-dashed border-light-outline-variant text-center">
            No saved visiting cards yet. Design your card above and tap <strong>Save Card</strong>.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {savedCards.map((saved) => (
              <div
                key={saved.id}
                className="p-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold text-[13.5px] truncate">
                    {saved.businessName || saved.contactPerson}
                  </p>
                  <p className="text-[11.5px] text-light-on-surface-variant truncate">
                    {[saved.contactPerson, saved.primaryPhone].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setCard(saved);
                      showToast(`Loaded ${saved.businessName || saved.contactPerson}`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-light-primary text-light-on-primary text-[11.5px] font-semibold"
                  >
                    Open
                  </button>
                  {canDeleteRecords && (
                    <button
                      type="button"
                      onClick={() => deleteVisitingCard(saved.id)}
                      aria-label="Delete saved visiting card"
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-light-error hover:bg-light-error-container/30"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        delete
                      </span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
