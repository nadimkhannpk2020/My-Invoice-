import { ScannedPurchaseDraft } from '../types';

export type OfflineOcrProgressCallback = (percent: number, stage: string) => void;

type DraftLineItem = ScannedPurchaseDraft['lineItems'][number];

/**
 * Enhances mobile bill photos / cropped partial tables before Tesseract OCR:
 * - Upscales small cropped tables so tiny text is legible
 * - Converts to high-contrast grayscale on white paper background
 */
async function preprocessImageForOcr(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        // Upscale narrow/cropped bill screenshots for better OCR accuracy
        const minTargetWidth = 1400;
        const maxDim = 2200;
        if (width < minTargetWidth) {
          const scale = Math.min(2.2, minTargetWidth / Math.max(1, width));
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Grayscale + contrast stretch to make faint thermal/carbon ink crisp
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;
        let minLum = 255;
        let maxLum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          if (lum < minLum) minLum = lum;
          if (lum > maxLum) maxLum = lum;
        }

        const range = Math.max(1, maxLum - minLum);
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          // Normalize luminance and gently push contrast
          let norm = ((lum - minLum) / range) * 255;
          norm = (norm - 128) * 1.25 + 128;
          const clamped = Math.max(0, Math.min(255, Math.round(norm)));
          data[i] = clamped;
          data[i + 1] = clamped;
          data[i + 2] = clamped;
        }
        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

const SKIP_LINE_PATTERNS = [
  /\b(grand\s*total|sub\s*total|net\s*total|net\s*amount|net\s*payable|total\s*amount|bill\s*amount|round\s*off)\b/i,
  /\b(tax\s*invoice|gst\s*invoice|cash\s*memo|delivery\s*challan|proforma|original\s*for\s*recipient)\b/i,
  /\b(gstin|drug\s*lic|dl\s*no|fssai|ifsc|a\/c\s*no|account\s*no|bank\s*name|branch|pan\s*no)\b/i,
  /\b(billed\s*to|bill\s*to|ship\s*to|buyer|customer|consignee|terms\s*&?\s*conditions|jurisdiction|authorized\s*signatory)\b/i,
  /\b(cgst\s*amount|sgst\s*amount|igst\s*amount|taxable\s*value|amount\s*in\s*words|rupees\s*only)\b/i,
  /^(sr\.?\s*no|s\.?\s*no|item\s*name|medicine\s*name|product\s*name|particulars|description)\b/i,
  /^[-=_*.\s|]{4,}$/,
];

function isHeaderOrSummaryLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3) return true;
  if (SKIP_LINE_PATTERNS.some((rx) => rx.test(trimmed))) return true;
  // Detect column header rows like "Item Name   Pack   Batch   Exp   Qty   MRP   Rate"
  const headerKeywords = (
    trimmed.match(/\b(item|medicine|product|particulars|pack|batch|exp|expiry|qty|quantity|free|mrp|rate|ptr|disc|gst|hsn|amount|total)\b/gi) || []
  ).length;
  if (headerKeywords >= 3) return true;
  return false;
}

function normalizeExpiry(raw: string): string {
  const m = raw.match(/(0?[1-9]|1[0-2])[\/\-](\d{2,4})/);
  if (!m) return raw;
  const mm = m[1].padStart(2, '0');
  const yy = m[2].length === 2 ? `20${m[2]}` : m[2];
  return `${mm}/${yy}`;
}

function normalizeDate(raw: string): string {
  const m = raw.match(/(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
  if (!m) return raw;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${dd}/${mm}/${yyyy}`;
}

function parseSingleLineItem(rawLine: string): DraftLineItem | null {
  let working = rawLine
    .replace(/[|¦]/g, ' ')
    .replace(/₹/g, ' ')
    .replace(/\bRs\.?\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (isHeaderOrSummaryLine(working)) return null;

  // Strip leading serial index like "1.", "02)", "3 "
  working = working.replace(/^\d{1,3}[\.\)\-]\s+/, '').replace(/^\d{1,2}\s+(?=[A-Za-z])/, '');

  let expiry = '';
  let hsnCode = '';
  let pack = '';
  let batchNo = '';
  let qty = 0;
  let freeQty = 0;
  let gstPercent = 0;
  let discountPercent = 0;

  // 1. Extract Expiry (MM/YYYY or MM/YY)
  const expMatch = working.match(/\b((?:0?[1-9]|1[0-2])[\/\-](?:20\d{2}|[2-3]\d))\b/);
  if (expMatch) {
    expiry = normalizeExpiry(expMatch[1]);
    working = working.replace(expMatch[0], ' ');
  }

  // 2. Extract HSN code (6-8 digits standalone, typically starting with 30, 33, 34, 84, 87, etc.)
  const hsnMatch = working.match(/\b(\d{6,8})\b/);
  if (hsnMatch) {
    hsnCode = hsnMatch[1];
    working = working.replace(hsnMatch[0], ' ');
  }

  // 3. Extract Pack size (e.g. 1x10, 1x15, 10x10, 100ml, 60ml, 15gm)
  const packMatch = working.match(/\b(\d+\s*[xX×*]\s*\d+)\b/);
  if (packMatch) {
    pack = packMatch[1].replace(/\s+/g, '').replace(/[X×*]/g, 'x');
    working = working.replace(packMatch[0], ' ');
  }

  // 4. Extract Qty+Free pattern like "200+20" or "10+1"
  const qtyFreeMatch = working.match(/\b(\d{1,5})\s*\+\s*(\d{1,4})\b/);
  if (qtyFreeMatch) {
    qty = Number(qtyFreeMatch[1]) || 1;
    freeQty = Number(qtyFreeMatch[2]) || 0;
    working = working.replace(qtyFreeMatch[0], ' ');
  }

  // 5. Extract Percentage tokens (Disc% and GST%)
  const pctMatches = Array.from(working.matchAll(/\b(\d{1,2}(?:\.\d{1,2})?)\s*%/g));
  if (pctMatches.length > 0) {
    const pctVals = pctMatches.map((m) => Number(m[1])).filter((n) => Number.isFinite(n));
    const gstSlabs = new Set([0, 5, 12, 18, 28]);
    // Last GST-slab percentage is usually GST%; earlier one is Discount%
    for (let i = pctVals.length - 1; i >= 0; i--) {
      if (gstPercent === 0 && gstSlabs.has(pctVals[i])) {
        gstPercent = pctVals[i];
      } else if (discountPercent === 0) {
        discountPercent = pctVals[i];
      }
    }
    pctMatches.forEach((m) => {
      working = working.replace(m[0], ' ');
    });
  }

  // 6. Extract Batch No (alphanumeric code like AZ7712K, TL3091B, B2409A — must contain both letters & digits)
  const batchCandidates = Array.from(working.matchAll(/\b([A-Z]{1,4}\d{2,6}[A-Z0-9]{0,4}|\d{2,4}[A-Z]{1,3}\d{1,4})\b/g));
  for (const bc of batchCandidates) {
    const token = bc[1];
    // Avoid mistaking medicine strength like 500mg / 40mg / 650mg / 100ml for batch number
    if (/^\d+(?:mg|ml|gm|mcg|iu|kg)$/i.test(token)) continue;
    // Prefer tokens that appear after at least 4 chars of item name
    if ((bc.index || 0) >= 4) {
      batchNo = token;
      working = working.replace(token, ' ');
      break;
    }
  }

  // 7. Extract remaining numeric columns from right side (qty, mrp, rate, amount, etc.)
  const numMatches = Array.from(working.matchAll(/(?:^|\s)(\d{1,7}(?:,\d{3})*(?:\.\d{1,2})?)(?=\s|$)/g));
  const numericEntries = numMatches
    .map((m) => ({
      raw: m[1],
      val: Number(m[1].replace(/,/g, '')),
      index: m.index || 0,
      hasDecimal: m[1].includes('.'),
    }))
    .filter((n) => Number.isFinite(n.val) && n.val >= 0);

  // Separate trailing column numbers from numbers embedded inside the item name (e.g. "Azithral 500" or "Dolo 650")
  const firstAlphaIdx = working.search(/[A-Za-z]/);
  if (firstAlphaIdx === -1) return null;

  // Keep numbers that appear AFTER the medicine/product name starts
  // Heuristic: find the last run of numbers at the right end of the line
  const tokens = working.trim().split(/\s+/);
  const trailingNumbers: Array<{ val: number; hasDecimal: boolean; raw: string }> = [];
  let nameEndIdx = tokens.length;

  for (let i = tokens.length - 1; i >= 0; i--) {
    const cleanTok = tokens[i].replace(/,/g, '');
    if (/^\d+(?:\.\d{1,2})?$/.test(cleanTok)) {
      trailingNumbers.unshift({
        val: Number(cleanTok),
        hasDecimal: cleanTok.includes('.'),
        raw: tokens[i],
      });
      nameEndIdx = i;
    } else if (trailingNumbers.length > 0 && /^[-–—]+$/.test(cleanTok)) {
      nameEndIdx = i;
    } else {
      break;
    }
  }

  const nameTokens = tokens.slice(0, nameEndIdx);
  const medicineName = nameTokens
    .join(' ')
    .replace(/^[^A-Za-z0-9]+/, '')
    .replace(/[^A-Za-z0-9\)\]\.%\/\-]+$/, '')
    .trim();

  if (medicineName.length < 2 || !/[A-Za-z]{2,}/.test(medicineName)) {
    return null;
  }

  // Must have at least 1 numeric value OR batch/expiry/pack to be considered a line item
  if (trailingNumbers.length === 0 && qty === 0 && !batchNo && !expiry && numericEntries.length === 0) {
    return null;
  }

  let mrp = 0;
  let purchaseRate = 0;
  const nums = trailingNumbers.map((t) => t.val);

  if (qty > 0) {
    // Qty was already parsed via qty+free (e.g. "200+20")
    if (nums.length === 1) {
      purchaseRate = nums[0];
    } else if (nums.length === 2) {
      mrp = Math.max(nums[0], nums[1]);
      purchaseRate = Math.min(nums[0], nums[1]);
    } else if (nums.length >= 3) {
      // Typically MRP, Rate, [Disc/GST/Amount]
      mrp = nums[0];
      purchaseRate = nums[1];
      if (purchaseRate > mrp && mrp > 0) {
        const tmp = mrp;
        mrp = purchaseRate;
        purchaseRate = tmp;
      }
    }
  } else {
    // Qty was NOT parsed from qty+free — infer flexibly from trailing numbers
    if (nums.length === 1) {
      qty = 1;
      purchaseRate = nums[0];
    } else if (nums.length === 2) {
      const [a, b] = nums;
      const firstIsIntQty = !trailingNumbers[0].hasDecimal && a >= 1 && a <= 5000;
      if (firstIsIntQty && b > 0) {
        qty = a;
        // Could be "Qty  Rate" OR "Qty  Amount"
        purchaseRate = b;
      } else {
        qty = 1;
        mrp = Math.max(a, b);
        purchaseRate = Math.min(a, b);
      }
    } else if (nums.length === 3) {
      const [a, b, c] = nums;
      const firstIsIntQty = !trailingNumbers[0].hasDecimal && a >= 1 && a <= 5000;
      if (firstIsIntQty) {
        qty = a;
        // Check if a * b ≈ c (i.e. Qty, Rate, Amount — very common in cropped partial tables!)
        const expected = a * b;
        if (b > 0 && c > 0 && Math.abs(expected - c) <= Math.max(expected * 0.3, 5)) {
          purchaseRate = b;
        } else {
          // Otherwise Qty, MRP, Rate
          mrp = Math.max(b, c);
          purchaseRate = Math.min(b, c);
        }
      } else {
        qty = 1;
        mrp = Math.max(a, b);
        purchaseRate = Math.min(a, b);
      }
    } else if (nums.length >= 4) {
      // Common patterns:
      // 1) Qty, MRP, Rate, Amount  (check nums[0] * nums[2] ≈ nums[3])
      // 2) Qty, Free, MRP, Rate, ...
      // 3) Qty, Rate, Disc, GST, Amount
      const [n0, n1, n2, n3] = nums;
      if (!trailingNumbers[0].hasDecimal && n0 >= 1 && n0 <= 5000) {
        qty = n0;
        const lastNum = nums[nums.length - 1];
        if (n2 > 0 && Math.abs(n0 * n2 - lastNum) <= Math.max(n0 * n2 * 0.35, 10)) {
          mrp = n1 >= n2 ? n1 : 0;
          purchaseRate = n2;
        } else if (n1 > 0 && Math.abs(n0 * n1 - lastNum) <= Math.max(n0 * n1 * 0.35, 10)) {
          purchaseRate = n1;
        } else if (
          !trailingNumbers[1].hasDecimal &&
          n1 <= n0 &&
          n2 > 0 &&
          n3 > 0
        ) {
          freeQty = n1;
          mrp = Math.max(n2, n3);
          purchaseRate = Math.min(n2, n3);
        } else {
          mrp = Math.max(n1, n2);
          purchaseRate = Math.min(n1, n2);
        }
      } else {
        qty = 1;
        mrp = Math.max(n0, n1);
        purchaseRate = Math.min(n0, n1);
      }
    }
  }

  return {
    medicineName,
    manufacturer: '',
    pack,
    batchNo,
    expiry,
    qty: qty > 0 ? qty : 1,
    freeQty: freeQty >= 0 ? freeQty : 0,
    mrp: Number(mrp.toFixed(2)),
    purchaseRate: Number(purchaseRate.toFixed(2)),
    discountPercent: Math.min(100, Math.max(0, discountPercent)),
    gstPercent: gstPercent > 0 ? gstPercent : 12,
    hsnCode,
    rackLocation: '',
  };
}

export function parseOcrTextToPurchaseDraft(
  rawText: string,
  ocrConfidence: number,
  scanMode: 'Purchase Invoice' | 'Medicine Pack' | 'Barcode' = 'Purchase Invoice'
): ScannedPurchaseDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let supplierName = '';
  let supplierInvoiceNo = '';
  let invoiceDate = '';

  // Extract optional header metadata (works cleanly even when cropped out!)
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const line = lines[i];

    if (!supplierInvoiceNo) {
      const invMatch = line.match(
        /(?:supplier\s*)?(?:inv(?:oice)?|bill|voucher)\s*(?:no\.?|number|#)?\s*[:\-]\s*([A-Z0-9][A-Z0-9\/\-]{1,22})/i
      );
      if (invMatch) supplierInvoiceNo = invMatch[1].trim();
    }

    if (!invoiceDate) {
      const dateMatch = line.match(/\b(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\b/);
      if (dateMatch) invoiceDate = normalizeDate(dateMatch[1]);
    }

    if (
      !supplierName &&
      i < 4 &&
      line.length >= 4 &&
      /[A-Za-z]{3,}/.test(line) &&
      !isHeaderOrSummaryLine(line) &&
      !/\b(inv|invoice|bill|date|gstin|phone|mob|email)\b/i.test(line) &&
      // Don't mistake a line item with trailing prices for supplier name
      !/\d+\.\d{2}/.test(line)
    ) {
      supplierName = line.replace(/\s*[-—–]\s*TAX\s*INVOICE.*/i, '').trim();
    }
  }

  // Extract line items across entire document
  const lineItems: DraftLineItem[] = [];
  for (const line of lines) {
    // Don't double-parse the supplier header line as a line item
    if (supplierName && line.toLowerCase().includes(supplierName.toLowerCase()) && !/\d+\.\d{2}/.test(line)) {
      continue;
    }
    const parsed = parseSingleLineItem(line);
    if (parsed) {
      lineItems.push(parsed);
    }
  }

  // Fallback for Medicine Pack / Barcode / Minimal Cropped Table where lines have text + numbers split across lines
  if (lineItems.length === 0 && lines.length > 0) {
    const fullText = lines.join(' ');
    const mrpMatch = fullText.match(/M\.?R\.?P\.?\s*[:\-]?\s*(?:Rs\.?|₹)?\s*(\d+(?:\.\d{1,2})?)/i);
    const expMatch = fullText.match(/(?:EXP\.?|EXPIRY)\s*[:\-]?\s*((?:0?[1-9]|1[0-2])[\/\-](?:20\d{2}|\d{2}))/i);
    const batchMatch = fullText.match(/(?:B\.?\s*NO\.?|BATCH)\s*[:\-]?\s*([A-Z0-9\-]{3,14})/i);

    if (scanMode === 'Medicine Pack' || scanMode === 'Barcode' || mrpMatch || batchMatch || expMatch) {
      const candidateName =
        lines.find((l) => /[A-Za-z]{3,}/.test(l) && !isHeaderOrSummaryLine(l)) || lines[0];
      lineItems.push({
        medicineName: candidateName.slice(0, 80),
        manufacturer: '',
        pack: '',
        batchNo: batchMatch ? batchMatch[1] : '',
        expiry: expMatch ? normalizeExpiry(expMatch[1]) : '',
        qty: 1,
        freeQty: 0,
        mrp: mrpMatch ? Number(mrpMatch[1]) || 0 : 0,
        purchaseRate: 0,
        discountPercent: 0,
        gstPercent: 12,
        hsnCode: '',
        rackLocation: '',
      });
    } else {
      // Last-resort partial-table fallback: extract any text lines containing letters so user never hits a dead end
      const textRows = lines
        .filter((l) => !isHeaderOrSummaryLine(l) && /[A-Za-z]{3,}/.test(l) && l.length >= 3)
        .slice(0, 12);
      for (const row of textRows) {
        const nums = Array.from(row.matchAll(/\b(\d+(?:\.\d{1,2})?)\b/g)).map((m) => Number(m[1]));
        const cleanedName = row.replace(/\b\d+(?:\.\d{1,2})?\b/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleanedName.length >= 3) {
          lineItems.push({
            medicineName: cleanedName.slice(0, 80),
            manufacturer: '',
            pack: '',
            batchNo: '',
            expiry: '',
            qty: nums.length >= 2 && nums[0] >= 1 && nums[0] <= 1000 ? Math.round(nums[0]) : 1,
            freeQty: 0,
            mrp: 0,
            purchaseRate: nums.length >= 1 ? nums[nums.length - 1] : 0,
            discountPercent: 0,
            gstPercent: 12,
            hsnCode: '',
            rackLocation: '',
          });
        }
      }
    }
  }

  return {
    supplierName,
    supplierInvoiceNo,
    invoiceDate: invoiceDate || '05/12/2026',
    confidence: Math.max(45, Math.min(96, Math.round(ocrConfidence || 72))),
    lineItems,
  };
}

/**
 * Runs 100% on-device OCR via Tesseract.js (works in standalone Android APK & offline browser).
 */
export async function runOfflineBillOcr(
  imageDataUrl: string,
  scanMode: 'Purchase Invoice' | 'Medicine Pack' | 'Barcode',
  onProgress?: OfflineOcrProgressCallback
): Promise<{ draft: ScannedPurchaseDraft; rawText: string }> {
  onProgress?.(8, 'Enhancing bill image contrast...');
  const processedUrl = await preprocessImageForOcr(imageDataUrl);

  onProgress?.(18, 'Loading on-device OCR engine...');
  const { recognize } = await import('tesseract.js');

  const result = await recognize(processedUrl, 'eng', {
    logger: (m) => {
      if (m.status === 'loading tesseract core') {
        onProgress?.(25, 'Initializing OCR engine...');
      } else if (m.status === 'loading language traineddata') {
        onProgress?.(40, 'Loading English OCR dictionary...');
      } else if (m.status === 'recognizing text') {
        const pct = Math.round(45 + (m.progress || 0) * 50);
        onProgress?.(pct, `Reading bill text (${Math.round((m.progress || 0) * 100)}%)...`);
      }
    },
  });

  onProgress?.(98, 'Parsing extracted line items...');
  const rawText = result.data.text || '';
  const confidence = result.data.confidence || 72;
  const draft = parseOcrTextToPurchaseDraft(rawText, confidence, scanMode);

  onProgress?.(100, 'Complete');
  return { draft, rawText };
}
