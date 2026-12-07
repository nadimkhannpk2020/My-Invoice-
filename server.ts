import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/scan-document', async (req, res) => {
    try {
      const { imageBase64, mimeType, scanMode } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        scanMode?: string;
      };

      if (!imageBase64 || !mimeType) {
        res.status(400).json({ error: 'Missing imageBase64 or mimeType in request body.' });
        return;
      }

      const ai = getAiClient();
      const modeHint =
        scanMode === 'Medicine Pack'
          ? 'This is a product or medicine strip/box photo. Extract brand/item name, generic salt or specs, manufacturer, pack size, batch number, expiry MM/YYYY, MRP, purchase rate if shown, and barcode/HSN if visible.'
          : scanMode === 'Barcode'
            ? 'This is a barcode/label photo. Extract barcode value, product/medicine name, batch number, expiry, pack, and MRP if visible.'
            : 'This is a supplier purchase invoice or bill (pharmaceutical, general supplies, or auto parts). Extract supplier name, supplier invoice number, invoice date (DD/MM/YYYY), and EVERY line item with item/medicine name, manufacturer/brand, pack size, batch number, expiry (MM/YYYY), quantity, free quantity, MRP, purchase rate, discount %, GST %, HSN code, and rack/shelf location if printed.';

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
              text: `${modeHint} Return structured JSON strictly matching the schema. Use empty strings or 0 when a field is not visible or not legible. If the image is blank, blurry, or contains no readable bill/product items, return an empty lineItems array.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are an accurate Indian GST invoice & purchase bill OCR extraction engine for pharmaceutical, general supply, and auto-parts distributors. Extract exact numbers and text visible in the document. Never invent or hallucinate line items that are not in the image.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING, description: 'Supplier, distributor, or manufacturer name' },
              supplierInvoiceNo: { type: Type.STRING, description: 'Supplier invoice number or bill ref' },
              invoiceDate: { type: Type.STRING, description: 'Date in DD/MM/YYYY format' },
              confidence: { type: Type.NUMBER, description: 'Estimated OCR confidence percentage from 0 to 100' },
              lineItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    medicineName: { type: Type.STRING, description: 'Medicine or product item name' },
                    manufacturer: { type: Type.STRING, description: 'Manufacturer or brand name' },
                    pack: { type: Type.STRING, description: 'Pack size such as 1x10, 1x15, 100ml, 1 Pc' },
                    batchNo: { type: Type.STRING, description: 'Batch or lot number if shown' },
                    expiry: { type: Type.STRING, description: 'Expiry in MM/YYYY format if shown' },
                    qty: { type: Type.NUMBER, description: 'Billed quantity' },
                    freeQty: { type: Type.NUMBER, description: 'Free / scheme quantity if shown, else 0' },
                    mrp: { type: Type.NUMBER, description: 'MRP per pack/unit' },
                    purchaseRate: { type: Type.NUMBER, description: 'Purchase rate / PTR per pack/unit' },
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

      const rawText = (response.text ?? '{}')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(422).json({
          error: 'Could not interpret the scanned bill cleanly. Please capture a sharper, well-lit image and try again.',
        });
        return;
      }

      const toNum = (v: unknown): number => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };
      const toStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

      const rawItems = Array.isArray(parsed.lineItems) ? parsed.lineItems : [];
      const lineItems = rawItems
        .map((item: unknown) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            medicineName: toStr(rec.medicineName),
            manufacturer: toStr(rec.manufacturer),
            pack: toStr(rec.pack),
            batchNo: toStr(rec.batchNo),
            expiry: toStr(rec.expiry),
            qty: toNum(rec.qty) || 1,
            freeQty: toNum(rec.freeQty),
            mrp: toNum(rec.mrp),
            purchaseRate: toNum(rec.purchaseRate),
            discountPercent: toNum(rec.discountPercent),
            gstPercent: toNum(rec.gstPercent),
            hsnCode: toStr(rec.hsnCode),
            rackLocation: toStr(rec.rackLocation),
          };
        })
        .filter((it) => Boolean(it.medicineName || it.purchaseRate > 0 || it.mrp > 0));

      if (lineItems.length === 0) {
        res.status(422).json({
          error:
            'No readable line items were detected in this image. Please capture a clearer, well-lit photo of the supplier bill or enter items manually.',
        });
        return;
      }

      const confidenceRaw = Number(parsed.confidence);
      const confidence =
        Number.isFinite(confidenceRaw) && confidenceRaw > 0
          ? Math.min(100, Math.round(confidenceRaw))
          : 92;

      res.json({
        supplierName: toStr(parsed.supplierName),
        supplierInvoiceNo: toStr(parsed.supplierInvoiceNo),
        invoiceDate: toStr(parsed.invoiceDate),
        confidence,
        lineItems,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to analyze document with Gemini AI.';
      res.status(500).json({ error: message });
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
