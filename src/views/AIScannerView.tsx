import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { ScannedPurchaseDraft } from '../types';
import { runOfflineBillOcr } from '../utils/offlineBillOcr';
import { triggerHaptic } from '../utils/haptics';

type ScanMode = 'Purchase Invoice' | 'Medicine Pack' | 'Barcode';
type ScanEnginePreference = 'auto' | 'offline';
type DraftLineItem = ScannedPurchaseDraft['lineItems'][number];

const EMPTY_DRAFT: ScannedPurchaseDraft = {
  supplierName: '',
  supplierInvoiceNo: '',
  invoiceDate: '05/12/2026',
  confidence: 0,
  lineItems: [],
};

function createBlankLineItem(): DraftLineItem {
  return {
    medicineName: '',
    manufacturer: '',
    pack: '',
    batchNo: '',
    expiry: '',
    qty: 1,
    freeQty: 0,
    mrp: 0,
    purchaseRate: 0,
    discountPercent: 0,
    gstPercent: 12,
    hsnCode: '',
    rackLocation: '',
  };
}

function createSampleInvoiceImageBase64(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 920;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#001539';
  ctx.fillRect(0, 0, canvas.width, 64);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('CIPLA HEALTHCARE DEPOT — TAX INVOICE', 24, 40);

  ctx.fillStyle = '#1B1B1F';
  ctx.font = '14px monospace';
  ctx.fillText('Supplier Inv No: CPL/MH/88412    Date: 05/12/2026    GSTIN: 27AAACC1450K1Z8', 24, 96);

  ctx.strokeStyle = '#C4C6D0';
  ctx.beginPath();
  ctx.moveTo(24, 114);
  ctx.lineTo(896, 114);
  ctx.stroke();

  ctx.font = 'bold 13px sans-serif';
  ctx.fillText(
    'Item Name               Pack   Batch      Exp      Qty+Free  MRP     Rate    Disc%  GST   HSN',
    24,
    142
  );

  ctx.font = '14px monospace';
  ctx.fillText(
    'Azithral 500mg Tab      1x5    AZ7712K    09/2028  200+20    131.00  89.40   5%     12%   30042019',
    24,
    180
  );
  ctx.fillText(
    'Telma 40mg Tab          1x15   TL3091B    06/2028  150+15    224.00  152.00  2%     12%   30049099',
    24,
    216
  );

  ctx.fillStyle = '#006A69';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Net Total: Rs. 43,922.00', 650, 296);

  return canvas.toDataURL('image/png').split(',')[1] || '';
}

async function compressImageDataUrl(
  dataUrl: string,
  maxDim = 1600,
  quality = 0.85
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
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
        reject(new Error('Unable to prepare image for scanning.'));
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL('image/jpeg', quality);
      const base64 = compressed.split(',')[1] || '';
      resolve({ dataUrl: compressed, base64, mimeType: 'image/jpeg' });
    };
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = dataUrl;
  });
}

export const AIScannerView: React.FC = () => {
  const { navigate, setScannedDraft, showToast, isPharmacy, itemNameLabel } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastPayloadRef = useRef<{ base64: string; mimeType: string; mode: ScanMode } | null>(null);

  const [scanMode, setScanMode] = useState<ScanMode>('Purchase Invoice');
  const [scanEnginePref, setScanEnginePref] = useState<ScanEnginePreference>('auto');
  const [activeEngineLabel, setActiveEngineLabel] = useState<string>('');
  const [ocrProgress, setOcrProgress] = useState<{ pct: number; stage: string } | null>(null);
  const [rawOcrText, setRawOcrText] = useState<string>('');
  const [showRawOcr, setShowRawOcr] = useState<boolean>(false);
  const [draft, setDraft] = useState<ScannedPurchaseDraft>(structuredClone(EMPTY_DRAFT));
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isPdfPreview, setIsPdfPreview] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [hasScanned, setHasScanned] = useState<boolean>(false);

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraStarting, setCameraStarting] = useState<boolean>(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');

  const stopLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const startLiveCamera = async (facing: 'environment' | 'user' = cameraFacing) => {
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      nativeCameraInputRef.current?.click();
      return;
    }

    stopLiveCamera();
    setCameraStarting(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraActive(true);
      setPreviewDataUrl(null);
      setIsPdfPreview(false);
      requestAnimationFrame(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {
            // Autoplay handled by muted + playsInline
          });
        }
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Camera permission denied';
      setScanError(
        `Live camera unavailable (${errMsg}). You can still capture with Device Camera or upload a photo/PDF below.`
      );
      setCameraActive(false);
    } finally {
      setCameraStarting(false);
    }
  };

  const handleFlipCamera = () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (cameraActive) {
      startLiveCamera(nextFacing);
    }
  };

  const runLocalOfflineScan = async (
    base64: string,
    mimeType: string,
    mode: ScanMode,
    fallbackNote?: string
  ) => {
    if (mimeType === 'application/pdf') {
      setScanError(
        fallbackNote ||
          'PDF scanning requires online Gemini AI server connectivity. Take a photo or screenshot of the PDF page to scan offline right inside the APK!'
      );
      setHasScanned(false);
      return;
    }

    const dataUrl = `data:${mimeType};base64,${base64}`;
    setOcrProgress({ pct: 5, stage: 'Starting built-in on-device OCR...' });
    const { draft: ocrDraft, rawText } = await runOfflineBillOcr(dataUrl, mode, (pct, stage) => {
      setOcrProgress({ pct, stage });
    });
    setRawOcrText(rawText);

    if (ocrDraft.lineItems.length === 0 && !ocrDraft.supplierName && !ocrDraft.supplierInvoiceNo) {
      setDraft({
        ...structuredClone(EMPTY_DRAFT),
        lineItems: [createBlankLineItem()],
      });
      setHasScanned(false);
      setActiveEngineLabel('Offline On-Device OCR');
      setScanError(
        'Could not detect clear text in this image. Ensure good lighting and straight angle, or edit the blank row below.'
      );
      return;
    }

    setDraft({
      ...ocrDraft,
      lineItems: ocrDraft.lineItems.length > 0 ? ocrDraft.lineItems : [createBlankLineItem()],
    });
    setHasScanned(true);
    setActiveEngineLabel('Offline On-Device OCR (Works in APK)');
    setScanError(null);
    triggerHaptic('success');
    showToast(
      `Extracted ${ocrDraft.lineItems.length} item(s) via On-Device OCR — verify before loading`
    );
  };

  const runGeminiScan = async (base64: string, mimeType: string, mode: ScanMode) => {
    lastPayloadRef.current = { base64, mimeType, mode };
    setScanning(true);
    setScanError(null);
    setOcrProgress(null);
    setRawOcrText('');

    const configuredApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim()?.replace(/\/+$/, '') || '';
    const isStandaloneNativeApk = Capacitor.isNativePlatform() && !configuredApiBase;
    const useOfflineDirectly = scanEnginePref === 'offline' || isStandaloneNativeApk;

    try {
      if (useOfflineDirectly) {
        await runLocalOfflineScan(base64, mimeType, mode);
        return;
      }

      setOcrProgress({ pct: 25, stage: 'Analyzing bill with Gemini AI Vision...' });
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);

      let resp: Response;
      try {
        resp = await fetch(`${configuredApiBase}/api/scan-document`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            imageBase64: base64,
            mimeType,
            scanMode: mode,
          }),
        });
      } finally {
        window.clearTimeout(timeoutId);
      }

      const contentType = resp.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await resp.json().catch(() => ({ error: 'Invalid JSON returned by AI scanner service.' }))
        : { error: `AI Scanner server returned HTTP ${resp.status}.` };

      if (!resp.ok) {
        // Automatic seamless fallback to On-Device Offline OCR for images!
        if (mimeType !== 'application/pdf') {
          await runLocalOfflineScan(base64, mimeType, mode);
          return;
        }
        throw new Error(data.error || `Document analysis failed (HTTP ${resp.status}).`);
      }

      const extractedItems: DraftLineItem[] = Array.isArray(data.lineItems)
        ? data.lineItems.map((li: Partial<DraftLineItem>) => ({
            medicineName: String(li.medicineName || '').trim(),
            manufacturer: String(li.manufacturer || '').trim(),
            pack: String(li.pack || '').trim(),
            batchNo: String(li.batchNo || '').trim(),
            expiry: String(li.expiry || '').trim(),
            qty: Number(li.qty) > 0 ? Number(li.qty) : 1,
            freeQty: Number(li.freeQty) >= 0 ? Number(li.freeQty) : 0,
            mrp: Number(li.mrp) >= 0 ? Number(li.mrp) : 0,
            purchaseRate: Number(li.purchaseRate) >= 0 ? Number(li.purchaseRate) : 0,
            discountPercent: Number(li.discountPercent) >= 0 ? Number(li.discountPercent) : 0,
            gstPercent: Number(li.gstPercent) >= 0 ? Number(li.gstPercent) : 0,
            hsnCode: String(li.hsnCode || '').trim(),
            rackLocation: String(li.rackLocation || '').trim(),
          }))
        : [];

      const supplierName = String(data.supplierName || '').trim();
      const supplierInvoiceNo = String(data.supplierInvoiceNo || '').trim();
      const invoiceDate = String(data.invoiceDate || '05/12/2026').trim();

      if (extractedItems.length === 0 && !supplierName && !supplierInvoiceNo) {
        if (mimeType !== 'application/pdf') {
          await runLocalOfflineScan(base64, mimeType, mode);
          return;
        }
        setDraft(structuredClone(EMPTY_DRAFT));
        setHasScanned(false);
        setScanError(
          'No readable line items were detected in this PDF. Please try a clearer photo or tap + Add Row manually.'
        );
        return;
      }

      setDraft({
        supplierName,
        supplierInvoiceNo,
        invoiceDate,
        confidence: typeof data.confidence === 'number' ? data.confidence : 92,
        lineItems: extractedItems.length > 0 ? extractedItems : [createBlankLineItem()],
      });
      setHasScanned(true);
      setActiveEngineLabel('Gemini AI Vision');
      triggerHaptic('success');
      showToast(
        extractedItems.length > 0
          ? `Extracted ${extractedItems.length} line item(s) — review before loading`
          : 'Extracted bill header — add line items below before loading'
      );
    } catch (err: unknown) {
      // Seamless automatic fallback to Built-In On-Device OCR on network/backend errors!
      if (mimeType !== 'application/pdf') {
        try {
          await runLocalOfflineScan(base64, mimeType, mode);
          return;
        } catch (ocrErr: unknown) {
          const ocrMsg = ocrErr instanceof Error ? ocrErr.message : 'Offline OCR failed.';
          setScanError(`On-device OCR could not read this photo (${ocrMsg}). Tap + Add Row or Retry Scan.`);
          setHasScanned(false);
          return;
        }
      }
      const rawMsg = err instanceof Error ? err.message : '';
      const msg =
        rawMsg.toLowerCase().includes('failed to fetch') || rawMsg.toLowerCase().includes('abort')
          ? 'Online AI server unreachable for PDF. Take a screenshot/photo of the bill to scan offline on-device.'
          : rawMsg || 'Unable to analyze this bill. Please check lighting and tap Retry Scan.';
      setScanError(msg);
      setHasScanned(false);
    } finally {
      setScanning(false);
      setOcrProgress(null);
    }
  };

  const handleRetryScan = () => {
    const last = lastPayloadRef.current;
    if (!last || scanning) return;
    triggerHaptic('tap');
    runGeminiScan(last.base64, last.mimeType, last.mode);
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, width, height);
    const rawDataUrl = canvas.toDataURL('image/jpeg', 0.92);

    stopLiveCamera();
    setIsPdfPreview(false);

    try {
      const { dataUrl, base64, mimeType } = await compressImageDataUrl(rawDataUrl, 1600, 0.85);
      setPreviewDataUrl(dataUrl);
      if (base64) {
        await runGeminiScan(base64, mimeType, scanMode);
      }
    } catch (err: unknown) {
      setScanError(err instanceof Error ? err.message : 'Failed to process captured photo.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    stopLiveCamera();
    setScanError(null);

    if (file.size > 15 * 1024 * 1024) {
      setScanError('Selected file is larger than 15 MB. Please upload a smaller image or PDF.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const result = String(reader.result || '');
      if (!result) {
        setScanError('Unable to read the selected file.');
        return;
      }

      if (file.type === 'application/pdf') {
        setIsPdfPreview(true);
        setPreviewDataUrl(result);
        const base64 = result.split(',')[1];
        if (base64) {
          await runGeminiScan(base64, 'application/pdf', scanMode);
        }
        return;
      }

      try {
        setIsPdfPreview(false);
        const { dataUrl, base64, mimeType } = await compressImageDataUrl(result, 1600, 0.85);
        setPreviewDataUrl(dataUrl);
        if (base64) {
          await runGeminiScan(base64, mimeType, scanMode);
        }
      } catch (err: unknown) {
        setScanError(err instanceof Error ? err.message : 'Unsupported image format.');
      }
    };
    reader.onerror = () => {
      setScanError('Could not read the selected file from device.');
    };
    reader.readAsDataURL(file);
  };

  const handleTestSampleBill = () => {
    stopLiveCamera();
    setIsPdfPreview(false);
    const base64 = createSampleInvoiceImageBase64();
    if (!base64) return;
    setPreviewDataUrl(`data:image/png;base64,${base64}`);
    runGeminiScan(base64, 'image/png', scanMode);
  };

  const handleRetake = () => {
    setPreviewDataUrl(null);
    setIsPdfPreview(false);
    setScanError(null);
    startLiveCamera(cameraFacing);
  };

  const updateLineItem = (idx: number, patch: Partial<DraftLineItem>) => {
    setDraft((prev) => {
      const next = [...prev.lineItems];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, lineItems: next };
    });
  };

  const removeLineItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, i) => i !== idx),
    }));
  };

  const addEmptyRow = () => {
    setDraft((prev) => ({
      ...prev,
      lineItems: [...prev.lineItems, createBlankLineItem()],
    }));
  };

  const handleVerifyAndLoad = () => {
    const validItems = draft.lineItems.filter((li) => li.medicineName.trim().length > 0);
    if (validItems.length === 0) {
      setScanError('Scan a supplier bill or add at least one item name before loading into Purchase Entry.');
      return;
    }
    stopLiveCamera();
    setScannedDraft({
      ...draft,
      lineItems: validItems,
    });
    navigate('purchase-entry');
  };

  const canLoad = !scanning && draft.lineItems.some((li) => li.medicineName.trim().length > 0);

  return (
    <LayoutShell
      title="AI Bill Scanner"
      subtitle="Camera & Gallery OCR — Review & Load into Purchase"
      backTo="purchase-entry"
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={scanning}
            onClick={() => (cameraActive ? stopLiveCamera() : startLiveCamera(cameraFacing))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {cameraActive ? 'videocam_off' : 'photo_camera'}
            </span>
            <span>{cameraActive ? 'Close Cam' : 'Live Cam'}</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              photo_library
            </span>
            <span>Gallery</span>
          </button>
        </div>
      }
      stickyFooter={
        <div className="flex gap-2.5">
          <button
            type="button"
            disabled={scanning}
            onClick={handleRetake}
            className="px-5 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-label-md disabled:opacity-50"
          >
            Retake
          </button>
          <button
            type="button"
            disabled={!canLoad}
            onClick={handleVerifyAndLoad}
            className="flex-1 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg disabled:opacity-45"
          >
            {scanning
              ? 'Scanning Bill...'
              : `Verify & Load Purchase (${draft.lineItems.length})`}
          </button>
        </div>
      }
    >
      {/* Standard file/gallery picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleFileChange}
        className="hidden"
      />
      {/* Native device camera capture fallback (reliable inside Android WebView / Capacitor) */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Scan Mode & Engine Selector */}
      <div className="flex flex-col gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'Purchase Invoice', label: 'Supplier Bill / Partial Table' },
              { id: 'Medicine Pack', label: isPharmacy ? 'Medicine Pack / Strip' : 'Product Box / Label' },
              { id: 'Barcode', label: 'Barcode / Tag' },
            ] as Array<{ id: ScanMode; label: string }>
          ).map((mode) => {
            const active = scanMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                disabled={scanning}
                onClick={() => {
                  triggerHaptic('tap');
                  setScanMode(mode.id);
                }}
                className={`px-3 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary font-semibold'
                    : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        {/* Dual-Engine Switcher (Works Online & 100% Offline in Android APK) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="material-symbols-outlined text-[16px] text-light-secondary" aria-hidden="true">
              memory
            </span>
            <span>OCR Engine:</span>
          </div>
          <div className="inline-flex p-0.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high border border-light-outline-variant/60">
            <button
              type="button"
              disabled={scanning}
              onClick={() => {
                triggerHaptic('tap');
                setScanEnginePref('auto');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                scanEnginePref === 'auto'
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Auto (AI + APK Offline)
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => {
                triggerHaptic('tap');
                setScanEnginePref('offline');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                scanEnginePref === 'offline'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Offline On-Device OCR
            </button>
          </div>
        </div>
      </div>

      {/* Camera Viewfinder / Image Preview Frame */}
      <section className="relative p-4 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface flex flex-col items-center justify-center gap-3 min-h-[220px] border-2 border-light-secondary overflow-hidden">
        {scanning && (
          <div className="absolute inset-0 z-10 bg-black/80 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2.5 p-4 text-center">
            <span className="w-9 h-9 rounded-full border-3 border-light-secondary border-t-transparent animate-spin" />
            <p className="font-body text-title-sm text-white font-semibold">
              {ocrProgress?.stage || 'Reading Bill Document...'}
            </p>
            {ocrProgress && (
              <div className="w-56 h-2 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-light-secondary transition-all duration-200"
                  style={{ width: `${Math.max(8, Math.min(100, ocrProgress.pct))}%` }}
                />
              </div>
            )}
            <p className="text-body-sm text-white/75">
              Supports full GST bills &amp; cropped partial tables (online AI + offline APK OCR)
            </p>
            {/* Glowing Laser Scan-Line Sweeping Vertically */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 h-1 rounded-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_18px_4px_rgba(52,211,153,0.85)] animate-scanner-laser"
            />
          </div>
        )}

        {cameraActive ? (
          <div className="w-full flex flex-col items-center gap-3">
            <div className="relative w-full max-w-md aspect-[4/3] rounded-lg overflow-hidden bg-black border border-light-secondary/60">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-4 border-2 border-dashed border-light-secondary/80 rounded-md overflow-hidden">
                <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_12px_2px_rgba(52,211,153,0.8)] animate-scanner-laser" />
              </div>
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/65 text-white text-[10px] font-mono">
                LIVE · {scanMode}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={scanning}
                onClick={handleCaptureFrame}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-secondary text-light-on-secondary text-label-md font-semibold shadow-sm"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  camera
                </span>
                <span>Capture &amp; Scan Bill</span>
              </button>
              <button
                type="button"
                onClick={handleFlipCamera}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-white/15 text-white text-label-sm hover:bg-white/25"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  flip_camera_android
                </span>
                <span>Flip</span>
              </button>
              <button
                type="button"
                onClick={stopLiveCamera}
                className="px-3 py-2 rounded-md bg-white/10 text-white text-label-sm hover:bg-white/20"
              >
                Stop
              </button>
            </div>
          </div>
        ) : (
          <>
            {previewDataUrl ? (
              isPdfPreview ? (
                <div className="px-4 py-3 rounded-lg bg-white/10 border border-white/20 flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-headline-sm text-light-secondary" aria-hidden="true">
                    picture_as_pdf
                  </span>
                  <span className="text-body-sm text-white">PDF Bill Uploaded for OCR</span>
                </div>
              ) : (
                <img
                  src={previewDataUrl}
                  alt="Captured bill preview"
                  className="max-h-48 rounded border border-white/20 object-contain"
                />
              )
            ) : (
              <span className="material-symbols-outlined text-display-lg text-light-secondary" aria-hidden="true">
                document_scanner
              </span>
            )}
            <p className="font-body text-title-md text-center">
              {cameraStarting
                ? 'Opening camera viewfinder...'
                : hasScanned
                ? `Scan Complete · ${draft.confidence}% Confidence (${draft.lineItems.length} item${
                    draft.lineItems.length === 1 ? '' : 's'
                  })`
                : previewDataUrl
                ? 'Image Ready — Re-scan or Capture Another Bill'
                : `Scan a ${scanMode} with Camera or Gallery`}
            </p>
            {hasScanned && (draft.supplierName || draft.supplierInvoiceNo || activeEngineLabel) && (
              <div className="flex flex-col items-center gap-1">
                {(draft.supplierName || draft.supplierInvoiceNo) && (
                  <p className="text-body-sm text-light-outline-variant text-center">
                    {[draft.supplierName, draft.supplierInvoiceNo ? `Inv ${draft.supplierInvoiceNo}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {activeEngineLabel && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-emerald-300 text-[11px] font-semibold">
                    Engine: {activeEngineLabel}
                  </span>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                disabled={scanning || cameraStarting}
                onClick={() => startLiveCamera(cameraFacing)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-secondary text-light-on-secondary text-label-sm font-semibold disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  photo_camera
                </span>
                <span>Open Live Camera</span>
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => nativeCameraInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-white/15 text-white text-label-sm hover:bg-white/25 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  add_a_photo
                </span>
                <span>Device Camera</span>
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-md bg-white/15 text-white text-label-sm hover:bg-white/25 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  upload_file
                </span>
                <span>Upload Photo / PDF</span>
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={handleTestSampleBill}
                className="px-3 py-2 rounded-md border border-white/25 text-white text-label-sm hover:bg-white/15 disabled:opacity-50"
              >
                Scan Sample Bill
              </button>
            </div>
          </>
        )}
      </section>

      {scanError && (
        <div className="p-3.5 rounded-xl bg-light-error-container text-light-on-error-container flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-body-sm">
          <div className="flex items-start gap-2">
            <span className="material-symbols-outlined text-title-md shrink-0 mt-0.5" aria-hidden="true">
              error
            </span>
            <span>{scanError}</span>
          </div>
          {lastPayloadRef.current && (
            <button
              type="button"
              disabled={scanning}
              onClick={handleRetryScan}
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-3.5 rounded-lg bg-light-error text-white text-label-sm font-semibold shrink-0 hover:opacity-90 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-body-lg" aria-hidden="true">
                refresh
              </span>
              <span>Retry Scan</span>
            </button>
          )}
        </div>
      )}

      {/* Verification Notice + Optional Raw OCR Inspector */}
      <div className="p-3 rounded-xl bg-warning-container text-on-warning-container flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
              verified_user
            </span>
            <p className="text-body-sm">
              Review &amp; edit extracted bill details below before loading into Purchase Entry.
            </p>
          </div>
          {rawOcrText && (
            <button
              type="button"
              onClick={() => setShowRawOcr((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-black/10 text-[11px] font-bold shrink-0"
            >
              {showRawOcr ? 'Hide Raw OCR' : 'View Raw OCR'}
            </button>
          )}
        </div>
        {showRawOcr && rawOcrText && (
          <pre className="p-2.5 rounded-lg bg-black/10 text-[11px] font-mono whitespace-pre-wrap max-h-40 overflow-y-auto">
            {rawOcrText}
          </pre>
        )}
      </div>

      {/* Editable Extracted Data — Spacious Mobile-First Layout */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-4">
        <h2 className="font-body text-title-sm font-semibold text-light-primary dark:text-dark-primary">
          Extracted Bill Header
        </h2>
        <div className="flex flex-col gap-3.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supplier Name
            </span>
            <input
              type="text"
              placeholder="Extracted supplier..."
              value={draft.supplierName}
              onChange={(e) => setDraft({ ...draft, supplierName: e.target.value })}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Supplier Inv No
              </span>
              <input
                type="text"
                placeholder="e.g. INV/26/104"
                value={draft.supplierInvoiceNo}
                onChange={(e) => setDraft({ ...draft, supplierInvoiceNo: e.target.value })}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Invoice Date
              </span>
              <input
                type="text"
                placeholder="DD/MM/YYYY"
                value={draft.invoiceDate}
                onChange={(e) => setDraft({ ...draft, invoiceDate: e.target.value })}
                className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-[15px]"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <h3 className="font-body text-title-sm font-semibold text-light-primary dark:text-dark-primary">
            Extracted Line Items ({draft.lineItems.length})
          </h3>
          <button
            type="button"
            onClick={addEmptyRow}
            className="inline-flex items-center gap-1 min-h-[40px] px-3.5 rounded-xl border border-light-primary/40 text-light-primary dark:text-dark-primary text-label-md font-semibold hover:bg-light-primary/5"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>Add Row</span>
          </button>
        </div>

        {draft.lineItems.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-light-outline-variant dark:border-dark-outline-variant text-center flex flex-col items-center gap-1.5 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <span className="material-symbols-outlined text-headline-sm opacity-60" aria-hidden="true">
              receipt_long
            </span>
            <p className="font-medium text-light-on-surface dark:text-dark-on-surface">
              No bill items scanned yet
            </p>
            <p className="text-label-sm">
              Capture a supplier bill using Live Camera, Device Camera, Upload Photo/PDF, or test with Scan Sample Bill.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {draft.lineItems.map((li, idx) => {
              const discPct = li.discountPercent || 0;
              const baseAfterDisc = li.qty * li.purchaseRate * (1 - discPct / 100);
              const lineTotal = baseAfterDisc * (1 + (li.gstPercent || 0) / 100);
              const cellInputCls =
                'w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-light-outline-variant/80 dark:border-dark-outline-variant bg-white dark:bg-dark-surface text-[15px] text-light-on-surface dark:text-dark-on-surface';
              const cellLabelCls =
                'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';
              return (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3.5 tabular-nums"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <span className="inline-flex items-center gap-1.5 text-label-md font-bold text-light-primary dark:text-dark-primary">
                      <span className="w-6 h-6 rounded-md bg-light-primary/10 dark:bg-dark-primary/20 inline-flex items-center justify-center font-mono text-label-sm">
                        {idx + 1}
                      </span>
                      <span>Item #{idx + 1}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-headline text-title-md text-light-primary dark:text-dark-primary">
                        ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeLineItem(idx)}
                        title="Remove line item"
                        className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-light-error hover:bg-light-error-container/50"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Full-width Item Name */}
                  <label className="flex flex-col gap-1.5">
                    <span className={cellLabelCls}>{itemNameLabel}</span>
                    <input
                      type="text"
                      placeholder={itemNameLabel}
                      value={li.medicineName}
                      onChange={(e) => updateLineItem(idx, { medicineName: e.target.value })}
                      className={`${cellInputCls} font-semibold`}
                    />
                  </label>

                  {/* Pack + HSN */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Pack</span>
                      <input
                        type="text"
                        placeholder="1x10"
                        value={li.pack}
                        onChange={(e) => updateLineItem(idx, { pack: e.target.value })}
                        className={cellInputCls}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>HSN Code</span>
                      <input
                        type="text"
                        placeholder="30049099"
                        value={li.hsnCode}
                        onChange={(e) => updateLineItem(idx, { hsnCode: e.target.value })}
                        className={`${cellInputCls} font-mono`}
                      />
                    </label>
                  </div>

                  {/* Batch + Expiry */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Batch No (Opt)</span>
                      <input
                        type="text"
                        placeholder="Batch No"
                        value={li.batchNo}
                        onChange={(e) => updateLineItem(idx, { batchNo: e.target.value })}
                        className={`${cellInputCls} font-mono`}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Expiry (Opt)</span>
                      <input
                        type="text"
                        placeholder="MM/YYYY"
                        value={li.expiry}
                        onChange={(e) => updateLineItem(idx, { expiry: e.target.value })}
                        className={`${cellInputCls} font-mono`}
                      />
                    </label>
                  </div>

                  {/* Qty + Free Qty */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Qty</span>
                      <input
                        type="number"
                        min={0}
                        value={li.qty}
                        onChange={(e) => updateLineItem(idx, { qty: Math.max(0, Number(e.target.value)) })}
                        className={`${cellInputCls} font-semibold`}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Free Qty</span>
                      <input
                        type="number"
                        min={0}
                        value={li.freeQty}
                        onChange={(e) => updateLineItem(idx, { freeQty: Math.max(0, Number(e.target.value)) })}
                        className={cellInputCls}
                      />
                    </label>
                  </div>

                  {/* MRP + Purchase Rate */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>MRP (₹)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={li.mrp}
                        onChange={(e) => updateLineItem(idx, { mrp: Math.max(0, Number(e.target.value)) })}
                        className={cellInputCls}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Purchase Rate (₹)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={li.purchaseRate}
                        onChange={(e) => updateLineItem(idx, { purchaseRate: Math.max(0, Number(e.target.value)) })}
                        className={`${cellInputCls} font-semibold`}
                      />
                    </label>
                  </div>

                  {/* Disc % + GST % */}
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>Disc %</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={li.discountPercent || 0}
                        onChange={(e) =>
                          updateLineItem(idx, { discountPercent: Math.max(0, Math.min(100, Number(e.target.value))) })
                        }
                        className={cellInputCls}
                      />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={cellLabelCls}>GST %</span>
                      <input
                        type="number"
                        min={0}
                        max={28}
                        value={li.gstPercent}
                        onChange={(e) => updateLineItem(idx, { gstPercent: Math.max(0, Number(e.target.value)) })}
                        className={cellInputCls}
                      />
                    </label>
                  </div>

                  {/* Rack / Shelf Location */}
                  <label className="flex flex-col gap-1.5">
                    <span className={cellLabelCls}>Rack / Shelf Location (Opt)</span>
                    <input
                      type="text"
                      placeholder="e.g. R1-A, Shelf 3"
                      value={li.rackLocation || ''}
                      onChange={(e) => updateLineItem(idx, { rackLocation: e.target.value.toUpperCase() })}
                      className={`${cellInputCls} font-mono uppercase`}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </LayoutShell>
  );
};
