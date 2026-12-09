import React, { useEffect, useRef, useState } from 'react';
import {
  getSpeechRecognitionCtor,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionInstance,
} from '../utils/voiceCommandUtils';

export interface VoiceGuidedStep {
  id: string;
  label: string;
  hint?: string;
  currentValue?: string;
  onValue: (spoken: string) => void;
}

interface VoiceCommandModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  examplePhrases?: string[];
  placeholder?: string;
  submitLabel?: string;
  defaultLang?: 'en-IN' | 'hi-IN';
  guidedSteps?: VoiceGuidedStep[];
  onClose: () => void;
  onApply: (transcript: string) => void;
}

export const VoiceCommandModal: React.FC<VoiceCommandModalProps> = ({
  open,
  title,
  examplePhrases = [],
  placeholder = 'Speak or type command...',
  submitLabel = 'Apply',
  defaultLang = 'en-IN',
  guidedSteps = [],
  onClose,
  onApply,
}) => {
  const hasGuided = guidedSteps.length > 0;
  const [mode, setMode] = useState<'smart' | 'guided'>('smart');
  const [stepIdx, setStepIdx] = useState(0);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>(defaultLang);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [showTips, setShowTips] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const keepListeningRef = useRef(false);
  const modeRef = useRef(mode);
  const stepIdxRef = useRef(stepIdx);
  const guidedStepsRef = useRef(guidedSteps);

  modeRef.current = mode;
  stepIdxRef.current = stepIdx;
  guidedStepsRef.current = guidedSteps;

  const speechSupported = Boolean(getSpeechRecognitionCtor());

  const stopListening = () => {
    keepListeningRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
    setInterimText('');
  };

  const startListening = (targetLang: 'en-IN' | 'hi-IN' = lang) => {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      setStatusError('Voice mic not supported in this browser — type directly below.');
      setListening(false);
      return;
    }

    stopListening();
    setStatusError(null);

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = targetLang;
      keepListeningRef.current = true;

      rec.onstart = () => {
        setListening(true);
        setStatusError(null);
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalChunk += (finalChunk ? ' ' : '') + text.trim();
          } else {
            interimChunk += (interimChunk ? ' ' : '') + text;
          }
        }

        if (finalChunk) {
          const cleanChunk = finalChunk.trim();
          if (modeRef.current === 'guided' && guidedStepsRef.current.length > 0) {
            const currentStep = guidedStepsRef.current[stepIdxRef.current];
            if (currentStep && cleanChunk) {
              const lower = cleanChunk.toLowerCase();
              if (lower === 'next' || lower === 'skip') {
                setStepIdx((prev) => Math.min(guidedStepsRef.current.length - 1, prev + 1));
              } else if (lower === 'back' || lower === 'previous') {
                setStepIdx((prev) => Math.max(0, prev - 1));
              } else {
                currentStep.onValue(cleanChunk);
                setTranscript(cleanChunk);
                // Keep on repeatable "item" step only if user says "add"; otherwise advance smoothly
                if (stepIdxRef.current < guidedStepsRef.current.length - 1 && currentStep.id !== 'item') {
                  setStepIdx((prev) => Math.min(guidedStepsRef.current.length - 1, prev + 1));
                }
              }
            }
          } else {
            setTranscript((prev) => (prev.trim() ? `${prev.trim()} ${cleanChunk}` : cleanChunk));
          }
        }
        setInterimText(interimChunk.trim());
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          keepListeningRef.current = false;
          setListening(false);
          setStatusError('Microphone blocked — allow mic permission or type below.');
        } else if (event.error === 'no-speech') {
          // Keep listening silently
        } else if (event.error !== 'aborted') {
          setStatusError(`Mic issue (${event.error}). Tap mic to retry.`);
        }
      };

      rec.onend = () => {
        setInterimText('');
        if (keepListeningRef.current) {
          try {
            rec.start();
          } catch {
            setListening(false);
            keepListeningRef.current = false;
          }
        } else {
          setListening(false);
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      keepListeningRef.current = false;
      setListening(false);
      setStatusError('Could not start microphone. Type your command below.');
    }
  };

  useEffect(() => {
    if (!open) {
      stopListening();
      return;
    }
    setLang(defaultLang);
    setTranscript('');
    setInterimText('');
    setStatusError(null);
    setStepIdx(0);
    setShowTips(false);
    if (speechSupported) {
      startListening(defaultLang);
    }
    return () => {
      stopListening();
    };
  }, [open, defaultLang]);

  if (!open) return null;

  const activeStep = hasGuided ? guidedSteps[Math.min(stepIdx, guidedSteps.length - 1)] : null;
  const combinedText = [transcript.trim(), interimText.trim()].filter(Boolean).join(' ');

  const handleToggleMic = () => {
    if (listening) {
      stopListening();
    } else {
      startListening(lang);
    }
  };

  const handleSwitchLang = (nextLang: 'en-IN' | 'hi-IN') => {
    setLang(nextLang);
    if (listening) {
      startListening(nextLang);
    }
  };

  const handleApplyCurrent = () => {
    const clean = combinedText.trim();
    if (!clean) return;
    if (mode === 'guided' && activeStep) {
      activeStep.onValue(clean);
      setTranscript('');
      setInterimText('');
      if (stepIdx < guidedSteps.length - 1 && activeStep.id !== 'item') {
        setStepIdx((prev) => prev + 1);
      }
      return;
    }
    stopListening();
    onApply(clean);
  };

  return (
    <aside
      role="region"
      aria-label={title}
      className="no-print fixed bottom-3 left-1/2 -translate-x-1/2 w-[calc(100%-16px)] max-w-xl z-40 rounded-2xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container/95 backdrop-blur-md border-2 border-light-primary/35 dark:border-dark-primary/40 shadow-2xl p-3 flex flex-col gap-2.5"
    >
      {/* Top Compact Row: Pulsing Mic + Mode Toggle + Lang + Close */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative shrink-0">
            {listening && (
              <>
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-light-error/45 animate-mic-ring"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full bg-light-error/30 animate-mic-ring-delay"
                />
              </>
            )}
            <button
              type="button"
              onClick={handleToggleMic}
              title={listening ? 'Pause Microphone' : 'Resume Microphone'}
              className={`relative z-10 w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0 transition-all shadow-sm ${
                listening
                  ? 'bg-light-error text-white ring-2 ring-light-error/35'
                  : 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
              }`}
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {listening ? 'mic' : 'mic_off'}
              </span>
            </button>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-body text-[13px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                {title}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  listening
                    ? 'bg-light-error-container text-light-error'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {listening ? 'LIVE' : 'PAUSED'}
              </span>
            </div>
            {mode === 'guided' && activeStep ? (
              <p className="text-[11px] text-light-secondary dark:text-dark-secondary font-semibold truncate">
                Step {stepIdx + 1}/{guidedSteps.length}: {activeStep.label}
                {activeStep.currentValue ? ` (${activeStep.currentValue})` : ''}
              </p>
            ) : (
              <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                Form stays visible above · Speak naturally
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Language Quick Toggle */}
          <button
            type="button"
            onClick={() => handleSwitchLang(lang === 'en-IN' ? 'hi-IN' : 'en-IN')}
            title="Switch Voice Language"
            className="px-2 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high text-[11px] font-bold text-light-primary dark:text-dark-primary"
          >
            {lang === 'en-IN' ? 'EN' : 'हिं'}
          </button>

          {examplePhrases.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTips((v) => !v)}
              title="Voice examples"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                help
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopListening();
              onClose();
            }}
            aria-label="Done and close voice bar"
            className="px-2.5 py-1.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high text-[12px] font-bold text-light-on-surface dark:text-dark-on-surface hover:opacity-85"
          >
            Done
          </button>
        </div>
      </div>

      {/* Mode Selector + Guided Step Controls (only when screen supports guidedSteps) */}
      {hasGuided && (
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high border border-light-outline-variant/60">
            <button
              type="button"
              onClick={() => {
                setMode('smart');
                setTranscript('');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                mode === 'smart'
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Smart Sentence
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('guided');
                setTranscript('');
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                mode === 'guided'
                  ? 'bg-light-secondary text-light-on-secondary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              Step-by-Step ({stepIdx + 1}/{guidedSteps.length})
            </button>
          </div>

          {mode === 'guided' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((p) => Math.max(0, p - 1))}
                className="px-2 py-1 rounded-lg border border-light-outline-variant text-[11px] font-semibold disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={stepIdx >= guidedSteps.length - 1}
                onClick={() => setStepIdx((p) => Math.min(guidedSteps.length - 1, p + 1))}
                className="px-2.5 py-1 rounded-lg bg-light-secondary-container text-light-on-secondary-container text-[11px] font-bold disabled:opacity-40"
              >
                Next / Skip
              </button>
            </div>
          )}
        </div>
      )}

      {/* Optional collapsible quick example chips */}
      {showTips && examplePhrases.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {examplePhrases.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setTranscript(ex);
                setShowTips(false);
              }}
              className="px-2.5 py-1 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high border border-light-outline-variant/70 text-[11px] text-left truncate max-w-full hover:border-light-primary"
            >
              &ldquo;{ex}&rdquo;
            </button>
          ))}
        </div>
      )}

      {statusError && (
        <p className="text-[11px] text-light-error dark:text-dark-error font-medium px-1">
          {statusError}
        </p>
      )}

      {/* Compact Live Transcript Input + Instant Apply Action */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={interimText ? `${transcript}${transcript ? ' ' : ''}${interimText}` : transcript}
          onChange={(e) => {
            setInterimText('');
            setTranscript(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && combinedText.trim()) {
              e.preventDefault();
              handleApplyCurrent();
            }
          }}
          placeholder={
            mode === 'guided' && activeStep
              ? activeStep.hint || `Speak ${activeStep.label}...`
              : placeholder
          }
          className="flex-1 min-h-[42px] px-3 py-2 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high text-[14px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/40"
        />
        {combinedText.trim() && (
          <button
            type="button"
            onClick={() => {
              setTranscript('');
              setInterimText('');
            }}
            aria-label="Clear text"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              backspace
            </span>
          </button>
        )}
        <button
          type="button"
          disabled={!combinedText.trim()}
          onClick={handleApplyCurrent}
          className="min-h-[42px] px-4 rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-[13px] font-bold shrink-0 disabled:opacity-45"
        >
          {mode === 'guided' ? 'Fill' : submitLabel}
        </button>
      </div>
    </aside>
  );
};
