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
          ? 'This is a medicine strip/box photo. Extract brand name, generic salt, manufacturer, pack size, batch number, expiry MM/YYYY, MRP, and barcode/HSN if visible.'
          : scanMode === 'Barcode'
            ? 'This is a barcode/label photo. Extract barcode value, product name, batch number, expiry, and MRP if visible.'
            : 'This is a pharmaceutical purchase invoice or supplier bill. Extract supplier name, supplier invoice number, invoice date, GSTIN, and every line item with medicine name, manufacturer, pack, batch number, expiry (MM/YYYY), quantity, free quantity, MRP, purchase rate, GST %, and HSN code.';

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
              text: `${modeHint} Return structured JSON strictly matching the schema. Use empty strings or 0 when a field is not legible.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are an accurate pharmaceutical OCR & invoice extraction engine for Indian pharma distributors. Never invent line items that are not in the image.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              supplierName: { type: Type.STRING, description: 'Supplier or manufacturer name' },
              supplierInvoiceNo: { type: Type.STRING, description: 'Supplier invoice number or label ref' },
              invoiceDate: { type: Type.STRING, description: 'Date in DD/MM/YYYY format' },
              confidence: { type: Type.NUMBER, description: 'Estimated OCR confidence percentage from 0 to 100' },
              lineItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    medicineName: { type: Type.STRING },
                    manufacturer: { type: Type.STRING },
                    pack: { type: Type.STRING },
                    batchNo: { type: Type.STRING },
                    expiry: { type: Type.STRING },
                    qty: { type: Type.NUMBER },
                    freeQty: { type: Type.NUMBER },
                    mrp: { type: Type.NUMBER },
                    purchaseRate: { type: Type.NUMBER },
                    gstPercent: { type: Type.NUMBER },
                    hsnCode: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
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
