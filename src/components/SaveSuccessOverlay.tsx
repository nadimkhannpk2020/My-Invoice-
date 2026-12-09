import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';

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
          className="no-print fixed top-16 sm:top-5 left-1/2 -translate-x-1/2 z-[80] pointer-events-none px-4 w-full max-w-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#0F2F24]/95 dark:bg-[#0D2E22]/95 text-white shadow-2xl border border-emerald-400/35 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.4, rotate: -20 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 20 }}
              className="w-10 h-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-md"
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
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.34, delay: 0.08, ease: 'easeOut' }}
                />
              </svg>
            </motion.div>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-bold leading-tight text-white truncate">
                {saveSuccessBanner.title}
              </p>
              {saveSuccessBanner.subtitle && (
                <p className="text-[12px] text-emerald-100/90 truncate mt-0.5">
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
