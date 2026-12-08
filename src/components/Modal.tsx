import React, { useEffect } from 'react';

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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface ${
          fullScreenMobile
            ? 'h-[94dvh] md:h-auto md:max-h-[90vh] rounded-t-3xl md:rounded-2xl'
            : 'max-h-[92dvh] rounded-t-3xl md:rounded-2xl'
        } border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="md:hidden pt-2.5 pb-1 flex justify-center bg-light-surface-container-low dark:bg-dark-surface-container shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-light-outline-variant dark:bg-dark-outline-variant" />
        </div>
        <div className="px-4 sm:px-5 py-3.5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low dark:bg-dark-surface-container shrink-0">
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
            className="w-10 h-10 rounded-full inline-flex items-center justify-center hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto flex-1">{children}</div>
        {stickyFooter && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low shrink-0">
            {stickyFooter}
          </div>
        )}
      </div>
    </div>
  );
};
