import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import {
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  SpeechRecognitionErrorEventLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionInstance,
} from '../utils/voiceCommandUtils';

interface VoiceCommandModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  examplePhrases: string[];
  placeholder: string;
  submitLabel: string;
  defaultLang?: 'en-IN' | 'hi-IN';
  onClose: () => void;
  onApply: (transcript: string) => void;
}

export const VoiceCommandModal: React.FC<VoiceCommandModalProps> = ({
  open,
  title,
  subtitle,
  examplePhrases,
  placeholder,
  submitLabel,
  defaultLang = 'en-IN',
  onClose,
  onApply,
}) => {
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>(defaultLang);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);

  const stopListening = () => {
    shouldKeepListeningRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore already stopped
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimText('');
  };

  const startListening = (langOverride?: 'en-IN' | 'hi-IN') => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Live microphone recognition is unavailable in this browser. Type or paste your phrase below.');
      return;
    }

    stopListening();
    setError(null);
    setInterimText('');
    shouldKeepListeningRef.current = true;
    const activeLang = langOverride || lang;

    const launch = () => {
      if (!shouldKeepListeningRef.current) return;
      try {
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = activeLang;

        rec.onstart = () => {
          setIsListening(true);
        };

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          let finalChunk = '';
          let interimChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const piece = res[0]?.transcript || '';
            if (res.isFinal) {
              finalChunk += `${piece} `;
            } else {
              interimChunk += piece;
            }
          }
          if (finalChunk.trim()) {
            setTranscript((prev) => `${prev ? `${prev.trim()} ` : ''}${finalChunk.trim()}`);
          }
          setInterimText(interimChunk);
        };

        rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            shouldKeepListeningRef.current = false;
            setError('Microphone permission denied. Please allow mic access or type your entry below.');
            setIsListening(false);
          } else if (event.error === 'no-speech') {
            // Keep listening seamlessly on brief silence
          } else if (event.error !== 'aborted') {
            setError(`Voice error (${event.error}). Tap Start Mic to retry or edit text below.`);
          }
        };

        rec.onend = () => {
          setInterimText('');
          recognitionRef.current = null;
          if (shouldKeepListeningRef.current) {
            // Auto-restart for true continuous dictation on mobile/Chrome
            window.setTimeout(() => {
              if (shouldKeepListeningRef.current) {
                launch();
              }
            }, 180);
          } else {
            setIsListening(false);
          }
        };

        recognitionRef.current = rec;
        rec.start();
      } catch {
        shouldKeepListeningRef.current = false;
        setIsListening(false);
        setError('Unable to start microphone capture. You can type your command below.');
      }
    };

    launch();
  };

  useEffect(() => {
    if (open) {
      setError(null);
      setInterimText('');
      if (speechSupported) {
        startListening(lang);
      }
    } else {
      stopListening();
    }
    return () => {
      stopListening();
    };
  }, [open]);

  const handleClose = () => {
    stopListening();
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fullText = `${transcript} ${interimText}`.trim();
    stopListening();
    if (!fullText) {
      setError('Speak or type a command first.');
      return;
    }
    onApply(fullText);
    setTranscript('');
    setInterimText('');
  };

  return (
    <Modal open={open} title={title} onClose={handleClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {subtitle}
          </span>
          <div className="inline-flex p-0.5 rounded-md bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shrink-0">
            {(['en-IN', 'hi-IN'] as const).map((langOpt) => (
              <button
                key={langOpt}
                type="button"
                onClick={() => {
                  setLang(langOpt);
                  if (isListening) startListening(langOpt);
                }}
                className={`px-2 py-0.5 rounded-sm text-[11px] ${
                  lang === langOpt
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant'
                }`}
              >
                {langOpt === 'en-IN' ? 'English' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>

        {/* Continuous Mic Indicator Card */}
        <div
          className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 transition-colors ${
            isListening
              ? 'bg-light-error-container/30 border-light-error/50 dark:bg-dark-error-container/20'
              : 'bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                isListening
                  ? 'bg-light-error text-white animate-pulse'
                  : 'bg-light-secondary-container text-light-on-secondary-container'
              }`}
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {isListening ? 'graphic_eq' : 'mic'}
              </span>
            </span>
            <div className="min-w-0">
              <p className="text-label-md font-semibold flex items-center gap-1.5">
                <span>
                  {isListening
                    ? 'Continuous Listening Active…'
                    : speechSupported
                      ? 'Mic Paused — Tap Start Mic'
                      : 'Keyboard Fallback Mode'}
                </span>
              </p>
              <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {interimText
                  ? `Hearing: "${interimText}"`
                  : isListening
                    ? 'Keep speaking naturally — pause or say "next" between items'
                    : 'Tap Start Mic to dictate continuously'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (isListening ? stopListening() : startListening(lang))}
            className={`px-3.5 py-2 rounded-md text-label-md shrink-0 font-semibold ${
              isListening
                ? 'bg-light-error text-white'
                : 'bg-light-primary text-light-on-primary'
            }`}
          >
            {isListening ? 'Stop Mic' : 'Start Mic'}
          </button>
        </div>

        {error && (
          <p className="text-body-sm text-light-error bg-light-error-container/50 px-3 py-2 rounded-md">
            {error}
          </p>
        )}

        {/* Live Editable Recognized Transcript */}
        <label className="flex flex-col gap-1">
          <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Recognized Transcript (Live &amp; Editable)
          </span>
          <textarea
            rows={3}
            value={interimText ? `${transcript}${transcript ? ' ' : ''}${interimText}` : transcript}
            onChange={(e) => {
              setInterimText('');
              setTranscript(e.target.value);
            }}
            placeholder={placeholder}
            className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-body-md bg-white dark:bg-dark-surface"
          />
        </label>

        {/* Example Commands */}
        {examplePhrases.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Example voice phrases (tap to test):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {examplePhrases.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setTranscript(ex)}
                  className="text-left px-2 py-1 rounded bg-light-surface-container dark:bg-dark-surface-container text-[11px] text-light-on-surface-variant hover:text-light-primary border border-light-outline-variant/60"
                >
                  &ldquo;{ex}&rdquo;
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              setTranscript('');
              setInterimText('');
            }}
            className="px-4 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-md"
          >
            Clear
          </button>
          <button
            type="submit"
            className="flex-1 py-2.5 rounded-md bg-light-secondary text-light-on-secondary text-label-lg font-semibold"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
};
