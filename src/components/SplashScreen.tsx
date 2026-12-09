import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface SplashScreenProps {
  onComplete?: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      // Show once per browser session / app launch
      if (sessionStorage.getItem('my_invoice_splash_shown') === '1') {
        return false;
      }
      sessionStorage.setItem('my_invoice_splash_shown', '1');
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!visible) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const duration = prefersReduced ? 450 : 1250;
    const timer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, duration);
    return () => window.clearTimeout(timer);
  }, [visible, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="my-invoice-splash"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.03 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
          className="no-print fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-br from-[#061A4C] via-[#0B2A6F] to-[#004E5C] text-white select-none"
          aria-label="Launching MY INVOICE"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.72, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex items-center justify-center"
          >
            <div className="absolute -inset-6 rounded-[36px] bg-emerald-400/20 blur-2xl animate-pulse" />
            <div className="relative w-24 h-24 rounded-[26px] shadow-2xl overflow-hidden ring-2 ring-white/25 bg-[#0A2668]">
              <img
                src="/pwa-192x192.png"
                alt="MY INVOICE Logo"
                className="w-full h-full object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/icon.svg';
                }}
              />
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: 0.18, ease: 'easeOut' }}
            className="mt-5 flex flex-col items-center gap-1"
          >
            <h1 className="font-headline text-[28px] font-bold tracking-[0.14em] text-white">
              MY INVOICE
            </h1>
            <p className="text-[13px] font-medium text-white/80 tracking-wide">
              GST Billing · Stock · Multi-Firm ERP
            </p>
          </motion.div>

          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.85, delay: 0.2, ease: 'easeInOut' }}
            className="mt-6 h-1 w-32 origin-left rounded-full bg-gradient-to-r from-emerald-300 via-teal-300 to-sky-300"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
