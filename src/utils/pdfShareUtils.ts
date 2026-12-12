import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import * as autoTableModule from 'jspdf-autotable';
import type { UserOptions } from 'jspdf-autotable';
import {
  ColumnConfig,
  DeliveryChallanRecord,
  FirmProfile,
  formatBankDetailsParts,
  isPharmacyFirm,
  LedgerEntry,
  LetterPadData,
  PurchaseEntryRecord,
  QuotationRecord,
  SalesInvoiceRecord,
  shouldPrintBankDetails,
} from '../types';
import { numberToIndianWords } from './formatters';
import { triggerBlobDownload } from './exportUtils';
import { adMobController } from '../services/adMobService';

type AutoTableFn = (doc: jsPDF, options: UserOptions) => void;

function runAutoTable(doc: jsPDF, options: UserOptions): void {
  const mod = autoTableModule as unknown as {
    default?: AutoTableFn | { default?: AutoTableFn; autoTable?: AutoTableFn; applyPlugin?: (ctor: unknown) => void };
    autoTable?: AutoTableFn;
    applyPlugin?: (ctor: unknown) => void;
  };

  const candidate =
    typeof mod.default === 'function'
      ? mod.default
      : typeof mod.default?.default === 'function'
        ? mod.default.default
        : typeof mod.default?.autoTable === 'function'
          ? mod.default.autoTable
          : typeof mod.autoTable === 'function'
            ? mod.autoTable
            : null;

  if (candidate) {
    candidate(doc, options);
    return;
  }

  const docWithPlugin = doc as unknown as { autoTable?: (opts: UserOptions) => void };
  if (typeof docWithPlugin.autoTable === 'function') {
    docWithPlugin.autoTable(options);
    return;
  }

  const applyPluginFn =
    typeof mod.applyPlugin === 'function'
      ? mod.applyPlugin
      : typeof mod.default === 'object' && typeof mod.default?.applyPlugin === 'function'
        ? mod.default.applyPlugin
        : null;

  if (applyPluginFn) {
    applyPluginFn(jsPDF);
    const attachedAutoTable = (doc as unknown as { autoTable?: (opts: UserOptions) => void }).autoTable;
    if (typeof attachedAutoTable === 'function') {
      attachedAutoTable.call(doc, options);
      return;
    }
  }

  throw new Error('Unable to initialize PDF table generator');
}

function fmtRs(val: number): string {
  const abs = Math.abs(val);
  const str = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? '-' : ''}Rs. ${str}`;
}

function sanitizeFileName(filename: string, fallbackExt = ''): string {
  const cleaned = filename.replace(/[^\w.-]/g, '_').replace(/_+/g, '_');
  if (fallbackExt && !cleaned.toLowerCase().endsWith(fallbackExt.toLowerCase())) {
    return `${cleaned}${fallbackExt}`;
  }
  return cleaned || `Document${fallbackExt}`;
}

function addFirmHeader(
  doc: jsPDF,
  firm: FirmProfile,
  docTitle: string,
  rightLines: string[],
  showDrugLicence = true,
  showLogo = true,
  accentRgb: [number, number, number] = [0, 21, 57],
  headerLayout?: string,
  digitalInvoiceQrDataUrl?: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pharmacy = isPharmacyFirm(firm);
  const contactLine = [firm.phone, firm.email].filter(Boolean).join('  |  ');
  const regParts = [`GSTIN: ${firm.gstin || 'URP'}`];
  if (pharmacy && showDrugLicence && firm.drugLicence) {
    regParts.push(`DL: ${firm.drugLicence}`);
  }
  if (contactLine) {
    regParts.push(contactLine);
  }
  const customFieldLine = (firm.customFields || [])
    .filter((cf) => Boolean(cf.label?.trim()) && Boolean(cf.value?.trim()))
    .map((cf) => `${cf.label.trim()}: ${cf.value.trim()}`)
    .join('   |   ');

  const logoUrl = showLogo ? firm.logoDataUrl?.trim() || '' : '';
  const hasValidLogo = Boolean(logoUrl && logoUrl.startsWith('data:image/'));
  const logoFmt =
    logoUrl.startsWith('data:image/jpeg') || logoUrl.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';

  const hasDigitalQr = Boolean(
    digitalInvoiceQrDataUrl && digitalInvoiceQrDataUrl.startsWith('data:image/')
  );

  const drawHeaderDigitalQr = (x: number, yPos: number, size: number, darkBorder = true) => {
    if (!hasDigitalQr || !digitalInvoiceQrDataUrl) return;
    try {
      doc.setFillColor(255, 255, 255);
      if (darkBorder) {
        doc.setDrawColor(195, 203, 216);
        doc.setLineWidth(0.25);
        doc.roundedRect(x - 1, yPos - 1, size + 2, size + 5.2, 1.2, 1.2, 'FD');
      } else {
        doc.roundedRect(x - 1, yPos - 1, size + 2, size + 5.2, 1.2, 1.2, 'F');
      }
      doc.addImage(digitalInvoiceQrDataUrl, 'PNG', x, yPos, size, size);
      doc.setTextColor(27, 27, 31);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.2);
      doc.text('Digital Invoice QR', x + size / 2, yPos + size + 3, { align: 'center' });
    } catch {
      // Ignore QR image failure safely
    }
  };

  const drawFirmLogo = (
    boxX: number,
    boxY: number,
    boxSize: number,
    withWhiteTile = false
  ): boolean => {
    if (!hasValidLogo) return false;
    try {
      if (withWhiteTile) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(boxX, boxY, boxSize, boxSize, 1.5, 1.5, 'F');
      }
      const pad = withWhiteTile ? 0.9 : 0.3;
      const inner = Math.max(4, boxSize - pad * 2);
      let drawW = inner;
      let drawH = inner;
      try {
        const props = doc.getImageProperties(logoUrl);
        if (props?.width > 0 && props?.height > 0) {
          const ratio = props.width / props.height;
          if (ratio >= 1) {
            drawW = inner;
            drawH = inner / ratio;
          } else {
            drawH = inner;
            drawW = inner * ratio;
          }
        }
      } catch {
        // Fallback to square fit if image metadata unavailable
      }
      const dx = boxX + (boxSize - drawW) / 2;
      const dy = boxY + (boxSize - drawH) / 2;
      doc.addImage(logoUrl, logoFmt, dx, dy, drawW, drawH);
      return true;
    } catch {
      return false;
    }
  };

  // Centered Crest / Formal Institutional Header
  if (headerLayout === 'centered-crest') {
    if (hasValidLogo) {
      drawFirmLogo(12, 7.5, 16, false);
    }
    if (hasDigitalQr) {
      drawHeaderDigitalQr(pageWidth - 29, 7, 16, true);
    }
    doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(docTitle, pageWidth / 2, 10, { align: 'center' });
    doc.setFontSize(14);
    doc.text(firm.name.toUpperCase(), pageWidth / 2, 16.5, { align: 'center' });

    doc.setTextColor(70, 76, 90);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(firm.address || '', pageWidth / 2, 21.5, { align: 'center' });
    doc.text(regParts.join('   |   '), pageWidth / 2, 26, { align: 'center' });
    let curY = 26;
    if (customFieldLine) {
      curY += 4.3;
      doc.text(customFieldLine, pageWidth / 2, curY, { align: 'center' });
    }
    if ((hasDigitalQr || hasValidLogo) && curY < 28) {
      curY = 28;
    }
    curY += 3.5;
    doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setLineWidth(0.7);
    doc.line(12, curY, pageWidth - 12, curY);
    doc.setLineWidth(0.2);

    doc.setTextColor(27, 27, 31);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(rightLines.join('   |   '), pageWidth / 2, curY + 4.8, { align: 'center' });
    return curY + 8.5;
  }

  // Tally / ERP Boxed Grid Header
  if (headerLayout === 'boxed-grid') {
    const boxH = Math.max(customFieldLine ? 28 : 24, hasDigitalQr ? 31 : 24);
    const splitX = hasDigitalQr ? pageWidth - 90 : pageWidth - 72;
    doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setLineWidth(0.4);
    doc.rect(12, 8, pageWidth - 24, boxH);
    doc.line(splitX, 8, splitX, 8 + boxH);

    // Right title header fill
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(splitX, 8, pageWidth - 12 - splitX, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(docTitle, splitX + (pageWidth - 12 - splitX) / 2, 12.8, { align: 'center' });

    doc.setTextColor(27, 27, 31);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    rightLines.forEach((line, idx) => {
      doc.text(line, splitX + 3, 19.5 + idx * 4.5);
    });
    if (hasDigitalQr) {
      drawHeaderDigitalQr(pageWidth - 30, 17, 15.5, true);
    }

    let tx = 15;
    if (drawFirmLogo(14.5, 10.5, 15, false)) {
      tx = 32;
    }
    doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(firm.name.toUpperCase(), tx, 14);
    doc.setTextColor(55, 62, 74);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.text(firm.address || '', tx, 19);
    doc.text(regParts.join('  |  '), tx, 23.5);
    if (customFieldLine) {
      doc.text(customFieldLine, tx, 28);
    }
    doc.setLineWidth(0.2);
    doc.setTextColor(27, 27, 31);
    return 8 + boxH + 4;
  }

  // Left Accent Stripe / Minimal Split White Header
  if (headerLayout === 'left-stripe' || headerLayout === 'split-minimal' || headerLayout === 'double-border' || headerLayout === 'thermal-compact') {
    const headerH = Math.max(customFieldLine ? 25 : 21, hasDigitalQr ? 25 : 21);
    if (headerLayout === 'left-stripe') {
      doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.rect(12, 8, 2.2, headerH, 'F');
    } else if (headerLayout === 'double-border') {
      doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
      doc.setLineWidth(0.5);
      doc.line(12, 7.5, pageWidth - 12, 7.5);
      doc.line(12, 9, pageWidth - 12, 9);
    }

    let tx = headerLayout === 'left-stripe' ? 17 : 12;
    if (headerLayout !== 'thermal-compact' && drawFirmLogo(tx, 10, 15, false)) {
      tx += 18;
    }

    doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(firm.name.toUpperCase(), tx, 14.5);

    doc.setTextColor(70, 76, 90);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(firm.address || '', tx, 19.5);
    doc.text(regParts.join('  |  '), tx, 24);
    if (customFieldLine) {
      doc.text(customFieldLine, tx, 28.5);
    }

    const rightTextX = hasDigitalQr ? pageWidth - 34 : pageWidth - 12;
    doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(docTitle, rightTextX, 14.5, { align: 'right' });
    doc.setTextColor(55, 62, 74);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    rightLines.forEach((line, idx) => {
      doc.text(line, rightTextX, 19.5 + idx * 4.3, { align: 'right' });
    });
    if (hasDigitalQr) {
      drawHeaderDigitalQr(pageWidth - 29, 11, 16, true);
    }

    const bottomLineY = 10 + headerH;
    doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setLineWidth(headerLayout === 'double-border' ? 0.5 : 0.3);
    doc.line(12, bottomLineY, pageWidth - 12, bottomLineY);
    if (headerLayout === 'double-border') {
      doc.line(12, bottomLineY + 1.4, pageWidth - 12, bottomLineY + 1.4);
    }
    doc.setLineWidth(0.2);
    doc.setTextColor(27, 27, 31);
    return bottomLineY + 5;
  }

  // Default: Solid Banner Header ('banner-solid', 'corner-badge')
  const bannerHeight = Math.max(customFieldLine ? 31 : 27, hasDigitalQr ? 30 : 27);
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(0, 0, pageWidth, bannerHeight, 'F');

  let textX = 12;
  if (drawFirmLogo(12, 4.5, 18, true)) {
    textX = 33.5;
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(firm.name.toUpperCase(), textX, 9.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(firm.address || '', textX, 15);
  doc.text(regParts.join('   |   '), textX, 20.5);
  if (customFieldLine) {
    doc.setFontSize(7.8);
    doc.text(customFieldLine, textX, 25.5);
  }

  // Right document badge & metadata
  const bannerRightX = hasDigitalQr ? pageWidth - 34 : pageWidth - 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(docTitle, bannerRightX, 9.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  rightLines.forEach((line, idx) => {
    doc.text(line, bannerRightX, 15 + idx * 4.4, { align: 'right' });
  });

  if (hasDigitalQr) {
    drawHeaderDigitalQr(pageWidth - 29, 4.5, 16.5, false);
  }

  doc.setTextColor(27, 27, 31);
  return bannerHeight + 6;
}

export function generateInvoicePDFBlob(
  firm: FirmProfile,
  inv: SalesInvoiceRecord,
  customColumns?: ColumnConfig[],
  options?: {
    showBank?: boolean;
    showSignatory?: boolean;
    showDrugLicence?: boolean;
    showLogo?: boolean;
    showPaymentQr?: boolean;
    showDigitalInvoiceQr?: boolean;
    digitalInvoiceQrDataUrl?: string;
    showTermsAndConditions?: boolean;
    accentRgb?: [number, number, number];
    tableStyle?: string;
    headerLayout?: string;
    frameStyle?: string;
  }
): Blob {
  const pharmacy = isPharmacyFirm(firm);
  const showDl = options?.showDrugLicence !== false;
  const showLogo = options?.showLogo !== false;
  const accentRgb: [number, number, number] = options?.accentRgb || [0, 21, 57];
  const effectiveShowDigitalQr =
    options?.showDigitalInvoiceQr ?? inv.showDigitalInvoiceQr ?? Boolean(firm.defaultShowDigitalInvoiceQr);
  const effectiveDigitalQrUrl =
    effectiveShowDigitalQr && options?.digitalInvoiceQrDataUrl?.startsWith('data:image/')
      ? options.digitalInvoiceQrDataUrl
      : undefined;
  const effectiveShowPaymentQr =
    options?.showPaymentQr ?? inv.showPaymentQr ?? Boolean(firm.defaultShowPaymentQr);
  const effectiveShowTerms =
    options?.showTermsAndConditions ?? inv.showTermsAndConditions ?? Boolean(firm.defaultShowTermsOnInvoice);
  const visibleCustomCols = (customColumns || []).filter((c) => c.visible && c.isCustom);
  const showBatchExp =
    pharmacy || inv.items.some((item) => Boolean(item.batchNo?.trim() || item.expiry?.trim()));
  const hasSplDisc =
    inv.items.some((item) => (item.splDiscPercent || 0) > 0) || (inv.splDiscountAmt || 0) > 0;

  const headers: string[] = [
    '#',
    pharmacy ? 'Medicine Name' : 'Product Name',
    ...(showBatchExp ? ['Batch', 'Exp'] : []),
    'HSN',
    'Qty',
    'MRP',
    'Rate',
    'Disc%',
    ...(hasSplDisc ? ['Spl%'] : []),
    'GST%',
    'GST Amt',
    'Gross Amt',
    ...visibleCustomCols.map((c) => c.label),
  ];

  const landscape = headers.length >= 13;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Optional structural page frame
  if (options?.frameStyle === 'double-frame') {
    doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.setLineWidth(0.6);
    doc.rect(5, 5, pageWidth - 10, pageHeight - 10);
    doc.setLineWidth(0.25);
    doc.rect(6.8, 6.8, pageWidth - 13.6, pageHeight - 13.6);
  } else if (options?.frameStyle === 'left-accent-bar') {
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(0, 0, 3.5, pageHeight, 'F');
  }

  let y = addFirmHeader(
    doc,
    firm,
    'TAX INVOICE',
    [`Invoice No: ${inv.invoiceNo}`, `Date: ${inv.date}  |  ${inv.fy || firm.fy}`],
    showDl,
    showLogo,
    accentRgb,
    options?.headerLayout,
    effectiveDigitalQrUrl
  );

  // Buyer & Tax Mode block
  const buyerContacts = [inv.customerPhone, inv.customerEmail].filter(Boolean).join('  |  ');
  const prescriberText = inv.prescriber?.trim() || '';
  const showPrescriber = Boolean(prescriberText);
  const boxHeight = buyerContacts && showPrescriber ? 24 : buyerContacts || showPrescriber ? 20 : 16;

  doc.setDrawColor(200, 206, 218);
  doc.setFillColor(246, 248, 252);
  doc.roundedRect(12, y, pageWidth - 24, boxHeight, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Billed To: ${inv.customerName}`, 15, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  const buyerRegParts = [`GSTIN: ${inv.customerGstin || 'URP'}`];
  if (pharmacy && showDl && inv.customerDl) {
    buyerRegParts.push(`DL: ${inv.customerDl}`);
  }
  doc.text(buyerRegParts.join('   |   '), 15, y + 11);

  let leftSubY = y + 15.8;
  if (buyerContacts) {
    doc.text(`Contact: ${buyerContacts}`, 15, leftSubY);
    leftSubY += 4.5;
  }
  if (showPrescriber) {
    doc.text(`Prescribed By: ${prescriberText}`, 15, leftSubY);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`Payment: ${inv.paymentMode}`, pageWidth - 15, y + 5.8, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(
    inv.supplyType === 'inter' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)',
    pageWidth - 15,
    y + 11,
    { align: 'right' }
  );
  doc.text(
    inv.taxMode === 'incl' ? 'Tax Mode: Including GST' : 'Tax Mode: Excluding GST',
    pageWidth - 15,
    y + 15.8,
    { align: 'right' }
  );

  y += boxHeight + 4;

  // Optional Remarks / Order Reference strip (printed ONLY when at least one field is filled)
  const orderRefParts: string[] = [];
  if (inv.orderNo?.trim()) orderRefParts.push(`Order No: ${inv.orderNo.trim()}`);
  if (inv.orderDate?.trim()) orderRefParts.push(`Order Date: ${inv.orderDate.trim()}`);
  if (inv.remarks?.trim()) orderRefParts.push(`Remarks: ${inv.remarks.trim()}`);
  if (orderRefParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const refLines = doc.splitTextToSize(orderRefParts.join('   |   '), pageWidth - 30) as string[];
    const stripHeight = Math.max(7.5, refLines.length * 4 + 3.5);
    doc.setDrawColor(215, 222, 234);
    doc.setFillColor(250, 251, 254);
    doc.roundedRect(12, y, pageWidth - 24, stripHeight, 1.5, 1.5, 'FD');
    doc.setTextColor(45, 52, 68);
    doc.text(refLines, 15, y + 4.8);
    doc.setTextColor(27, 27, 31);
    y += stripHeight + 3.5;
  } else {
    y += 1;
  }

  // Line Items Table with sequential discounts + live GST Amt & Gross Amt
  const tableRows = inv.items.map((item, idx) => {
    const base = item.qty * item.rate;
    const genPct = Math.max(0, item.genDiscPercent || 0);
    const afterGen = base * (1 - genPct / 100);
    const splPct = Math.max(0, item.splDiscPercent || 0);
    const afterDisc = splPct > 0 ? afterGen * (1 - splPct / 100) : afterGen;
    const taxable =
      inv.taxMode === 'incl' ? afterDisc / (1 + (item.gstPercent || 0) / 100) : afterDisc;
    const gstAmt =
      inv.taxMode === 'incl' ? afterDisc - taxable : afterDisc * ((item.gstPercent || 0) / 100);
    const grossAmt = inv.taxMode === 'incl' ? afterDisc : afterDisc + gstAmt;

    const scheduleSuffix =
      pharmacy && item.schedule && item.schedule !== 'None'
        ? ` [${item.schedule === 'OTC' ? 'OTC' : `Sch ${item.schedule}`}]`
        : '';

    return [
      String(idx + 1),
      `${item.medicineName}${scheduleSuffix}`,
      ...(showBatchExp ? [item.batchNo || '-', item.expiry || '-'] : []),
      item.hsn || '-',
      item.freeQty > 0 ? `${item.qty}+${item.freeQty}` : String(item.qty),
      item.mrp.toFixed(2),
      item.rate.toFixed(2),
      genPct > 0 ? `${genPct}%` : '-',
      ...(hasSplDisc ? [splPct > 0 ? `${splPct}%` : '-'] : []),
      `${item.gstPercent}%`,
      gstAmt.toFixed(2),
      grossAmt.toFixed(2),
      ...visibleCustomCols.map((c) => item.customValues?.[c.id] || '-'),
    ];
  });

  const qtyIdx = showBatchExp ? 5 : 3;
  const splOffset = hasSplDisc ? 1 : 0;
  const colStyles: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number; fontStyle?: 'normal' | 'bold' }> = {
    0: { cellWidth: 7 },
    [qtyIdx]: { halign: 'right' },
    [qtyIdx + 1]: { halign: 'right' },
    [qtyIdx + 2]: { halign: 'right' },
    [qtyIdx + 3]: { halign: 'right' },
    ...(hasSplDisc ? { [qtyIdx + 4]: { halign: 'right' } } : {}),
    [qtyIdx + 4 + splOffset]: { halign: 'right' },
    [qtyIdx + 5 + splOffset]: { halign: 'right' },
    [qtyIdx + 6 + splOffset]: { halign: 'right', fontStyle: 'bold' },
  };

  const autoTableTheme =
    options?.tableStyle === 'striped-zebra'
      ? 'striped'
      : options?.tableStyle === 'minimal-lines' || options?.tableStyle === 'ruled-ledger'
        ? 'plain'
        : 'grid';

  runAutoTable(doc, {
    startY: y,
    head: [headers],
    body: tableRows,
    margin: { left: 12, right: 12 },
    theme: autoTableTheme,
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5, textColor: [27, 27, 31] },
    columnStyles: colStyles,
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 6;

  // Amount in words + Conditional Bank Details + Totals box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Amount in Words:', 12, finalY);
  doc.setFont('helvetica', 'normal');
  const wordsLines = doc.splitTextToSize(numberToIndianWords(inv.grandTotal), 105) as string[];
  doc.text(wordsLines, 12, finalY + 5);

  let leftFooterY = finalY + 5 + wordsLines.length * 4.2 + 2;
  const printBank = shouldPrintBankDetails(firm, options?.showBank);
  const bankParts = printBank ? formatBankDetailsParts(firm) : [];
  if (printBank && bankParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(0, 21, 57);
    const bankLines = doc.splitTextToSize(bankParts.join('  |  '), 105) as string[];
    doc.text(bankLines, 12, leftFooterY);
    leftFooterY += bankLines.length * 4.2 + 1.5;
  }

  if (firm.jurisdiction?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 95, 110);
    doc.text(firm.jurisdiction.trim(), 12, leftFooterY);
    leftFooterY += 5;
    doc.setTextColor(27, 27, 31);
  }

  // Optional Payment QR Code in Footer (100% independent of Bank Details)
  const paymentQrUrl = firm.paymentQrDataUrl?.trim() || '';
  if (effectiveShowPaymentQr && paymentQrUrl.startsWith('data:image/')) {
    try {
      if (leftFooterY + 34 > pageHeight - 10) {
        doc.addPage();
        leftFooterY = 16;
      }
      const qrFmt =
        paymentQrUrl.startsWith('data:image/jpeg') || paymentQrUrl.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(27, 27, 31);
      doc.text('Scan & Pay using this QR Code here', 12, leftFooterY + 2);
      doc.setDrawColor(195, 203, 216);
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(12, leftFooterY + 4, 26, 26, 1.5, 1.5, 'FD');
      doc.addImage(paymentQrUrl, qrFmt, 13, leftFooterY + 5, 24, 24);
      leftFooterY += 33;
    } catch {
      // Ignore unsupported QR image format safely
    }
  }

  const summaryX = pageWidth - 78;
  const rows: Array<[string, string]> = [];
  if ((inv.genDiscountAmt || 0) > 0) {
    rows.push(['General Disc', `-${fmtRs(inv.genDiscountAmt)}`]);
  }
  if ((inv.splDiscountAmt || 0) > 0) {
    rows.push(['Special Disc', `-${fmtRs(inv.splDiscountAmt)}`]);
  }
  rows.push(
    ['Taxable Value', fmtRs(inv.taxableValue)],
    inv.supplyType === 'inter'
      ? ['IGST', fmtRs(inv.igstAmt)]
      : ['CGST + SGST', fmtRs(inv.cgstAmt + inv.sgstAmt)]
  );
  if ((inv.freightCharges || 0) > 0) {
    rows.push(['Freight / Transport', fmtRs(inv.freightCharges || 0)]);
    if (inv.freightGstEnabled && (inv.freightGstAmt || 0) > 0) {
      rows.push([`Freight GST (${inv.freightGstPercent || 0}%)`, fmtRs(inv.freightGstAmt || 0)]);
    }
  }
  rows.push(['Round Off', `${inv.roundOff >= 0 ? '+' : ''}${inv.roundOff.toFixed(2)}`]);
  let sy = finalY;
  doc.setFontSize(8.5);
  rows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(k, summaryX, sy);
    doc.text(v, pageWidth - 12, sy, { align: 'right' });
    sy += 5;
  });

  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(summaryX - 2, sy - 1, 68, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('GRAND TOTAL', summaryX, sy + 4.5);
  doc.text(fmtRs(inv.grandTotal), pageWidth - 14, sy + 4.5, { align: 'right' });

  let rightEndY = sy + 10;
  if (options?.showSignatory !== false) {
    doc.setTextColor(27, 27, 31);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`For ${firm.name}`, pageWidth - 12, sy + 18, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text('Authorized Signatory', pageWidth - 12, sy + 23, { align: 'right' });
    rightEndY = sy + 27;
  }

  // Optional Terms & Conditions in Footer
  const termsText = effectiveShowTerms ? firm.termsAndConditions?.trim() || '' : '';
  if (termsText) {
    let termsY = Math.max(leftFooterY, rightEndY) + 2;
    const rawLines = termsText.split(/\r?\n/);
    const wrappedTerms: string[] = [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    rawLines.forEach((line) => {
      const chunks = doc.splitTextToSize(line.trim() || ' ', pageWidth - 26) as string[];
      wrappedTerms.push(...chunks);
    });
    const neededH = 8 + wrappedTerms.length * 3.8;
    if (termsY + neededH > pageHeight - 10) {
      doc.addPage();
      termsY = 16;
    }
    doc.setDrawColor(215, 222, 234);
    doc.line(12, termsY, pageWidth - 12, termsY);
    doc.setTextColor(27, 27, 31);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Terms & Conditions:', 12, termsY + 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(60, 66, 78);
    wrappedTerms.forEach((tLine, idx) => {
      doc.text(tLine, 12, termsY + 9 + idx * 3.8);
    });
    doc.setTextColor(27, 27, 31);
  }

  return doc.output('blob');
}

export function generatePurchasePDFBlob(
  firm: FirmProfile,
  purchase: PurchaseEntryRecord
): Blob {
  const pharmacy = isPharmacyFirm(firm);
  const taxMode = purchase.taxMode || 'excl';
  const showBatchExp =
    pharmacy || purchase.items.some((it) => Boolean(it.batchNo?.trim() || it.expiry?.trim()));
  const showSchedule =
    pharmacy && purchase.items.some((it) => Boolean(it.schedule && it.schedule !== 'None'));
  const hasGenDisc =
    purchase.items.some((it) => (it.discountPercent || 0) > 0) || (purchase.genDiscountAmt || 0) > 0;
  const hasSplDisc =
    purchase.items.some((it) => (it.specialDiscPercent || 0) > 0) || (purchase.splDiscountAmt || 0) > 0;

  const headers: string[] = [
    '#',
    pharmacy ? 'Medicine Name' : 'Product Name',
    'Pack',
    ...(showBatchExp ? ['Batch', 'Exp'] : []),
    ...(showSchedule ? ['Sch'] : []),
    'HSN',
    'Pur Rate',
    'Qty',
    'Free',
    ...(hasGenDisc ? ['Disc%'] : []),
    ...(hasSplDisc ? ['Spl%'] : []),
    'GST%',
    'GST Amt',
    'Total Value',
  ];

  const landscape = headers.length >= 11;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, firm, 'PURCHASE ENTRY / BILL', [
    `Purchase No: ${purchase.purchaseNo}`,
    `Supplier Inv: ${purchase.supplierInvNo || '-'}`,
    `Date: ${purchase.date}  |  ${purchase.fy || firm.fy}`,
  ]);

  // Supplier info box
  doc.setDrawColor(200, 206, 218);
  doc.setFillColor(246, 248, 252);
  doc.roundedRect(12, y, pageWidth - 24, 17, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Supplier: ${purchase.supplierName}`, 15, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  const supRegParts = [`GSTIN: ${purchase.supplierGstin || 'URP'}`];
  if (pharmacy && purchase.supplierDl) {
    supRegParts.push(`DL: ${purchase.supplierDl}`);
  }
  doc.text(supRegParts.join('   |   '), 15, y + 11.8);

  doc.setFont('helvetica', 'bold');
  doc.text(
    `Tax Mode: ${taxMode === 'incl' ? 'Including GST' : 'Excluding GST'}`,
    pageWidth - 15,
    y + 6,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Total Lines: ${purchase.items.length}`,
    pageWidth - 15,
    y + 11.8,
    { align: 'right' }
  );

  y += 20;

  const purchaseRefParts: string[] = [];
  if (purchase.orderNo?.trim()) purchaseRefParts.push(`Order No: ${purchase.orderNo.trim()}`);
  if (purchase.orderDate?.trim()) purchaseRefParts.push(`Order Date: ${purchase.orderDate.trim()}`);
  if (purchase.remarks?.trim()) purchaseRefParts.push(`Remarks: ${purchase.remarks.trim()}`);
  if (purchaseRefParts.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const refLines = doc.splitTextToSize(purchaseRefParts.join('   |   '), pageWidth - 30) as string[];
    const stripHeight = Math.max(7.5, refLines.length * 4 + 3.5);
    doc.setDrawColor(215, 222, 234);
    doc.setFillColor(250, 251, 254);
    doc.roundedRect(12, y, pageWidth - 24, stripHeight, 1.5, 1.5, 'FD');
    doc.setTextColor(45, 52, 68);
    doc.text(refLines, 15, y + 4.8);
    doc.setTextColor(27, 27, 31);
    y += stripHeight + 3.5;
  } else {
    y += 2;
  }

  let computedGenDisc = 0;
  let computedSplDisc = 0;
  let computedTaxable = 0;
  let computedGst = 0;

  const bodyRows = purchase.items.map((item, idx) => {
    const grossBase = item.qty * item.purRate;
    const genPct = Math.max(0, item.discountPercent || 0);
    const gDisc = grossBase * (genPct / 100);
    const afterGen = grossBase - gDisc;
    const splPct = Math.max(0, item.specialDiscPercent || 0);
    const sDisc = splPct > 0 ? afterGen * (splPct / 100) : 0;
    const lineBase = afterGen - sDisc;
    const taxable =
      taxMode === 'incl' ? lineBase / (1 + (item.gstPercent || 0) / 100) : lineBase;
    const gstAmt =
      taxMode === 'incl' ? lineBase - taxable : lineBase * ((item.gstPercent || 0) / 100);
    const totalVal = taxMode === 'incl' ? lineBase : lineBase + gstAmt;

    computedGenDisc += gDisc;
    computedSplDisc += sDisc;
    computedTaxable += taxable;
    computedGst += gstAmt;

    return [
      String(idx + 1),
      item.medicineName,
      item.pack || '-',
      ...(showBatchExp ? [item.batchNo || '-', item.expiry || '-'] : []),
      ...(showSchedule ? [item.schedule && item.schedule !== 'None' ? item.schedule : '-'] : []),
      item.hsn || '-',
      item.purRate.toFixed(2),
      String(item.qty),
      String(item.freeQty || 0),
      ...(hasGenDisc ? [genPct > 0 ? `${genPct}%` : '-'] : []),
      ...(hasSplDisc ? [splPct > 0 ? `${splPct}%` : '-'] : []),
      `${item.gstPercent}%`,
      gstAmt.toFixed(2),
      totalVal.toFixed(2),
    ];
  });

  const rateIdx = 3 + (showBatchExp ? 2 : 0) + (showSchedule ? 1 : 0) + 1;
  const discOffset = (hasGenDisc ? 1 : 0) + (hasSplDisc ? 1 : 0);
  const purColStyles: Record<number, { halign?: 'left' | 'center' | 'right'; cellWidth?: number; fontStyle?: 'normal' | 'bold' }> = {
    0: { cellWidth: 7 },
    [rateIdx]: { halign: 'right' },
    [rateIdx + 1]: { halign: 'right' },
    [rateIdx + 2]: { halign: 'right' },
    [rateIdx + 3 + discOffset]: { halign: 'right' },
    [rateIdx + 4 + discOffset]: { halign: 'right' },
    [rateIdx + 5 + discOffset]: { halign: 'right', fontStyle: 'bold' },
  };
  if (hasGenDisc) purColStyles[rateIdx + 3] = { halign: 'right' };
  if (hasSplDisc) purColStyles[rateIdx + 3 + (hasGenDisc ? 1 : 0)] = { halign: 'right' };

  runAutoTable(doc, {
    startY: y,
    head: [headers],
    body: bodyRows,
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 7.6 },
    bodyStyles: { fontSize: 7.6, textColor: [27, 27, 31] },
    columnStyles: purColStyles,
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 6;
  const genDiscVal = purchase.genDiscountAmt ?? computedGenDisc;
  const splDiscVal = purchase.splDiscountAmt ?? computedSplDisc;
  const taxableVal = purchase.taxableValue ?? computedTaxable;
  const gstInputVal = purchase.gstInput ?? computedGst;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Amount in Words:', 12, finalY);
  doc.setFont('helvetica', 'normal');
  doc.text(numberToIndianWords(purchase.netTotal), 12, finalY + 5, { maxWidth: 115 });

  const summaryX = pageWidth - 78;
  const sumRows: Array<[string, string]> = [];
  if (genDiscVal > 0) {
    sumRows.push(['General Disc', `-${fmtRs(genDiscVal)}`]);
  }
  if (splDiscVal > 0) {
    sumRows.push(['Special Disc', `-${fmtRs(splDiscVal)}`]);
  }
  sumRows.push(
    ['Taxable Value', fmtRs(taxableVal)],
    ['Input GST (ITC)', fmtRs(gstInputVal)]
  );
  let sy = finalY;
  doc.setFontSize(8.5);
  sumRows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(k, summaryX, sy);
    doc.text(v, pageWidth - 12, sy, { align: 'right' });
    sy += 5;
  });

  doc.setFillColor(0, 106, 105);
  doc.rect(summaryX - 2, sy - 1, 68, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('NET PURCHASE', summaryX, sy + 4.5);
  doc.text(fmtRs(purchase.netTotal), pageWidth - 14, sy + 4.5, { align: 'right' });

  doc.setTextColor(27, 27, 31);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`For ${firm.name}`, pageWidth - 12, sy + 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageWidth - 12, sy + 23, { align: 'right' });

  return doc.output('blob');
}

export function generateLedgerPDFBlob(opts: {
  firm: FirmProfile;
  partyType: 'customer' | 'supplier';
  partyName: string;
  partyGstin?: string;
  partyPhone?: string;
  partyEmail?: string;
  openingBalance: number;
  currentBalance: number;
  entries: LedgerEntry[];
}): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const title = opts.partyType === 'customer' ? 'CUSTOMER LEDGER STATEMENT' : 'SUPPLIER LEDGER STATEMENT';

  let y = addFirmHeader(doc, opts.firm, title, [
    `Generated: ${new Date().toLocaleDateString('en-IN')}`,
    `${opts.firm.fy}`,
  ]);

  const contact = [opts.partyPhone, opts.partyEmail].filter(Boolean).join('  |  ');
  doc.setFillColor(246, 248, 252);
  doc.setDrawColor(200, 206, 218);
  doc.roundedRect(12, y, pageWidth - 24, contact ? 19 : 15, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Party Account: ${opts.partyName}`, 15, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.3);
  doc.text(`GSTIN: ${opts.partyGstin || 'URP'}`, 15, y + 11);
  if (contact) {
    doc.text(`Contact: ${contact}`, 15, y + 15.8);
  }

  const drCrLabel = opts.partyType === 'customer' ? 'Dr (Receivable)' : 'Cr (Payable)';
  doc.setFont('helvetica', 'bold');
  doc.text(`Closing Balance: ${fmtRs(opts.currentBalance)} ${drCrLabel}`, pageWidth - 15, y + 5.8, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.text(`Opening Balance: ${fmtRs(opts.openingBalance)}`, pageWidth - 15, y + 11, {
    align: 'right',
  });

  y += (contact ? 19 : 15) + 5;

  runAutoTable(doc, {
    startY: y,
    head: [['Date', 'Ref No', 'Particulars', 'Type', 'Amount (Rs.)', 'Running Balance']],
    body:
      opts.entries.length > 0
        ? opts.entries.map((e) => [
            e.date,
            e.refNo,
            e.particulars,
            e.drCr,
            e.amount.toFixed(2),
            e.balanceAfter.toFixed(2),
          ])
        : [['-', '-', 'No ledger transactions recorded yet', '-', '0.00', opts.openingBalance.toFixed(2)]],
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [27, 27, 31] },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  return doc.output('blob');
}

export function generateQuotationPDFBlob(
  firm: FirmProfile,
  quote: QuotationRecord,
  options?: {
    showLogo?: boolean;
    showDrugLicence?: boolean;
    showTermsAndConditions?: boolean;
    accentRgb?: [number, number, number];
  }
): Blob {
  const pharmacy = isPharmacyFirm(firm);
  const accentRgb: [number, number, number] = options?.accentRgb || [0, 21, 57];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = addFirmHeader(
    doc,
    firm,
    'QUOTATION / ESTIMATE',
    [`Quote No: ${quote.quoteNo}`, `Valid Till: ${quote.validTill}`],
    options?.showDrugLicence !== false,
    options?.showLogo !== false,
    accentRgb
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Prepared For: ${quote.customerName}`, 12, y + 4);
  y += 10;

  runAutoTable(doc, {
    startY: y,
    head: [['#', pharmacy ? 'Medicine Name' : 'Product Name', 'Pack', 'Qty', 'Rate', 'Disc%', 'Est. Total']],
    body: quote.items.map((it, i) => [
      String(i + 1),
      it.name,
      it.pack || '-',
      String(it.qty),
      it.rate.toFixed(2),
      `${it.discPercent}%`,
      it.total.toFixed(2),
    ]),
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Estimated Total: ${fmtRs(quote.totalAmount)}`, pageWidth - 12, finalY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Note: Proforma quotation only (does not deduct inventory until converted to Tax Invoice).', 12, finalY + 8);

  const effectiveShowTerms =
    options?.showTermsAndConditions ??
    quote.showTermsAndConditions ??
    Boolean(firm.defaultShowTermsOnQuotation);
  const termsText = effectiveShowTerms ? firm.termsAndConditions?.trim() || '' : '';
  if (termsText) {
    let termsY = finalY + 14;
    const rawLines = termsText.split(/\r?\n/);
    const wrappedTerms: string[] = [];
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    rawLines.forEach((line) => {
      const chunks = doc.splitTextToSize(line.trim() || ' ', pageWidth - 26) as string[];
      wrappedTerms.push(...chunks);
    });
    const neededH = 9 + wrappedTerms.length * 4;
    if (termsY + neededH > pageHeight - 10) {
      doc.addPage();
      termsY = 16;
    }
    doc.setDrawColor(215, 222, 234);
    doc.line(12, termsY, pageWidth - 12, termsY);
    doc.setTextColor(27, 27, 31);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('Terms & Conditions:', 12, termsY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(60, 66, 78);
    wrappedTerms.forEach((tLine, idx) => {
      doc.text(tLine, 12, termsY + 9.5 + idx * 4);
    });
    doc.setTextColor(27, 27, 31);
  }

  return doc.output('blob');
}

export function generateChallanPDFBlob(
  firm: FirmProfile,
  challan: DeliveryChallanRecord,
  options?: { showLogo?: boolean; showDrugLicence?: boolean; accentRgb?: [number, number, number] }
): Blob {
  const pharmacy = isPharmacyFirm(firm);
  const accentRgb: [number, number, number] = options?.accentRgb || [0, 21, 57];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(
    doc,
    firm,
    'DELIVERY CHALLAN',
    [`Challan No: ${challan.challanNo}`, `Date: ${challan.date}  |  Status: ${challan.status}`],
    options?.showDrugLicence !== false,
    options?.showLogo !== false,
    accentRgb
  );

  doc.setFillColor(246, 248, 252);
  doc.setDrawColor(200, 206, 218);
  doc.roundedRect(12, y, pageWidth - 24, 14, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`Receiver: ${challan.receiverName}`, 15, y + 5.5);
  doc.text(`Vehicle / Transport: ${challan.vehicleNo}`, pageWidth - 15, y + 5.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    challan.sourceInvoiceNo ? `Linked Tax Invoice: ${challan.sourceInvoiceNo}` : 'Goods Dispatch Challan',
    15,
    y + 11
  );
  y += 19;

  const showBatch = pharmacy || challan.items.some((it) => Boolean(it.batchNo?.trim()));
  runAutoTable(doc, {
    startY: y,
    head: [
      [
        '#',
        pharmacy ? 'Medicine Name' : 'Product Name',
        ...(showBatch ? ['Batch No'] : []),
        'Pack',
        'Dispatch Qty',
        'Status',
      ],
    ],
    body: challan.items.map((it, i) => [
      String(i + 1),
      it.name,
      ...(showBatch ? [it.batchNo || '-'] : []),
      it.pack || '-',
      String(it.qty),
      challan.status === 'Delivered' ? 'Delivered' : it.status,
    ]),
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { [showBatch ? 4 : 3]: { halign: 'right', fontStyle: 'bold' } },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 14;
  doc.setFontSize(9);
  doc.text('Receiver Signature', 12, finalY);
  doc.text(`For ${firm.name} (Authorized Signatory)`, pageWidth - 12, finalY, { align: 'right' });
  return doc.output('blob');
}

export function generateLetterPadPDFBlob(firm: FirmProfile, letter: LetterPadData): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, firm, 'OFFICIAL LETTERHEAD', [`Date: ${letter.date}`]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`To / Subject: ${letter.toSubject}`, 14, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const splitBody = doc.splitTextToSize(letter.body || '', pageWidth - 28);
  doc.text(splitBody, 14, y + 16);

  const sigY = Math.min(265, y + 26 + splitBody.length * 5.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`For ${firm.name}`, pageWidth - 14, sigY, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Authorized Signatory', pageWidth - 14, sigY + 6, { align: 'right' });

  return doc.output('blob');
}

export function generateReportPDFBlob(opts: {
  title: string;
  firm: FirmProfile;
  periodLabel: string;
  summaryPairs?: Array<{ label: string; value: string }>;
  headers: string[];
  rows: Array<Array<string | number>>;
}): Blob {
  const landscape = opts.headers.length >= 7;
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, opts.firm, opts.title.toUpperCase(), [
    opts.periodLabel,
    `Generated: ${new Date().toLocaleDateString('en-IN')}`,
  ]);

  if (opts.summaryPairs && opts.summaryPairs.length > 0) {
    const colW = (pageWidth - 24) / opts.summaryPairs.length;
    opts.summaryPairs.forEach((sp, idx) => {
      const x = 12 + idx * colW;
      doc.setFillColor(242, 245, 250);
      doc.setDrawColor(205, 212, 224);
      doc.roundedRect(x, y, colW - 2, 13, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(90, 95, 110);
      doc.text(sp.label, x + 3, y + 4.8);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(0, 21, 57);
      doc.text(sp.value, x + 3, y + 10.5);
    });
    doc.setTextColor(27, 27, 31);
    y += 17;
  }

  runAutoTable(doc, {
    startY: y,
    head: [opts.headers],
    body: opts.rows.length > 0 ? opts.rows.map((r) => r.map((c) => String(c ?? ''))) : [['No records for selected period']],
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: [27, 27, 31] },
  });

  return doc.output('blob');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to encode file for sharing'));
    reader.readAsDataURL(blob);
  });
}

async function writeBlobToNativeFile(safeName: string, blob: Blob, preferDocuments: boolean): Promise<string> {
  const base64Data = await blobToBase64(blob);
  const dirs = preferDocuments
    ? [Directory.Documents, Directory.Cache]
    : [Directory.Cache, Directory.Documents];

  for (const directory of dirs) {
    try {
      const written = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory,
      });
      if (written?.uri) return written.uri;
    } catch {
      // try next directory
    }
  }
  throw new Error('Could not write file to device storage');
}

export async function downloadPDFBlob(filename: string, blob: Blob): Promise<void> {
  const safeName = sanitizeFileName(filename, '.pdf');

  if (Capacitor.isNativePlatform()) {
    try {
      const uri = await writeBlobToNativeFile(safeName, blob, true);
      try {
        await Share.share({
          title: safeName,
          files: [uri],
          dialogTitle: 'Save or Open PDF',
        });
      } catch {
        await Share.share({
          title: safeName,
          url: uri,
          dialogTitle: 'Save or Open PDF',
        });
      }
      adMobController.recordAdActivity('pdf-download');
      return;
    } catch {
      // Fallback to web blob download if native plugins unavailable
    }
  }

  triggerBlobDownload(safeName, blob);
  adMobController.recordAdActivity('pdf-download');
}

export async function shareFileNatively(
  filename: string,
  blob: Blob,
  title: string,
  text: string
): Promise<'shared' | 'downloaded'> {
  const safeName = sanitizeFileName(filename, blob.type === 'application/pdf' ? '.pdf' : '');

  // 1. Native Android / iOS via Capacitor Filesystem + Share sheet (WhatsApp, Email, etc.)
  if (Capacitor.isNativePlatform()) {
    try {
      const uri = await writeBlobToNativeFile(safeName, blob, false);
      try {
        await Share.share({
          title,
          text,
          files: [uri],
          dialogTitle: title,
        });
        adMobController.recordAdActivity('native-share');
        return 'shared';
      } catch {
        await Share.share({
          title,
          text,
          url: uri,
          dialogTitle: title,
        });
        adMobController.recordAdActivity('native-share');
        return 'shared';
      }
    } catch {
      // Fallback below if user cancelled or plugin failed
    }
  }

  // 2. Modern Web Share API Level 2 with File attachment (Android Chrome / Mobile Safari)
  try {
    const file = new File([blob], safeName, { type: blob.type || 'application/pdf' });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      await nav.share({ title, text, files: [file] });
      adMobController.recordAdActivity('web-share');
      return 'shared';
    }
  } catch (err: unknown) {
    // If user intentionally dismissed share sheet, do not force download
    if (err instanceof Error && err.name === 'AbortError') {
      return 'shared';
    }
  }

  // 3. Universal fallback: download the actual PDF/Excel file directly so user can attach to WhatsApp/Email
  triggerBlobDownload(safeName, blob);
  adMobController.recordAdActivity('file-export');
  return 'downloaded';
}
