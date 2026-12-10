import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

export type VoiceItemFieldKey =
  | 'name'
  | 'manufacturer'
  | 'batch'
  | 'expiry'
  | 'pack'
  | 'hsn'
  | 'qty'
  | 'freeQty'
  | 'mrp'
  | 'oldMrp'
  | 'rate'
  | 'discountPercent'
  | 'specialDiscountPercent'
  | 'gstPercent'
  | 'rackLocation'
  | 'schedule';

export interface VoiceParsedUpdate {
  field: VoiceItemFieldKey;
  label: string;
  value: string;
}

interface InlineModalVoiceBarProps {
  mode: 'sales' | 'purchase';
  onApplyFields: (updates: VoiceParsedUpdate[]) => void;
  className?: string;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface FieldPatternDef {
  field: VoiceItemFieldKey;
  label: string;
  keywords: string[];
  kind: 'text' | 'number' | 'expiry' | 'schedule' | 'gst';
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

const FIELD_DEFS: FieldPatternDef[] = [
  // Longer multi-word phrases MUST come first to prevent partial prefix matching
  { field: 'oldMrp', label: 'Old MRP', keywords: ['old mrp', 'previous mrp', 'purana mrp', 'old m r p'], kind: 'number' },
  { field: 'specialDiscountPercent', label: 'Special Disc %', keywords: ['special discount', 'spl discount', 'special disc', 'spl disc', 'extra discount', 'scheme discount'], kind: 'number' },
  { field: 'discountPercent', label: 'Discount %', keywords: ['general discount', 'gen discount', 'gen disc', 'discount', 'disc', 'less'], kind: 'number' },
  { field: 'freeQty', label: 'Free Qty', keywords: ['free qty', 'free quantity', 'free', 'bonus', 'scheme'], kind: 'number' },
  { field: 'qty', label: 'Qty', keywords: ['quantity', 'qty', 'pieces', 'strips', 'boxes', 'units'], kind: 'number' },
  { field: 'name', label: 'Medicine', keywords: ['medicine name', 'product name', 'item name', 'medicine', 'product', 'item', 'drug', 'tablet', 'syrup', 'capsule'], kind: 'text' },
  { field: 'manufacturer', label: 'Manufacturer', keywords: ['manufacturer', 'company', 'brand', 'mfg', 'make'], kind: 'text' },
  { field: 'batch', label: 'Batch No', keywords: ['batch number', 'batch no', 'batch', 'lot no', 'lot'], kind: 'text' },
  { field: 'expiry', label: 'Expiry', keywords: ['expiry date', 'exp date', 'expiry', 'expire', 'exp'], kind: 'expiry' },
  { field: 'pack', label: 'Pack', keywords: ['packing', 'pack size', 'pack'], kind: 'text' },
  { field: 'hsn', label: 'HSN Code', keywords: ['hsn code', 'hsn', 'sac'], kind: 'text' },
  { field: 'mrp', label: 'MRP', keywords: ['m r p', 'mrp'], kind: 'number' },
  { field: 'rate', label: 'Rate', keywords: ['purchase rate', 'sale rate', 'selling rate', 'ptr', 'pts', 'rate', 'price'], kind: 'number' },
  { field: 'gstPercent', label: 'GST %', keywords: ['gst rate', 'gst percent', 'gst', 'tax'], kind: 'gst' },
  { field: 'rackLocation', label: 'Rack', keywords: ['rack location', 'shelf', 'rack', 'location'], kind: 'text' },
  { field: 'schedule', label: 'Schedule', keywords: ['drug schedule', 'schedule', 'sch'], kind: 'schedule' },
];

function cleanNumericValue(raw: string): string {
  const cleaned = raw
    .replace(/rupees?|rs\.?|inr|percent|percentage|%|₹/gi, ' ')
    .replace(/,/g, '')
    .trim();
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  return match ? match[0] : '';
}

function normalizeExpiryValue(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  // Format: 09/2028 or 9-28 or 09 2028
  const numericSlash = trimmed.match(/(\d{1,2})\s*[/-]\s*(\d{2,4})/);
  if (numericSlash) {
    const mm = numericSlash[1].padStart(2, '0');
    const yyyy = numericSlash[2].length === 2 ? `20${numericSlash[2]}` : numericSlash[2];
    const mNum = Number(mm);
    if (mNum >= 1 && mNum <= 12) return `${mm}/${yyyy}`;
  }
  const numericSpace = trimmed.match(/\b(\d{1,2})\s+(\d{2,4})\b/);
  if (numericSpace) {
    const mm = numericSpace[1].padStart(2, '0');
    const yyyy = numericSpace[2].length === 2 ? `20${numericSpace[2]}` : numericSpace[2];
    const mNum = Number(mm);
    if (mNum >= 1 && mNum <= 12) return `${mm}/${yyyy}`;
  }
  // Format: sep 2028 / september 28
  const monthWord = trimmed.match(/([a-z]+)\s*[/-]?\s*(\d{2,4})/);
  if (monthWord && MONTH_MAP[monthWord[1]]) {
    const mm = MONTH_MAP[monthWord[1]];
    const yyyy = monthWord[2].length === 2 ? `20${monthWord[2]}` : monthWord[2];
    return `${mm}/${yyyy}`;
  }
  return raw.trim().toUpperCase();
}

function normalizeScheduleValue(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('none') || lower.includes('clear')) return 'None';
  if (lower.includes('h1') || lower.includes('h 1')) return 'Sch H1';
  if (lower.includes('otc')) return 'OTC';
  if (lower.includes('x')) return 'Sch X';
  if (lower.includes('g')) return 'Sch G';
  if (lower.includes('h')) return 'Sch H';
  return 'None';
}

function normalizeGstValue(raw: string): string {
  const numStr = cleanNumericValue(raw);
  if (!numStr) return '';
  const n = Number(numStr);
  const slabs = [0, 5, 12, 18, 28];
  if (slabs.includes(n)) return String(n);
  // Snap to nearest valid GST slab if spoken clearly
  const closest = slabs.reduce((prev, curr) =>
    Math.abs(curr - n) < Math.abs(prev - n) ? curr : prev
  );
  return String(closest);
}

/**
 * Any-order keyword-based parser: detects all spoken field labels in a phrase
 * regardless of order and extracts each field's value cleanly.
 */
export function parseAnyOrderVoiceTranscript(
  transcript: string,
  mode: 'sales' | 'purchase'
): VoiceParsedUpdate[] {
  const normalized = transcript.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];

  // Build list of keyword occurrences with start/end indices
  type MatchHit = {
    start: number;
    end: number;
    def: FieldPatternDef;
  };

  const hits: MatchHit[] = [];
  const lower = normalized.toLowerCase();

  const activeDefs = FIELD_DEFS.filter((d) => !(mode === 'sales' && d.field === 'oldMrp'));

  for (const def of activeDefs) {
    for (const kw of def.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|[\\s,;:.])(${escaped})(?=[\\s,;:.]|$|\\d)`, 'gi');
      let m: RegExpExecArray | null;
      while ((m = regex.exec(lower)) !== null) {
        const kwStart = m.index + (m[0].length - m[1].length);
        const kwEnd = kwStart + m[1].length;
        // Avoid overlapping a longer already-matched keyword
        const overlaps = hits.some(
          (h) => !(kwEnd <= h.start || kwStart >= h.end)
        );
        if (!overlaps) {
          hits.push({ start: kwStart, end: kwEnd, def });
        }
      }
    }
  }

  hits.sort((a, b) => a.start - b.start);

  if (hits.length === 0) return [];

  const updates: VoiceParsedUpdate[] = [];

  for (let i = 0; i < hits.length; i++) {
    const current = hits[i];
    const next = hits[i + 1];
    let rawVal = normalized
      .slice(current.end, next ? next.start : normalized.length)
      .replace(/^[\s:=-]+/, '')
      .replace(/^(is|as|at|of|to|number|no\.?)\s+/i, '')
      .replace(/[,;.\s]+$/, '')
      .trim();

    if (!rawVal) continue;

    let finalVal = rawVal;
    if (current.def.kind === 'number') {
      finalVal = cleanNumericValue(rawVal);
      if (!finalVal) continue;
    } else if (current.def.kind === 'gst') {
      finalVal = normalizeGstValue(rawVal);
      if (!finalVal) continue;
    } else if (current.def.kind === 'expiry') {
      finalVal = normalizeExpiryValue(rawVal);
    } else if (current.def.kind === 'schedule') {
      finalVal = normalizeScheduleValue(rawVal);
    } else if (current.def.field === 'batch' || current.def.field === 'rackLocation') {
      finalVal = rawVal.replace(/\s+/g, '').toUpperCase();
    } else if (current.def.field === 'hsn') {
      finalVal = rawVal.replace(/[^0-9]/g, '') || rawVal.toUpperCase();
    } else if (current.def.field === 'pack') {
      finalVal = rawVal
        .replace(/\b(by|into|x|times)\b/gi, 'x')
        .replace(/\s*x\s*/gi, 'x')
        .trim();
    }

    if (finalVal) {
      updates.push({
        field: current.def.field,
        label: current.def.label,
        value: finalVal,
      });
    }
  }

  return updates;
}

export const InlineModalVoiceBar: React.FC<InlineModalVoiceBarProps> = ({
  mode,
  onApplyFields,
  className = '',
}) => {
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [lastUpdatedTags, setLastUpdatedTags] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const onApplyRef = useRef(onApplyFields);
  onApplyRef.current = onApplyFields;

  const stopListening = () => {
    shouldKeepListeningRef.current = false;
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setListening(false);
    setInterimText('');
  };

  useEffect(() => {
    return () => {
      shouldKeepListeningRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const startListening = () => {
    setErrorMsg('');
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition; webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setErrorMsg('Voice recognition is not supported on this browser. Please use Chrome or Android WebView.');
      triggerHaptic('warning');
      return;
    }

    try {
      const rec = new SpeechRecognitionCtor();
      rec.lang = 'en-IN';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event: BrowserSpeechRecognitionEvent) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalChunk += ` ${piece}`;
          } else {
            interim += ` ${piece}`;
          }
        }
        setInterimText(interim.trim());

        const toParse = finalChunk.trim();
        if (toParse) {
          const parsed = parseAnyOrderVoiceTranscript(toParse, mode);
          if (parsed.length > 0) {
            onApplyRef.current(parsed);
            setLastUpdatedTags(parsed.map((p) => `${p.label}: ${p.value}`));
            triggerHaptic('tap');
          }
        }
      };

      rec.onerror = (evt) => {
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          setErrorMsg('Microphone permission denied. Please allow mic access.');
          stopListening();
        } else if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
          setErrorMsg(`Voice paused (${evt.error}). Tap mic to resume.`);
        }
      };

      rec.onend = () => {
        if (shouldKeepListeningRef.current) {
          try {
            rec.start();
          } catch {
            setListening(false);
            shouldKeepListeningRef.current = false;
          }
        } else {
          setListening(false);
        }
      };

      shouldKeepListeningRef.current = true;
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
      triggerHaptic('medium');
    } catch {
      setErrorMsg('Could not start microphone. Please try again.');
      setListening(false);
      shouldKeepListeningRef.current = false;
    }
  };

  const toggleListening = () => {
    if (listening) {
      triggerHaptic('tap');
      stopListening();
    } else {
      startListening();
    }
  };

  return (
    <div
      className={`rounded-2xl border transition-all ${
        listening
          ? 'border-emerald-500 bg-emerald-50/95 dark:bg-emerald-950/35 shadow-md ring-2 ring-emerald-400/30'
          : 'border-light-primary/25 bg-light-surface-container-low dark:bg-dark-surface-container shadow-xs'
      } p-3 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="relative shrink-0">
            {listening && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-red-500/45 animate-mic-ring"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-emerald-400/35 animate-mic-ring-delay"
                />
              </>
            )}
            <button
              type="button"
              onClick={toggleListening}
              aria-label={listening ? 'Stop Voice Entry' : 'Start Voice Entry'}
              className={`relative z-10 shrink-0 min-h-[46px] px-5 py-2.5 rounded-full font-bold text-[13.5px] flex items-center gap-2 transition-all shadow-md border ${
                listening
                  ? 'bg-red-600 hover:bg-red-700 text-white border-red-400/60'
                  : 'bg-light-primary hover:opacity-95 text-light-on-primary border-white/20'
              }`}
            >
              {listening ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
              <span>{listening ? 'Stop Voice' : 'Voice Entry'}</span>
              {listening && (
                <span className="inline-flex items-center gap-0.5 ml-0.5 h-3.5" aria-hidden="true">
                  <span className="w-[2.5px] h-2 rounded-full bg-white animate-voice-bar" />
                  <span
                    className="w-[2.5px] h-3.5 rounded-full bg-white animate-voice-bar"
                    style={{ animationDelay: '0.16s' }}
                  />
                  <span
                    className="w-[2.5px] h-2.5 rounded-full bg-white animate-voice-bar"
                    style={{ animationDelay: '0.32s' }}
                  />
                </span>
              )}
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12.5px] font-bold text-light-on-surface dark:text-dark-on-surface">
              <Sparkles className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0" />
              <span className="truncate">
                {listening ? 'Listening — speak any field in any order' : 'Tap Voice Entry to speak fields'}
              </span>
            </div>
            <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
              {listening && interimText
                ? `"${interimText}"`
                : mode === 'purchase'
                ? 'e.g. "Medicine Azithral 500, Batch AZ77, Expiry 09/2028, MRP 131, Rate 95, GST 12"'
                : 'e.g. "Medicine Dolo 650, Qty 10, Free 1, Rate 32, Discount 5, GST 12"'}
            </p>
          </div>
        </div>
      </div>

      {lastUpdatedTags.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          {lastUpdatedTags.slice(0, 6).map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-semibold"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-red-600">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
