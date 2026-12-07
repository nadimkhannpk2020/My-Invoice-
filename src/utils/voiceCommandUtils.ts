import { BatchStockItem, Customer, InvoiceLineItem, MedicineItem, PurchaseLineItem } from '../types';

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

const WORD_NUMBERS: Record<string, string> = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  fifteen: '15',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  hundred: '100',
};

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

function normalizeSpokenNumbers(input: string): string {
  return input.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred)\b(?=\s+(?:strips?|boxes?|packs?|tabs?|tablets?|bottles?|units?|pcs?|pieces?|free|qty))/gi,
    (match) => WORD_NUMBERS[match.toLowerCase()] || match
  );
}

function normalizeExpiry(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return '';

  const slashMatch = cleaned.match(/^(\d{1,2})\s*[/\-\s]\s*(\d{2,4})$/);
  if (slashMatch) {
    const month = slashMatch[1].padStart(2, '0');
    const yr = slashMatch[2].length === 2 ? `20${slashMatch[2]}` : slashMatch[2];
    const mNum = Number(month);
    if (mNum >= 1 && mNum <= 12) {
      return `${month}/${yr}`;
    }
  }

  const monthWordMatch = cleaned.match(/^([a-z]+)\s*[/\-\s]?\s*(\d{2,4})$/i);
  if (monthWordMatch) {
    const mm = MONTH_MAP[monthWordMatch[1].toLowerCase()];
    if (mm) {
      const yr = monthWordMatch[2].length === 2 ? `20${monthWordMatch[2]}` : monthWordMatch[2];
      return `${mm}/${yr}`;
    }
  }

  return cleaned;
}

function matchMedicineFromCatalog(phrase: string, medicines: MedicineItem[]): MedicineItem | undefined {
  const lower = phrase.toLowerCase().trim();
  if (!lower) return undefined;

  let best: MedicineItem | undefined;
  let bestScore = 0;

  for (const med of medicines) {
    const medName = med.name.toLowerCase();
    const generic = med.genericSalt.toLowerCase();
    if (lower.includes(medName)) {
      const score = medName.length + 50;
      if (score > bestScore) {
        bestScore = score;
        best = med;
      }
      continue;
    }

    const tokens = medName
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !['tab', 'tabs', 'tablet', 'cap', 'capsule', 'syrup', 'inj', 'mg'].includes(t));

    if (tokens.length === 0) continue;

    let hits = 0;
    let charWeight = 0;
    for (const tok of tokens) {
      if (lower.includes(tok)) {
        hits += 1;
        charWeight += tok.length;
      }
    }

    // Check first token (brand root) or strong generic salt match
    const primaryToken = tokens[0];
    if (primaryToken && primaryToken.length >= 3 && lower.includes(primaryToken)) {
      const score = hits * 15 + charWeight;
      if (score > bestScore) {
        bestScore = score;
        best = med;
      }
    } else if (generic && generic.length >= 4) {
      const genFirst = generic.split(/\s+/)[0];
      if (genFirst && genFirst.length >= 4 && lower.includes(genFirst)) {
        const score = genFirst.length + 8;
        if (score > bestScore) {
          bestScore = score;
          best = med;
        }
      }
    }
  }

  return best;
}

function titleCaseClean(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/**
 * Splits continuous multi-item speech into separate item segments.
 */
function splitMultiItemTranscript(raw: string): string[] {
  const normalized = normalizeSpokenNumbers(raw.replace(/\r?\n/g, ';'));
  // Split on explicit separators: semicolon, "next item", "next", comma, or " and add " / " and " when followed by a new product
  const primaryChunks = normalized
    .split(/\s*(?:;|\bnext\s+item\b|\bnext\b|,|\band\s+(?:add|purchase|buy|enter|sell|bill)\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  // Also split on " and " if both sides contain quantities or look like distinct items
  const finalSegments: string[] = [];
  for (const chunk of primaryChunks) {
    if (/\s+and\s+/i.test(chunk)) {
      const subParts = chunk.split(/\s+and\s+/i).map((s) => s.trim()).filter(Boolean);
      const looksLikeMulti =
        subParts.length > 1 &&
        subParts.every((p) => /\d/.test(p) || p.split(/\s+/).length >= 2);
      if (looksLikeMulti) {
        finalSegments.push(...subParts);
        continue;
      }
    }
    finalSegments.push(chunk);
  }

  return finalSegments;
}

export function parsePurchaseVoiceItems(
  transcript: string,
  medicines: MedicineItem[],
  isPharmacy: boolean
): PurchaseLineItem[] {
  const segments = splitMultiItemTranscript(transcript);
  const now = Date.now();
  const results: PurchaseLineItem[] = [];

  segments.forEach((seg, idx) => {
    const cleanedSeg = seg.trim();
    if (!cleanedSeg) return;

    const batchMatch = cleanedSeg.match(/\bbatch\s*(?:no\.?|number)?\s*[:#-]?\s*([A-Z0-9-]{2,})/i);
    const expiryMatch = cleanedSeg.match(
      /\b(?:expiry|exp|expire)\s*(?:date)?\s*[:#-]?\s*((?:\d{1,2}\s*[/\-\s]\s*\d{2,4})|(?:[a-z]{3,9}\s*[/\-\s]?\s*\d{2,4}))/i
    );
    const rackMatch = cleanedSeg.match(
      /\b(?:rack|shelf|bin|location)\s*(?:no\.?|number)?\s*[:#-]?\s*([A-Z0-9-]+(?:\s*[A-Z0-9-]+)?)/i
    );
    // Keep rack code concise (stop if next word is a field keyword)
    const rawRack = rackMatch
      ? rackMatch[1]
          .split(/\s+/)
          .filter(
            (tok) =>
              !/^(?:batch|exp|expiry|qty|quantity|rate|ptr|mrp|free|gst|tax|disc|discount|pack)$/i.test(tok)
          )
          .slice(0, 2)
          .join('-')
          .toUpperCase()
      : '';

    const freeMatch = cleanedSeg.match(/(?:\bfree\s*[:#-]?\s*(\d+)|\b(\d+)\s+free\b)/i);
    const rateMatch = cleanedSeg.match(
      /\b(?:purchase\s+rate|pur\s+rate|rate|ptr|at|rs\.?|₹)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i
    );
    const mrpMatch = cleanedSeg.match(/\bmrp\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i);
    const discMatch = cleanedSeg.match(/\b(?:discount|disc)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)\s*%?/i);
    const gstMatch = cleanedSeg.match(/\b(?:gst|tax)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)\s*%?/i);
    const packMatch = cleanedSeg.match(/\bpack(?:ing)?\s*[:#-]?\s*([0-9]+x[0-9]+|\d+\s*(?:tabs?|caps?|pcs?|ml|gm)?)/i);
    const qtyExplicit = cleanedSeg.match(
      /\b(?:qty|quantity)\s*[:#-]?\s*(\d+)|\b(\d+)\s*(?:strips?|boxes?|packs?|tabs?|tablets?|units?|pcs?|pieces?|bottles?|vials?)\b/i
    );

    // Strip extracted fields to derive clean item name
    let nameCandidate = cleanedSeg
      .replace(/^(?:add|purchase|buy|enter|stock|inward)\s+/i, '')
      .replace(/\bbatch\s*(?:no\.?|number)?\s*[:#-]?\s*[A-Z0-9-]+/gi, '')
      .replace(
        /\b(?:expiry|exp|expire)\s*(?:date)?\s*[:#-]?\s*(?:(?:\d{1,2}\s*[/\-\s]\s*\d{2,4})|(?:[a-z]{3,9}\s*[/\-\s]?\s*\d{2,4}))/gi,
        ''
      )
      .replace(/\b(?:rack|shelf|bin|location)\s*(?:no\.?|number)?\s*[:#-]?\s*[A-Z0-9-]+/gi, '')
      .replace(/(?:\bfree\s*[:#-]?\s*\d+|\b\d+\s+free\b)/gi, '')
      .replace(/\b(?:purchase\s+rate|pur\s+rate|rate|ptr|mrp|at|rs\.?|₹)\s*[:#-]?\s*\d+(?:\.\d{1,2})?/gi, '')
      .replace(/\b(?:discount|disc|gst|tax)\s*[:#-]?\s*\d+(?:\.\d{1,2})?\s*%?/gi, '')
      .replace(/\bpack(?:ing)?\s*[:#-]?\s*(?:[0-9]+x[0-9]+|\d+\s*(?:tabs?|caps?|pcs?|ml|gm)?)/gi, '')
      .replace(/\b(?:qty|quantity)\s*[:#-]?\s*\d+/gi, '')
      .replace(/\b\d+\s*(?:strips?|boxes?|packs?|tabs?|tablets?|units?|pcs?|pieces?|bottles?|vials?)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const matchedMed =
      matchMedicineFromCatalog(nameCandidate, medicines) ||
      matchMedicineFromCatalog(cleanedSeg, medicines);

    // If no explicit qty, check trailing standalone number that isn't part of strength like 500/650
    let qty = parseInt(qtyExplicit?.[1] || qtyExplicit?.[2] || '0', 10);
    if (!qty) {
      const trailingNum = nameCandidate.match(/\s+(\d{1,3})$/);
      if (trailingNum && Number(trailingNum[1]) < 250) {
        qty = parseInt(trailingNum[1], 10);
        nameCandidate = nameCandidate.replace(/\s+\d{1,3}$/, '').trim();
      } else {
        qty = 1;
      }
    }

    const freeQty = parseInt(freeMatch?.[1] || freeMatch?.[2] || '0', 10) || 0;
    const purRate = rateMatch ? parseFloat(rateMatch[1]) : matchedMed?.purRate ?? 0;
    const mrp = mrpMatch
      ? parseFloat(mrpMatch[1])
      : matchedMed?.mrp ?? (purRate > 0 ? Math.round(purRate * 1.25 * 100) / 100 : 0);
    const discountPercent = discMatch ? Math.min(100, Math.max(0, parseFloat(discMatch[1]))) : 0;
    const gstPercent = gstMatch
      ? parseFloat(gstMatch[1])
      : matchedMed?.gstPercent ?? (isPharmacy ? 12 : 18);
    const batchNo = batchMatch ? batchMatch[1].toUpperCase() : '';
    const expiry = expiryMatch ? normalizeExpiry(expiryMatch[1]) : '';
    const rackLocation = rawRack || matchedMed?.rackLocation || '';
    const pack = packMatch ? packMatch[1].trim() : matchedMed?.pack || (isPharmacy ? '1x10' : '1 Pc');

    const finalName =
      matchedMed?.name ||
      (nameCandidate.length >= 2 ? titleCaseClean(nameCandidate) : '');

    if (!finalName) return;

    results.push({
      id: `vli-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      medicineId: matchedMed?.id || `med-voice-${now}-${idx}`,
      medicineName: finalName,
      mfg: matchedMed?.manufacturer || (isPharmacy ? 'Pharma Mfg' : 'General Mfg'),
      pack,
      batchNo,
      expiry,
      hsn: matchedMed?.hsn || (isPharmacy ? '30049099' : ''),
      mrp,
      purRate,
      discountPercent,
      qty: Math.max(1, qty),
      freeQty,
      gstPercent,
      schedule: isPharmacy ? matchedMed?.schedule || '' : '',
      rackLocation: rackLocation || undefined,
    });
  });

  return results;
}

export interface SalesVoiceResult {
  matchedCustomer?: Customer;
  items: InvoiceLineItem[];
}

export function parseSalesVoiceCommand(
  transcript: string,
  customers: Customer[],
  medicines: MedicineItem[],
  batches: BatchStockItem[],
  isPharmacy: boolean,
  activeSpecialDisc = 0
): SalesVoiceResult {
  let working = normalizeSpokenNumbers(transcript.trim());
  let matchedCustomer: Customer | undefined;

  // 1. Check explicit customer prefix ("customer <Name>", "party <Name>", "bill to <Name>", "for <Name>")
  const explicitCust = working.match(
    /(?:^|[,;]\s*)(?:customer|party|buyer|bill\s+to|for)\s+([a-z0-9\s.&'-]{2,45}?)(?=\s*(?:,|;|\badd\b|\bitem\b|\bmedicine\b|\bproduct\b|\bwith\b|$))/i
  );
  if (explicitCust) {
    const custPhrase = explicitCust[1].trim().toLowerCase();
    matchedCustomer = customers.find((c) => {
      const cName = c.name.toLowerCase();
      const firstWord = cName.split(/\s+/)[0];
      return (
        cName.includes(custPhrase) ||
        custPhrase.includes(cName) ||
        (firstWord.length >= 3 && custPhrase.includes(firstWord))
      );
    });
    if (matchedCustomer) {
      working = working.replace(explicitCust[0], ' ').trim();
    }
  }

  // Also scan if any existing customer name appears directly in transcript
  if (!matchedCustomer) {
    const lowerAll = working.toLowerCase();
    for (const c of customers) {
      const cName = c.name.toLowerCase();
      if (cName.length >= 4 && lowerAll.includes(cName)) {
        matchedCustomer = c;
        const esc = c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        working = working.replace(new RegExp(esc, 'i'), ' ').trim();
        break;
      }
    }
  }

  const specialDisc = matchedCustomer?.specialDisc ?? activeSpecialDisc;
  const segments = splitMultiItemTranscript(working);
  const now = Date.now();
  const items: InvoiceLineItem[] = [];

  segments.forEach((seg, idx) => {
    const cleanedSeg = seg
      .replace(/^(?:add|sell|bill|include|give|put|and)\s+/i, '')
      .trim();
    if (!cleanedSeg) return;

    const freeMatch = cleanedSeg.match(/(?:\bfree\s*[:#-]?\s*(\d+)|\b(\d+)\s+free\b)/i);
    const rateMatch = cleanedSeg.match(/\b(?:rate|price|at|rs\.?|₹)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i);
    const discMatch = cleanedSeg.match(/\b(?:discount|disc)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)\s*%?/i);
    const qtyExplicit = cleanedSeg.match(
      /\b(?:qty|quantity)\s*[:#-]?\s*(\d+)|\b(\d+)\s*(?:strips?|boxes?|packs?|tabs?|tablets?|units?|pcs?|pieces?|bottles?|nos?)\b/i
    );

    let namePart = cleanedSeg
      .replace(/(?:\bfree\s*[:#-]?\s*\d+|\b\d+\s+free\b)/gi, '')
      .replace(/\b(?:rate|price|at|rs\.?|₹)\s*[:#-]?\s*\d+(?:\.\d{1,2})?/gi, '')
      .replace(/\b(?:discount|disc)\s*[:#-]?\s*\d+(?:\.\d{1,2})?\s*%?/gi, '')
      .replace(/\b(?:qty|quantity)\s*[:#-]?\s*\d+/gi, '')
      .replace(/\b\d+\s*(?:strips?|boxes?|packs?|tabs?|tablets?|units?|pcs?|pieces?|bottles?|nos?)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    let qty = parseInt(qtyExplicit?.[1] || qtyExplicit?.[2] || '0', 10);
    if (!qty) {
      // Check leading number e.g. "2 Dolo 650" or trailing small number e.g. "Dolo 650 2"
      const leadingNum = namePart.match(/^(\d{1,3})\s+(.+)$/);
      const trailingNum = namePart.match(/^(.+?)\s+(\d{1,3})$/);
      if (leadingNum && Number(leadingNum[1]) < 200) {
        qty = parseInt(leadingNum[1], 10);
        namePart = leadingNum[2].trim();
      } else if (trailingNum && Number(trailingNum[2]) < 200) {
        qty = parseInt(trailingNum[2], 10);
        namePart = trailingNum[1].trim();
      } else {
        qty = 1;
      }
    }

    const matchedMed =
      matchMedicineFromCatalog(namePart, medicines) ||
      matchMedicineFromCatalog(cleanedSeg, medicines);

    const fefoBatch = matchedMed
      ? batches
          .filter((b) => b.medicineId === matchedMed.id && b.avail > 0)
          .sort((a, b) => (a.fefoRank ?? 99) - (b.fefoRank ?? 99))[0]
      : undefined;

    const finalName =
      matchedMed?.name || (namePart.length >= 2 ? titleCaseClean(namePart) : '');

    if (!finalName) return;

    items.push({
      id: `vsi-${now}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      medicineId: matchedMed?.id || `manual-voice-${now}-${idx}`,
      medicineName: finalName,
      code: matchedMed?.code || `ITM${idx + 1}`,
      mfg: matchedMed?.manufacturer || '',
      pack: matchedMed?.pack || (isPharmacy ? '1x10' : '1 Pc'),
      batchNo: isPharmacy ? fefoBatch?.batchNo || '' : '',
      expiry: isPharmacy ? fefoBatch?.expiry || '' : '',
      hsn: matchedMed?.hsn || (isPharmacy ? '30049099' : ''),
      oldMrp: matchedMed?.oldMrp ?? 0,
      mrp: matchedMed?.mrp ?? 0,
      qty: Math.max(1, qty),
      freeQty: parseInt(freeMatch?.[1] || freeMatch?.[2] || '0', 10) || 0,
      rate: rateMatch ? parseFloat(rateMatch[1]) : matchedMed?.saleRate ?? 0,
      genDiscPercent: discMatch ? parseFloat(discMatch[1]) : isPharmacy ? 5 : 0,
      splDiscPercent: specialDisc,
      gstPercent: matchedMed?.gstPercent ?? (isPharmacy ? 12 : 18),
      schedule: isPharmacy ? matchedMed?.schedule || 'OTC' : 'OTC',
    });
  });

  return { matchedCustomer, items };
}

export interface CustomerVoiceParsed {
  name?: string;
  phone?: string;
  area?: string;
  gstin?: string;
  drugLicence?: string;
  email?: string;
}

export function parseCustomerVoiceCommand(transcript: string, isPharmacy: boolean): CustomerVoiceParsed {
  const raw = transcript.trim();
  if (!raw) return {};

  // Email
  const emailMatch = raw.match(/\b([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})\b/i);

  // Mobile / Phone: 10 digits (allowing spaces/hyphens)
  const phoneExplicit = raw.match(
    /\b(?:mobile|phone|contact|number|no\.?)\s*[:#-]?\s*(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})\b/i
  );
  const phoneFallback = raw.match(/\b(?:\+?91[\s-]?)?([6-9](?:[\s-]?\d){9})\b/);
  const phoneDigits = (phoneExplicit?.[1] || phoneFallback?.[1] || '').replace(/\D/g, '');
  const phone = phoneDigits.length === 10 ? `+91 ${phoneDigits}` : undefined;

  // GSTIN (15 alphanumeric chars, possibly dictated with spaces after "gstin" / "gst")
  const gstinExplicit = raw.match(
    /\b(?:gstin|gst\s*(?:no\.?|number)?)\s*[:#-]?\s*([0-9]{2}\s*[A-Z]{5}\s*[0-9]{4}\s*[A-Z]\s*[1-9A-Z]\s*Z\s*[0-9A-Z]|[A-Z0-9]{10,15})/i
  );
  const gstinRaw = gstinExplicit?.[1]?.replace(/\s+/g, '').toUpperCase();
  const gstin = gstinRaw && gstinRaw.length >= 10 ? gstinRaw : undefined;

  // Drug Licence (pharmacy only)
  let drugLicence: string | undefined;
  if (isPharmacy) {
    const dlMatch = raw.match(
      /\b(?:drug\s+licen[cs]e|dl\s*(?:no\.?|number)?)\s*[:#-]?\s*([A-Z0-9/-]{4,24})/i
    );
    if (dlMatch) {
      drugLicence = dlMatch[1].trim().toUpperCase();
    }
  }

  // Address / Area / City
  const areaMatch = raw.match(
    /\b(?:address|area|city|location|from)\s*[:#-]?\s*([a-z0-9\s,.-]{2,60}?)(?=\s*(?:\bmobile\b|\bphone\b|\bcontact\b|\bgstin\b|\bgst\b|\bdrug\b|\bdl\b|\bemail\b|$))/i
  );
  const area = areaMatch ? titleCaseClean(areaMatch[1].replace(/[,\s]+$/, '')) : undefined;

  // Name
  const nameExplicit = raw.match(
    /\b(?:name|customer|party|pharmacy|hospital|shop)\s*[:#-]?\s*([a-z0-9\s.&'-]{2,60}?)(?=\s*(?:\bmobile\b|\bphone\b|\bcontact\b|\baddress\b|\barea\b|\bcity\b|\bfrom\b|\bgstin\b|\bgst\b|\bdrug\b|\bdl\b|\bemail\b|,|$))/i
  );

  let name = nameExplicit ? titleCaseClean(nameExplicit[1]) : undefined;
  if (!name) {
    const stripped = raw
      .replace(/^(?:add|create|new)\s+(?:customer|party|buyer|pharmacy)?\s*/i, '')
      .replace(/\b(?:mobile|phone|contact|number|no\.?)\s*[:#-]?\s*(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}/gi, '')
      .replace(/\b(?:\+?91[\s-]?)?[6-9](?:[\s-]?\d){9}\b/g, '')
      .replace(/\b(?:gstin|gst\s*(?:no\.?|number)?)\s*[:#-]?\s*[A-Z0-9\s]{10,20}/gi, '')
      .replace(/\b(?:drug\s+licen[cs]e|dl\s*(?:no\.?|number)?)\s*[:#-]?\s*[A-Z0-9/-]{4,24}/gi, '')
      .replace(/\b(?:address|area|city|location|from)\s*[:#-]?\s*[a-z0-9\s,.-]+/gi, '')
      .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, '')
      .replace(/[,;]+/g, ' ')
      .trim();
    if (stripped.length >= 2) {
      name = titleCaseClean(stripped);
    }
  }

  return {
    name,
    phone,
    area,
    gstin,
    drugLicence,
    email: emailMatch ? emailMatch[1].toLowerCase() : undefined,
  };
}

export interface ItemMasterVoiceParsed {
  name?: string;
  pack?: string;
  hsn?: string;
  gstPercent?: number;
  mrp?: number;
  purRate?: number;
  saleRate?: number;
  rackLocation?: string;
  manufacturer?: string;
}

export function parseItemMasterVoiceCommand(transcript: string): ItemMasterVoiceParsed {
  const raw = normalizeSpokenNumbers(transcript.trim());
  if (!raw) return {};

  const packMatch = raw.match(
    /\bpack(?:ing|size)?\s*[:#-]?\s*([0-9]+\s*[xX×]\s*[0-9]+(?:\s*(?:tabs?|caps?))?|\d+\s*(?:tabs?|tablets?|caps?|strips?|pcs?|ml|gm|kg|ltr))/i
  );
  const hsnMatch = raw.match(/\bhsn(?:\s*code)?\s*[:#-]?\s*([0-9]{4,8})/i);
  const gstMatch = raw.match(/\b(?:gst|tax)\s*[:#-]?\s*(\d{1,2})\s*%?/i);
  const mrpMatch = raw.match(/\bmrp\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i);
  const purRateMatch = raw.match(/\b(?:purchase\s+rate|pur\s+rate|ptr)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i);
  const saleRateMatch = raw.match(/\b(?:sale\s+rate|selling\s+rate|rate|price)\s*[:#-]?\s*(\d+(?:\.\d{1,2})?)/i);
  const rackMatch = raw.match(
    /\b(?:rack|shelf|bin|location)\s*(?:no\.?|number)?\s*[:#-]?\s*([A-Z0-9-]+(?:\s*[A-Z0-9-]+)?)/i
  );
  const mfgMatch = raw.match(
    /\b(?:company|brand|manufacturer|mfg)\s*[:#-]?\s*([a-z0-9\s.&'-]{2,40}?)(?=\s*(?:\bpack\b|\bhsn\b|\bgst\b|\bmrp\b|\brate\b|\brack\b|\bshelf\b|,|$))/i
  );

  const rackLocation = rackMatch
    ? rackMatch[1]
        .split(/\s+/)
        .filter((tok) => !/^(?:pack|hsn|gst|tax|mrp|rate|ptr|company|brand|mfg)$/i.test(tok))
        .slice(0, 2)
        .join('-')
        .toUpperCase()
    : undefined;

  const strippedName = raw
    .replace(/^(?:add|create|new)\s+(?:medicine|product|item|sku)?\s*/i, '')
    .replace(
      /\bpack(?:ing|size)?\s*[:#-]?\s*(?:[0-9]+\s*[xX×]\s*[0-9]+(?:\s*(?:tabs?|caps?))?|\d+\s*(?:tabs?|tablets?|caps?|strips?|pcs?|ml|gm|kg|ltr))/gi,
      ''
    )
    .replace(/\bhsn(?:\s*code)?\s*[:#-]?\s*[0-9]{4,8}/gi, '')
    .replace(/\b(?:gst|tax)\s*[:#-]?\s*\d{1,2}\s*%?/gi, '')
    .replace(/\bmrp\s*[:#-]?\s*\d+(?:\.\d{1,2})?/gi, '')
    .replace(/\b(?:purchase\s+rate|pur\s+rate|ptr|sale\s+rate|selling\s+rate|rate|price)\s*[:#-]?\s*\d+(?:\.\d{1,2})?/gi, '')
    .replace(/\b(?:rack|shelf|bin|location)\s*(?:no\.?|number)?\s*[:#-]?\s*[A-Z0-9-]+/gi, '')
    .replace(/\b(?:company|brand|manufacturer|mfg)\s*[:#-]?\s*[a-z0-9\s.&'-]{2,40}/gi, '')
    .replace(/[,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const gstParsed = gstMatch ? Number(gstMatch[1]) : undefined;
  const gstPercent =
    gstParsed !== undefined && [0, 5, 12, 18, 28].includes(gstParsed) ? gstParsed : undefined;

  return {
    name: strippedName.length >= 2 ? titleCaseClean(strippedName) : undefined,
    pack: packMatch ? packMatch[1].replace(/\s*×\s*/g, 'x').replace(/\s+/g, ' ').trim() : undefined,
    hsn: hsnMatch ? hsnMatch[1].trim() : undefined,
    gstPercent,
    mrp: mrpMatch ? parseFloat(mrpMatch[1]) : undefined,
    purRate: purRateMatch ? parseFloat(purRateMatch[1]) : undefined,
    saleRate: saleRateMatch ? parseFloat(saleRateMatch[1]) : undefined,
    rackLocation,
    manufacturer: mfgMatch ? titleCaseClean(mfgMatch[1]) : undefined,
  };
}
