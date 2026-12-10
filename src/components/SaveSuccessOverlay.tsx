import React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';

const SPARKLE_PARTICLES = [
  { x: -46, y: -34, color: '#FBBF24', size: 8, delay: 0.03, kind: 'star' },
  { x: -24, y: -48, color: '#34D399', size: 7, delay: 0.06, kind: 'dot' },
  { x: 0, y: -52, color: '#FDE047', size: 9, delay: 0.02, kind: 'star' },
  { x: 26, y: -46, color: '#6EE7B7', size: 7, delay: 0.05, kind: 'dot' },
  { x: 48, y: -30, color: '#F59E0B', size: 8, delay: 0.04, kind: 'star' },
  { x: 52, y: 4, color: '#10B981', size: 7, delay: 0.07, kind: 'dot' },
  { x: 40, y: 36, color: '#FDE047', size: 8, delay: 0.06, kind: 'star' },
  { x: 10, y: 48, color: '#34D399', size: 7, delay: 0.08, kind: 'dot' },
  { x: -18, y: 46, color: '#FBBF24', size: 8, delay: 0.05, kind: 'star' },
  { x: -42, y: 32, color: '#6EE7B7', size: 7, delay: 0.07, kind: 'dot' },
  { x: -52, y: 2, color: '#F59E0B', size: 8, delay: 0.04, kind: 'star' },
  { x: 34, y: -12, color: '#FEF08A', size: 6, delay: 0.09, kind: 'dot' },
];

export const SaveSuccessOverlay: React.FC = () => {
  const { saveSuccessBanner } = useApp();

  const overlayContent = (
    <AnimatePresence>
      {saveSuccessBanner && (
        <motion.div
          key={saveSuccessBanner.id}
          initial={{ opacity: 0, scale: 0.86 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="no-print fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[9999] pointer-events-none px-4 w-[92vw] max-w-sm"
          role="status"
          aria-live="polite"
        >
          <div className="relative flex flex-col items-center text-center gap-2.5 px-6 py-5 rounded-3xl bg-[#0B3B28]/95 dark:bg-[#0B3624]/95 text-white shadow-[0_20px_50px_rgba(4,120,87,0.48)] border-2 border-emerald-400/70 backdrop-blur-md overflow-visible">
            <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
              {/* 1-Second Golden & Green Celebratory Micro-Sparkle / Confetti Burst */}
              {SPARKLE_PARTICLES.map((p, idx) => (
                <motion.span
                  key={idx}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
                  animate={{
                    x: p.x,
                    y: p.y,
                    scale: [0, 1.35, 0.85, 0],
                    opacity: [1, 1, 0.9, 0],
                    rotate: idx % 2 === 0 ? 160 : -160,
                  }}
                  transition={{
                    duration: 0.92,
                    delay: p.delay,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className="pointer-events-none absolute flex items-center justify-center"
                  style={{ width: p.size, height: p.size }}
                >
                  {p.kind === 'star' ? (
                    <svg viewBox="0 0 12 12" className="w-full h-full" aria-hidden="true">
                      <path
                        d="M6 0L7.5 4.5L12 6L7.5 7.5L6 12L4.5 7.5L0 6L4.5 4.5Z"
                        fill={p.color}
                      />
                    </svg>
                  ) : (
                    <span
                      className="block w-full h-full rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                  )}
                </motion.span>
              ))}

              {/* Animated Checkmark Circle */}
              <motion.div
                initial={{ scale: 0.35, rotate: -20 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 440, damping: 18 }}
                className="relative z-10 w-14 h-14 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg ring-4 ring-amber-300/40"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-8 h-8"
                  aria-hidden="true"
                >
                  <motion.path
                    d="M5 13l4 4L19 7"
                    stroke="currentColor"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{ pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.36, delay: 0.08, ease: 'easeOut' }}
                  />
                </svg>
              </motion.div>
            </div>

            <div className="min-w-0">
              <p className="text-[16px] font-bold leading-snug text-white">
                {saveSuccessBanner.title}
              </p>
              {saveSuccessBanner.subtitle && (
                <p className="text-[13px] font-medium text-emerald-100/95 leading-snug mt-1">
                  {saveSuccessBanner.subtitle}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlayContent, document.body);
  }
  return overlayContent;
};
