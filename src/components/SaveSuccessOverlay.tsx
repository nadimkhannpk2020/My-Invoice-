import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';

const CONFETTI_PARTICLES = [
  { x: -34, y: -26, color: '#34D399', size: 6, delay: 0.04, shape: 'rounded-full' },
  { x: -20, y: -38, color: '#FBBF24', size: 7, delay: 0.06, shape: 'rounded-sm' },
  { x: 0, y: -42, color: '#6EE7B7', size: 6, delay: 0.03, shape: 'rounded-full' },
  { x: 24, y: -36, color: '#FDE047', size: 7, delay: 0.07, shape: 'rounded-sm' },
  { x: 38, y: -18, color: '#10B981', size: 6, delay: 0.05, shape: 'rounded-full' },
  { x: 40, y: 8, color: '#F59E0B', size: 6, delay: 0.08, shape: 'rounded-sm' },
  { x: 26, y: 30, color: '#34D399', size: 5, delay: 0.06, shape: 'rounded-full' },
  { x: -4, y: 36, color: '#FBBF24', size: 6, delay: 0.09, shape: 'rounded-sm' },
  { x: -30, y: 26, color: '#6EE7B7', size: 6, delay: 0.05, shape: 'rounded-full' },
  { x: -40, y: 2, color: '#FDE047', size: 5, delay: 0.07, shape: 'rounded-sm' },
];

export const SaveSuccessOverlay: React.FC = () => {
  const { saveSuccessBanner } = useApp();

  return (
    <AnimatePresence>
      {saveSuccessBanner && (
        <motion.div
          key={saveSuccessBanner.id}
          initial={{ opacity: 0, y: -16, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.94 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="no-print fixed top-16 sm:top-5 left-1/2 -translate-x-1/2 z-[90] pointer-events-none px-4 w-full max-w-md"
          role="status"
          aria-live="polite"
        >
          <div className="relative flex items-center gap-3.5 px-4 py-3.5 rounded-2xl bg-[#0B3B28]/95 dark:bg-[#0B3624]/95 text-white shadow-[0_14px_34px_rgba(4,120,87,0.38)] border-2 border-emerald-400/60 backdrop-blur-md overflow-visible">
            <div className="relative w-11 h-11 shrink-0 flex items-center justify-center">
              {/* Green & Gold Radial Confetti / Micro-Sparkle Burst */}
              {CONFETTI_PARTICLES.map((p, idx) => (
                <motion.span
                  key={idx}
                  initial={{ x: 0, y: 0, scale: 0, opacity: 1, rotate: 0 }}
                  animate={{
                    x: p.x,
                    y: p.y,
                    scale: [0, 1.25, 0.7, 0],
                    opacity: [1, 1, 0.9, 0],
                    rotate: idx % 2 === 0 ? 140 : -140,
                  }}
                  transition={{
                    duration: 0.72,
                    delay: p.delay,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className={`pointer-events-none absolute ${p.shape}`}
                  style={{
                    width: p.size,
                    height: p.size,
                    backgroundColor: p.color,
                  }}
                />
              ))}

              <motion.div
                initial={{ scale: 0.35, rotate: -24 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 440, damping: 18 }}
                className="relative z-10 w-11 h-11 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg ring-4 ring-emerald-400/30"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  className="w-6 h-6"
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
                    transition={{ duration: 0.32, delay: 0.06, ease: 'easeOut' }}
                  />
                </svg>
              </motion.div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-bold leading-snug text-white">
                {saveSuccessBanner.title}
              </p>
              {saveSuccessBanner.subtitle && (
                <p className="text-[12.5px] font-medium text-emerald-100/95 leading-snug mt-0.5">
                  {saveSuccessBanner.subtitle}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
