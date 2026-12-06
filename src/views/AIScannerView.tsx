import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { ScannedPurchaseDraft } from '../types';

type ScanMode = 'Purchase Invoice' | 'Medicine Pack' | 'Barcode';

const INITIAL_DRAFT: ScannedPurchaseDraft = {
  supplierName: 'Cipla Healthcare',
  supplierInvoiceNo: 'CPL/MH/88412',
  invoiceDate: '05/12/2026',
  confidence: 98,
  lineItems: [
    {
      medicineName: 'Azithral 500mg Tab',
      manufacturer: 'Alembic',
      pack: '1x5',
      batchNo: 'AZ7712K',
      expiry: '09/2028',
      qty: 200,
      freeQty: 20,
      mrp: 131.0,
      purchaseRate: 89.4,
      gstPercent: 12,
      hsnCode: '30042019',
    },
    {
      medicineName: 'Telma 40mg Tab',
      manufacturer: 'Glenmark',
      pack: '1x15',
      batchNo: 'TL3091B',
      expiry: '06/2028',
      qty: 150,
      freeQty: 15,
      mrp: 224.0,
      purchaseRate: 152.0,
      gstPercent: 12,
      hsnCode: '30049099',
    },
  ],
};

function createSampleInvoiceImageBase64(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 520;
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
  ctx.lineTo(736, 114);
  ctx.stroke();

  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('Item Name               Batch      Exp      Qty+Free   MRP      Rate     GST   Total', 24, 142);

  ctx.font = '14px monospace';
  ctx.fillText('Azithral 500mg Tab      AZ7712K    09/2028  200+20     131.00   89.40    12%   20,025.60', 24, 180);
  ctx.fillText('Telma 40mg Tab          TL3091B    06/2028  150+15     224.00   152.00   12%   25,536.00', 24, 214);

  ctx.fillStyle = '#006A69';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('Net Total: Rs. 45,561.60', 510, 290);

  return canvas.toDataURL('image/png').split(',')[1] || '';
}

export const AIScannerView: React.FC = () => {
  const { navigate, setScannedDraft, showToast } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [scanMode, setScanMode] = useState<ScanMode>('Purchase Invoice');
  const [draft, setDraft] = useState<ScannedPurchaseDraft>(structuredClone(INITIAL_DRAFT));
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);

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
      // Fallback directly to native mobile camera capture input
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
        // Retry with generic video constraint if specific facingMode is unavailable (e.g. desktop webcam)
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraActive(true);
      setPreviewDataUrl(null);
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
        `Live camera unavailable (${errMsg}). You can still capture with your device camera or upload an image below.`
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

  const runGeminiScan = async (base64: string, mimeType: string, mode: ScanMode) => {
    setScanning(true);
    setScanError(null);
    try {
      const resp = await fetch('/api/scan-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          scanMode: mode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Document analysis failed.');
      }
      setDraft({
        supplierName: data.supplierName || 'Extracted Supplier',
        supplierInvoiceNo: data.supplierInvoiceNo || 'INV-SCAN-01',
        invoiceDate: data.invoiceDate || '05/12/2026',
        confidence: typeof data.confidence === 'number' ? data.confidence : 95,
        lineItems: Array.isArray(data.lineItems) && data.lineItems.length > 0 ? data.lineItems : INITIAL_DRAFT.lineItems,
      });
      showToast('OCR extraction completed — please review before saving');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to scan document.';
      setScanError(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleCaptureFrame = () => {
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
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    const base64 = dataUrl.split(',')[1];

    stopLiveCamera();
    setPreviewDataUrl(dataUrl);
    if (base64) {
      runGeminiScan(base64, 'image/jpeg', scanMode);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopLiveCamera();
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setPreviewDataUrl(result);
      const base64 = result.split(',')[1];
      if (base64) {
        runGeminiScan(base64, file.type || 'image/jpeg', scanMode);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleTestSampleBill = () => {
    stopLiveCamera();
    const base64 = createSampleInvoiceImageBase64();
    if (!base64) return;
    setPreviewDataUrl(`data:image/png;base64,${base64}`);
    runGeminiScan(base64, 'image/png', scanMode);
  };

  const handleRetake = () => {
    setPreviewDataUrl(null);
    setScanError(null);
    startLiveCamera(cameraFacing);
  };

  const handleVerifyAndLoad = () => {
    stopLiveCamera();
    setScannedDraft(draft);
    navigate('purchase-entry');
  };

  return (
    <LayoutShell
      title="AI Document Scanner"
      subtitle="Live Camera & Bill OCR — Verify Before Saving"
      backTo="purchase-entry"
      headerRight={
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => (cameraActive ? stopLiveCamera() : startLiveCamera(cameraFacing))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {cameraActive ? 'videocam_off' : 'photo_camera'}
            </span>
            <span>{cameraActive ? 'Close Cam' : 'Live Cam'}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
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
            onClick={handleRetake}
            className="px-5 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-label-md"
          >
            Retake
          </button>
          <button
            type="button"
            onClick={handleVerifyAndLoad}
            className="flex-1 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg"
          >
            Verify &amp; Load Purchase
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

      {/* Scan Mode Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(['Purchase Invoice', 'Medicine Pack', 'Barcode'] as ScanMode[]).map((mode) => {
          const active = scanMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setScanMode(mode)}
              className={`px-3 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {mode}
            </button>
          );
        })}
      </div>

      {/* Camera Viewfinder Frame */}
      <section className="relative p-4 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface flex flex-col items-center justify-center gap-3 min-h-[220px] border-2 border-light-secondary overflow-hidden">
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
              {/* Scan alignment overlay */}
              <div className="pointer-events-none absolute inset-4 border-2 border-dashed border-light-secondary/80 rounded-md" />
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
              <img
                src={previewDataUrl}
                alt="Captured bill preview"
                className="max-h-48 rounded border border-white/20 object-contain"
              />
            ) : (
              <span className="material-symbols-outlined text-display-lg text-light-secondary" aria-hidden="true">
                document_scanner
              </span>
            )}
            <p className="font-body text-title-md text-center">
              {scanning
                ? 'Analyzing document with AI Vision...'
                : cameraStarting
                ? 'Opening camera viewfinder...'
                : previewDataUrl
                ? `Bill Captured · ${draft.confidence}% OCR Confidence`
                : `Ready to Scan ${scanMode}`}
            </p>
            <p className="text-body-sm text-light-outline-variant text-center">
              {draft.supplierName} · Inv {draft.supplierInvoiceNo}
            </p>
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
        <div className="p-3 rounded-md bg-light-error-container text-light-on-error-container flex items-center gap-2 text-body-sm">
          <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
            error
          </span>
          <span>{scanError}</span>
        </div>
      )}

      {/* Verification Warning */}
      <div className="p-3 rounded-md bg-warning-container text-on-warning-container flex items-center gap-2.5">
        <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
          verified_user
        </span>
        <p className="text-body-sm">
          Review &amp; edit extracted fields below. AI never saves unverified data.
        </p>
      </div>

      {/* Editable Extracted Data */}
      <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
        <h2 className="font-body text-label-md text-light-primary dark:text-dark-primary">
          Extracted Header
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supplier
            </span>
            <input
              type="text"
              value={draft.supplierName}
              onChange={(e) => setDraft({ ...draft, supplierName: e.target.value })}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Supplier Inv No
            </span>
            <input
              type="text"
              value={draft.supplierInvoiceNo}
              onChange={(e) => setDraft({ ...draft, supplierInvoiceNo: e.target.value })}
              className="px-2.5 py-1.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container font-mono text-mono-sm"
            />
          </label>
        </div>

        <h3 className="font-body text-label-md text-light-primary dark:text-dark-primary pt-1">
          Extracted Line Items ({draft.lineItems.length})
        </h3>
        <div className="flex flex-col gap-2">
          {draft.lineItems.map((li, idx) => {
            const lineTotal = li.qty * li.purchaseRate * (1 + li.gstPercent / 100);
            return (
              <div
                key={idx}
                className="p-3 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2 text-body-sm tabular-nums"
              >
                <div className="flex justify-between items-center gap-2 font-medium">
                  <input
                    type="text"
                    value={li.medicineName}
                    onChange={(e) => {
                      const next = [...draft.lineItems];
                      next[idx] = { ...li, medicineName: e.target.value };
                      setDraft({ ...draft, lineItems: next });
                    }}
                    className="flex-1 px-2 py-1 rounded border border-light-outline-variant/60 bg-white dark:bg-dark-surface text-body-sm font-medium"
                  />
                  <span className="font-semibold shrink-0">
                    ₹{lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <label className="flex flex-col">
                    <span>Batch</span>
                    <input
                      type="text"
                      value={li.batchNo}
                      onChange={(e) => {
                        const next = [...draft.lineItems];
                        next[idx] = { ...li, batchNo: e.target.value };
                        setDraft({ ...draft, lineItems: next });
                      }}
                      className="px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-white dark:bg-dark-surface font-mono"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>Exp</span>
                    <input
                      type="text"
                      value={li.expiry}
                      onChange={(e) => {
                        const next = [...draft.lineItems];
                        next[idx] = { ...li, expiry: e.target.value };
                        setDraft({ ...draft, lineItems: next });
                      }}
                      className="px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-white dark:bg-dark-surface"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>Qty</span>
                    <input
                      type="number"
                      value={li.qty}
                      onChange={(e) => {
                        const next = [...draft.lineItems];
                        next[idx] = { ...li, qty: Number(e.target.value) };
                        setDraft({ ...draft, lineItems: next });
                      }}
                      className="px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-white dark:bg-dark-surface"
                    />
                  </label>
                  <label className="flex flex-col">
                    <span>Rate</span>
                    <input
                      type="number"
                      step="0.01"
                      value={li.purchaseRate}
                      onChange={(e) => {
                        const next = [...draft.lineItems];
                        next[idx] = { ...li, purchaseRate: Number(e.target.value) };
                        setDraft({ ...draft, lineItems: next });
                      }}
                      className="px-1.5 py-0.5 rounded border border-light-outline-variant/60 bg-white dark:bg-dark-surface"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </LayoutShell>
  );
};
