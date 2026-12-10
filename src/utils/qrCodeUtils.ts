import QRCode from 'qrcode';
import { FirmProfile, SalesInvoiceRecord, VisitingCardRecord } from '../types';

export interface DigitalInvoiceSharePayload {
  v: 1;
  fn: string; // firm name
  fg?: string; // firm gstin
  fa?: string; // firm address
  fp?: string; // firm phone
  no: string; // invoice no
  dt: string; // date
  cn: string; // customer name
  cg?: string; // customer gstin
  pm?: string; // payment mode
  sub: number; // taxable value
  tax: number; // total gst
  fr?: number; // freight
  gt: number; // grand total
  it: Array<{ n: string; q: number; r: number; t: number }>; // items
}

function utf8ToBase64Url(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  } catch {
    return '';
  }
}

function base64UrlToUtf8(b64: string): string {
  try {
    const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const bin = atob(normalized + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export function buildDigitalInvoicePayload(
  firm: FirmProfile,
  invoice: SalesInvoiceRecord
): DigitalInvoiceSharePayload {
  const items = invoice.items.slice(0, 12).map((item) => {
    const base = (Number(item.qty) || 0) * (Number(item.rate) || 0);
    const afterGen = base * (1 - (Number(item.genDiscPercent) || 0) / 100);
    const spl = Number(item.splDiscPercent) || 0;
    const afterDisc = spl > 0 ? afterGen * (1 - spl / 100) : afterGen;
    const gstPct = Number(item.gstPercent) || 0;
    const gross =
      invoice.taxMode === 'incl' ? afterDisc : afterDisc + afterDisc * (gstPct / 100);
    return {
      n: (item.medicineName || 'Item').slice(0, 32),
      q: Number(item.qty) || 0,
      r: Math.round((Number(item.rate) || 0) * 100) / 100,
      t: Math.round(gross * 100) / 100,
    };
  });

  return {
    v: 1,
    fn: (firm.name || 'MY INVOICE').slice(0, 50),
    fg: firm.gstin ? firm.gstin.slice(0, 20) : undefined,
    fa: firm.address ? firm.address.slice(0, 80) : undefined,
    fp: firm.phone ? firm.phone.slice(0, 20) : undefined,
    no: (invoice.invoiceNo || '').slice(0, 30),
    dt: (invoice.date || '').slice(0, 16),
    cn: (invoice.customerName || 'Walk-in Customer').slice(0, 45),
    cg: invoice.customerGstin ? invoice.customerGstin.slice(0, 20) : undefined,
    pm: invoice.paymentMode,
    sub: Math.round((Number(invoice.taxableValue) || 0) * 100) / 100,
    tax:
      Math.round(
        ((Number(invoice.cgstAmt) || 0) +
          (Number(invoice.sgstAmt) || 0) +
          (Number(invoice.igstAmt) || 0)) *
          100
      ) / 100,
    fr: invoice.freightCharges ? Math.round(invoice.freightCharges * 100) / 100 : undefined,
    gt: Math.round((Number(invoice.grandTotal) || 0) * 100) / 100,
    it: items,
  };
}

export function buildDigitalInvoiceUrl(
  firm: FirmProfile,
  invoice: SalesInvoiceRecord
): string {
  const payload = buildDigitalInvoicePayload(firm, invoice);
  const encoded = utf8ToBase64Url(JSON.stringify(payload));
  const origin =
    typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname || '/'}`
      : 'https://myinvoice.app/';
  const baseUrl = `${origin}?digitalInvoice=${encoded}`;
  // Guard QR byte length if invoice has very long text
  if (baseUrl.length <= 1650) return baseUrl;
  const slimPayload: DigitalInvoiceSharePayload = {
    ...payload,
    fa: undefined,
    it: payload.it.slice(0, 5),
  };
  return `${origin}?digitalInvoice=${utf8ToBase64Url(JSON.stringify(slimPayload))}`;
}

export function decodeDigitalInvoiceFromUrl(): DigitalInvoiceSharePayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('digitalInvoice');
    if (!raw) return null;
    const json = base64UrlToUtf8(raw);
    if (!json) return null;
    const parsed = JSON.parse(json) as DigitalInvoiceSharePayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.no) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildVCardString(card: Partial<VisitingCardRecord>): string {
  const lines: string[] = ['BEGIN:VCARD', 'VERSION:3.0'];
  const fullName = (card.contactPerson || card.businessName || 'Business Contact').trim();
  lines.push(`FN:${fullName}`);
  lines.push(`N:${fullName};;;;`);
  if (card.businessName?.trim()) lines.push(`ORG:${card.businessName.trim()}`);
  if (card.designation?.trim()) lines.push(`TITLE:${card.designation.trim()}`);
  if (card.primaryPhone?.trim()) lines.push(`TEL;TYPE=CELL,VOICE:${card.primaryPhone.trim()}`);
  if (card.secondaryPhone?.trim()) lines.push(`TEL;TYPE=WORK,VOICE:${card.secondaryPhone.trim()}`);
  if (card.email?.trim()) lines.push(`EMAIL;TYPE=WORK:${card.email.trim()}`);
  if (card.website?.trim()) lines.push(`URL:${card.website.trim()}`);
  if (card.address?.trim()) {
    lines.push(`ADR;TYPE=WORK:;;${card.address.trim().replace(/\n/g, ', ')};;;;`);
  }
  const notes: string[] = [];
  if (card.tagline?.trim()) notes.push(card.tagline.trim());
  if (card.gstin?.trim()) notes.push(`GSTIN: ${card.gstin.trim()}`);
  if (card.drugLicence?.trim()) notes.push(`DL: ${card.drugLicence.trim()}`);
  if (notes.length > 0) lines.push(`NOTE:${notes.join(' | ')}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

export async function generateQrDataUrl(text: string, width = 220): Promise<string> {
  if (!text.trim()) return '';
  try {
    return await QRCode.toDataURL(text, {
      width,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
  } catch {
    return '';
  }
}
