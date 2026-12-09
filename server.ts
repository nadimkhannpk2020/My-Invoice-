import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in environment settings to enable AI Bill Scanning.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
  } catch {
    // Fallback: locate outermost JSON object in case prose wrapped the JSON
  }

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1));
      if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiScannerConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/scan-document', async (req, res) => {
    try {
      const { imageBase64, mimeType, scanMode } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        scanMode?: string;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing image or PDF data in request. Please capture or upload a file again.' });
        return;
      }

      const ai = getAiClient();
      const modeHint =
        scanMode === 'Medicine Pack'
          ? 'This is a product or medicine strip/box photo. Extract brand/item name, generic salt or specs, manufacturer, pack size, batch number, expiry MM/YYYY, MRP, purchase rate if shown, and barcode/HSN if visible.'
          : scanMode === 'Barcode'
            ? 'This is a barcode/label photo. Extract barcode value, product/medicine name, batch number, expiry, pack, and MRP if visible.'
            : 'This is a supplier purchase invoice, receipt, OR a cropped/partial table of items (pharmaceutical, general supplies, grocery, hardware, or auto parts). IMPORTANT: Even if the photo is tightly cropped to ONLY an item table without a supplier name, invoice header, batch, expiry, or HSN columns, extract EVERY visible item row flexibly with whatever columns exist (item/medicine name, qty, rate, MRP, discount, GST, or line total/amount).';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            {
              text: `${modeHint} Return structured JSON strictly matching the schema. Use empty strings or 0 when a field is not visible or cropped out. Never reject a cropped partial table just because header fields or pharma fields are missing.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are an accurate Indian GST invoice, purchase bill, and partial-table OCR extraction engine for pharmaceutical, general supply, and retail/wholesale businesses. Extract exact numbers and text visible in the image, including cropped/partial item tables that only show item name, qty, rate, MRP, or amount. Never invent or hallucinate items not in the image.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING, description: 'Supplier, distributor, or manufacturer name (empty if cropped out)' },
              supplierInvoiceNo: { type: Type.STRING, description: 'Supplier invoice number or bill ref (empty if cropped out)' },
              invoiceDate: { type: Type.STRING, description: 'Date in DD/MM/YYYY format (empty if not visible)' },
              confidence: { type: Type.NUMBER, description: 'Estimated OCR confidence percentage from 0 to 100' },
              lineItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    medicineName: { type: Type.STRING, description: 'Medicine or product item name' },
                    manufacturer: { type: Type.STRING, description: 'Manufacturer or brand name if visible' },
                    pack: { type: Type.STRING, description: 'Pack size such as 1x10, 1x15, 100ml, 1 Pc' },
                    batchNo: { type: Type.STRING, description: 'Batch or lot number if shown' },
                    expiry: { type: Type.STRING, description: 'Expiry in MM/YYYY format if shown' },
                    qty: { type: Type.NUMBER, description: 'Billed quantity (default 1 if not shown)' },
                    freeQty: { type: Type.NUMBER, description: 'Free / scheme quantity if shown, else 0' },
                    mrp: { type: Type.NUMBER, description: 'MRP per pack/unit if shown, else 0' },
                    purchaseRate: { type: Type.NUMBER, description: 'Unit purchase rate / PTR / price if shown, else 0' },
                    lineTotal: { type: Type.NUMBER, description: 'Row total/amount if shown, else 0' },
                    discountPercent: { type: Type.NUMBER, description: 'Trade or item discount percentage if shown, else 0' },
                    gstPercent: { type: Type.NUMBER, description: 'Total GST % (CGST+SGST or IGST), e.g., 5, 12, 18, 28' },
                    hsnCode: { type: Type.STRING, description: 'HSN/SAC code if shown' },
                    rackLocation: { type: Type.STRING, description: 'Rack or shelf location if printed, else empty string' },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = response.text ?? '{}';
      const parsed = extractJsonObject(rawText);
      if (!parsed) {
        res.status(422).json({
          error:
            'AI Vision returned an unreadable format for this photo. Please capture a sharper, straight-on image and tap Retry.',
        });
        return;
      }

      const toNum = (v: unknown): number => {
        if (typeof v === 'string') {
          const cleaned = v.replace(/[₹,%\s]/g, '');
          const n = Number(cleaned);
          return Number.isFinite(n) && n >= 0 ? n : 0;
        }
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };
      const toStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : v != null ? String(v).trim() : '');

      const rawItems = Array.isArray(parsed.lineItems)
        ? parsed.lineItems
        : Array.isArray(parsed.items)
          ? parsed.items
          : Array.isArray(parsed.products)
            ? parsed.products
            : [];

      const lineItems = rawItems
        .map((item: unknown) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const qty = toNum(rec.qty ?? rec.quantity) || 1;
          const lineTotal = toNum(rec.lineTotal ?? rec.amount ?? rec.total);
          let purchaseRate = toNum(rec.purchaseRate ?? rec.rate ?? rec.ptr ?? rec.price);
          if (purchaseRate === 0 && lineTotal > 0 && qty > 0) {
            purchaseRate = Number((lineTotal / qty).toFixed(2));
          }
          return {
            medicineName: toStr(rec.medicineName ?? rec.itemName ?? rec.productName ?? rec.name ?? rec.description),
            manufacturer: toStr(rec.manufacturer ?? rec.brand ?? rec.mfg),
            pack: toStr(rec.pack ?? rec.packing ?? rec.unit),
            batchNo: toStr(rec.batchNo ?? rec.batch),
            expiry: toStr(rec.expiry ?? rec.expDate ?? rec.exp),
            qty,
            freeQty: toNum(rec.freeQty ?? rec.free),
            mrp: toNum(rec.mrp),
            purchaseRate,
            discountPercent: toNum(rec.discountPercent ?? rec.discount ?? rec.discPercent),
            gstPercent: toNum(rec.gstPercent ?? rec.gst ?? rec.taxPercent),
            hsnCode: toStr(rec.hsnCode ?? rec.hsn),
            rackLocation: toStr(rec.rackLocation ?? rec.rack),
          };
        })
        .filter((it) => Boolean(it.medicineName || it.purchaseRate > 0 || it.mrp > 0));

      const supplierName = toStr(parsed.supplierName ?? parsed.supplier);
      const supplierInvoiceNo = toStr(parsed.supplierInvoiceNo ?? parsed.invoiceNo ?? parsed.billNo);
      const invoiceDate = toStr(parsed.invoiceDate ?? parsed.date);

      if (lineItems.length === 0 && !supplierName && !supplierInvoiceNo) {
        res.status(422).json({
          error:
            'No readable line items were detected in this image. Please capture a clearer, well-lit photo of the supplier bill or tap Add Row to enter manually.',
        });
        return;
      }

      const confidenceRaw = Number(parsed.confidence);
      const confidence =
        Number.isFinite(confidenceRaw) && confidenceRaw > 0
          ? Math.min(100, Math.round(confidenceRaw))
          : lineItems.length > 0
            ? 92
            : 65;

      res.json({
        supplierName,
        supplierInvoiceNo,
        invoiceDate,
        confidence,
        lineItems,
      });
    } catch (err: unknown) {
      const typedErr = err as Error & { status?: number; statusCode?: number; code?: string };
      const rawMsg = typedErr?.message || 'Failed to analyze document with Gemini AI.';
      const lower = rawMsg.toLowerCase();

      if (typedErr?.statusCode === 503 || lower.includes('gemini_api_key')) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in environment settings to enable AI Bill Scanning.',
        });
        return;
      }
      if (
        typedErr?.status === 401 ||
        typedErr?.status === 403 ||
        lower.includes('api key not valid') ||
        lower.includes('api_key_invalid') ||
        lower.includes('permission denied')
      ) {
        res.status(401).json({
          error: 'Gemini API authentication failed (invalid or restricted API key). Please verify GEMINI_API_KEY.',
        });
        return;
      }
      if (
        typedErr?.status === 429 ||
        lower.includes('resource_exhausted') ||
        lower.includes('quota') ||
        lower.includes('rate limit')
      ) {
        res.status(429).json({
          error: 'Gemini API rate limit reached. Please wait a few seconds and tap Retry Scan.',
        });
        return;
      }
      if (
        lower.includes('fetch failed') ||
        lower.includes('econnrefused') ||
        lower.includes('etimedout') ||
        lower.includes('network')
      ) {
        res.status(502).json({
          error: 'Could not reach Gemini AI Vision service. Check internet connectivity and tap Retry Scan.',
        });
        return;
      }
      res.status(500).json({ error: rawMsg });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MY INVOICE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
