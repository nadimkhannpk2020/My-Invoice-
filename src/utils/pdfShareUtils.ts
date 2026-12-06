import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DeliveryChallanRecord,
  FirmProfile,
  LetterPadData,
  QuotationRecord,
  SalesInvoiceRecord,
} from '../types';
import { numberToIndianWords } from './formatters';
import { triggerBlobDownload } from './exportUtils';

function fmtRs(val: number): string {
  const abs = Math.abs(val);
  const str = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? '-' : ''}Rs. ${str}`;
}

function addFirmHeader(doc: jsPDF, firm: FirmProfile, docTitle: string, rightLines: string[]): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(0, 21, 57); // #001539 Deep Royal Navy
  doc.rect(0, 0, pageWidth, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(firm.name.toUpperCase(), 12, 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const contactLine = [firm.phone, firm.email].filter(Boolean).join('  |  ');
  doc.text(firm.address || '', 12, 15.5);
  doc.text(
    `GSTIN: ${firm.gstin || 'URP'}   |   DL: ${firm.drugLicence || 'N/A'}${contactLine ? `   |   ${contactLine}` : ''}`,
    12,
    20.5
  );

  // Right document badge & metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(docTitle, pageWidth - 12, 10, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  rightLines.forEach((line, idx) => {
    doc.text(line, pageWidth - 12, 15.5 + idx * 4.5, { align: 'right' });
  });

  doc.setTextColor(27, 27, 31);
  return 32;
}

export function generateInvoicePDFBlob(firm: FirmProfile, inv: SalesInvoiceRecord): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, firm, 'TAX INVOICE', [
    `Invoice No: ${inv.invoiceNo}`,
    `Date: ${inv.date}  |  ${inv.fy || firm.fy}`,
  ]);

  // Buyer & Tax Mode block
  doc.setDrawColor(200, 206, 218);
  doc.setFillColor(246, 248, 252);
  doc.roundedRect(12, y, pageWidth - 24, 18, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Billed To: ${inv.customerName}`, 15, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `GSTIN: ${inv.customerGstin || 'URP'}${inv.customerDl ? `   |   DL: ${inv.customerDl}` : ''}`,
    15,
    y + 11.5
  );
  if (inv.prescriber) {
    doc.text(`Prescriber: ${inv.prescriber}`, 15, y + 16);
  }

  doc.setFont('helvetica', 'bold');
  doc.text(`Payment: ${inv.paymentMode}`, pageWidth - 15, y + 6, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(
    inv.supplyType === 'inter' ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)',
    pageWidth - 15,
    y + 11.5,
    { align: 'right' }
  );
  doc.text(
    inv.taxMode === 'incl' ? 'Tax Mode: GST Inclusive' : 'Tax Mode: GST Exclusive',
    pageWidth - 15,
    y + 16,
    { align: 'right' }
  );

  y += 23;

  // Line Items Table
  const tableRows = inv.items.map((item, idx) => {
    const base = item.qty * item.rate;
    const afterGen = base * (1 - item.genDiscPercent / 100);
    const afterDisc = afterGen * (1 - item.splDiscPercent / 100);
    const net =
      inv.taxMode === 'incl' ? afterDisc : afterDisc * (1 + item.gstPercent / 100);
    const totalDiscPct = item.genDiscPercent + item.splDiscPercent;
    return [
      String(idx + 1),
      item.medicineName,
      item.batchNo || '-',
      item.expiry || '-',
      item.hsn || '-',
      item.freeQty > 0 ? `${item.qty}+${item.freeQty}` : String(item.qty),
      item.mrp.toFixed(2),
      item.rate.toFixed(2),
      totalDiscPct > 0 ? `${totalDiscPct.toFixed(1)}%` : '-',
      `${item.gstPercent}%`,
      net.toFixed(2),
    ];
  });

  autoTable(doc, {
    startY: y,
    head: [['#', 'Item / Medicine', 'Batch', 'Exp', 'HSN', 'Qty', 'MRP', 'Rate', 'Disc', 'GST', 'Net Amt']],
    body: tableRows,
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [27, 27, 31] },
    columnStyles: {
      0: { cellWidth: 7 },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      10: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || y + 30) + 6;

  // Amount in words + Totals box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Amount in Words:', 12, finalY);
  doc.setFont('helvetica', 'normal');
  doc.text(numberToIndianWords(inv.grandTotal), 12, finalY + 5, { maxWidth: 105 });

  doc.setFontSize(8.5);
  doc.text(`Bank: ${firm.bankName}  |  A/C: ${firm.bankAccount}`, 12, finalY + 15);
  doc.setFontSize(8);
  doc.setTextColor(90, 95, 110);
  doc.text(firm.jurisdiction || 'Subject to Local Jurisdiction', 12, finalY + 20);
  doc.setTextColor(27, 27, 31);

  const summaryX = pageWidth - 78;
  const rows: Array<[string, string]> = [
    ['Taxable Value', fmtRs(inv.taxableValue)],
    inv.supplyType === 'inter'
      ? ['IGST', fmtRs(inv.igstAmt)]
      : ['CGST + SGST', fmtRs(inv.cgstAmt + inv.sgstAmt)],
    ['Round Off', `${inv.roundOff >= 0 ? '+' : ''}${inv.roundOff.toFixed(2)}`],
  ];
  let sy = finalY;
  doc.setFontSize(8.5);
  rows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.text(k, summaryX, sy);
    doc.text(v, pageWidth - 12, sy, { align: 'right' });
    sy += 5;
  });

  doc.setFillColor(0, 106, 105); // #006A69 Teal
  doc.rect(summaryX - 2, sy - 1, 68, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('GRAND TOTAL', summaryX, sy + 4.5);
  doc.text(fmtRs(inv.grandTotal), pageWidth - 14, sy + 4.5, { align: 'right' });

  doc.setTextColor(27, 27, 31);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(`For ${firm.name}`, pageWidth - 12, sy + 18, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Authorized Signatory', pageWidth - 12, sy + 23, { align: 'right' });

  return doc.output('blob');
}

export function generateQuotationPDFBlob(firm: FirmProfile, quote: QuotationRecord): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, firm, 'QUOTATION / ESTIMATE', [
    `Quote No: ${quote.quoteNo}`,
    `Valid Till: ${quote.validTill}`,
  ]);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Prepared For: ${quote.customerName}`, 12, y + 4);
  y += 10;

  autoTable(doc, {
    startY: y,
    head: [['#', 'Product / Medicine', 'Pack', 'Qty', 'Rate', 'Disc%', 'Est. Total']],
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
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 8.5 },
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
  return doc.output('blob');
}

export function generateChallanPDFBlob(firm: FirmProfile, challan: DeliveryChallanRecord): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = addFirmHeader(doc, firm, 'DELIVERY CHALLAN', [
    `Challan No: ${challan.challanNo}`,
    `Date: ${challan.date}  |  Status: ${challan.status}`,
  ]);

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

  autoTable(doc, {
    startY: y,
    head: [['#', 'Item / Medicine', 'Batch No', 'Pack', 'Dispatch Qty', 'Status']],
    body: challan.items.map((it, i) => [
      String(i + 1),
      it.name,
      it.batchNo || '-',
      it.pack || '-',
      String(it.qty),
      challan.status === 'Delivered' ? 'Delivered' : it.status,
    ]),
    margin: { left: 12, right: 12 },
    theme: 'grid',
    headStyles: { fillColor: [0, 21, 57], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    columnStyles: { 4: { halign: 'right', fontStyle: 'bold' } },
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

  autoTable(doc, {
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

export function downloadPDFBlob(filename: string, blob: Blob): void {
  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  triggerBlobDownload(safeName, blob);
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

export async function shareFileNatively(
  filename: string,
  blob: Blob,
  title: string,
  text: string
): Promise<'shared' | 'downloaded'> {
  // 1. Native Android / iOS via Capacitor Filesystem + Share sheet (WhatsApp, Email, etc.)
  if (Capacitor.isNativePlatform()) {
    try {
      const base64Data = await blobToBase64(blob);
      const written = await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache,
      });
      await Share.share({
        title,
        text,
        files: [written.uri],
        dialogTitle: title,
      });
      return 'shared';
    } catch {
      // Fallback below if user cancelled or plugin failed
    }
  }

  // 2. Modern Web Share API Level 2 with File attachment (Android Chrome / Mobile Safari)
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/pdf' });
    const nav = navigator as Navigator & {
      canShare?: (data?: ShareData) => boolean;
    };
    if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      await nav.share({ title, text, files: [file] });
      return 'shared';
    }
  } catch (err: unknown) {
    // If user intentionally dismissed share sheet, do not force download
    if (err instanceof Error && err.name === 'AbortError') {
      return 'shared';
    }
  }

  // 3. Clean universal fallback: download real PDF/Excel file directly so user can attach to WhatsApp/Email
  triggerBlobDownload(filename, blob);
  return 'downloaded';
}
