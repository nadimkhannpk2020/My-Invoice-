import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  stickyFooter?: React.ReactNode;
  maxWidthClass?: string;
  fullScreenMobile?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  children,
  stickyFooter,
  maxWidthClass = 'max-w-lg',
  fullScreenMobile = false,
}) => {
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    // Reset scroll position ONLY on initial open transition (never on re-renders while typing)
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (scrollBodyRef.current) {
        scrollBodyRef.current.scrollTop = 0;
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface ${
          fullScreenMobile
            ? 'max-h-[92dvh] md:max-h-[90vh] rounded-2xl'
            : 'max-h-[90dvh] rounded-2xl'
        } border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl flex flex-col overflow-hidden animate-card-enter`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low dark:bg-dark-surface-container shrink-0">
          <div className="min-w-0">
            <h2 className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <div ref={scrollBodyRef} className="p-4 sm:p-5 pb-28 overflow-y-auto flex-1 overscroll-contain">
          {children}
        </div>
        {stickyFooter && (
          <div className="px-4 sm:px-5 py-3 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shrink-0">
            {stickyFooter}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
