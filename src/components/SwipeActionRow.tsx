import React, { useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';

interface SwipeActionRowProps {
  children: React.ReactNode;
  onPrint?: () => void;
  onChallan?: () => void;
  onShare?: () => void;
  onPrimaryClick?: () => void;
}

const ACTION_PANEL_WIDTH = 204;

/**
 * Horizontal Swipe-to-Action Card Reveal for saved invoice rows.
 * Swipe left (or tap the quick actions chevron) to reveal Print/PDF, Delivery Challan, and Share buttons.
 * Marked with data-swipe-ignore="true" so it never conflicts with main tab swipe navigation.
 */
export const SwipeActionRow: React.FC<SwipeActionRowProps> = ({
  children,
  onPrint,
  onChallan,
  onShare,
  onPrimaryClick,
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const swipingHoriz = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipingHoriz.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const dx = e.touches[0].clientX - touchStartX.current;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (!swipingHoriz.current && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      swipingHoriz.current = true;
    }
    if (!swipingHoriz.current) return;
    const base = isOpen ? -ACTION_PANEL_WIDTH : 0;
    const next = Math.max(-ACTION_PANEL_WIDTH, Math.min(0, base + dx));
    setOffsetX(next);
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null) return;
    touchStartX.current = null;
    touchStartY.current = null;
    if (!swipingHoriz.current) return;

    if (offsetX < -ACTION_PANEL_WIDTH * 0.35) {
      setOffsetX(-ACTION_PANEL_WIDTH);
      if (!isOpen) triggerHaptic('tap');
      setIsOpen(true);
    } else {
      setOffsetX(0);
      setIsOpen(false);
    }
  };

  const toggleReveal = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('tap');
    if (isOpen) {
      setOffsetX(0);
      setIsOpen(false);
    } else {
      setOffsetX(-ACTION_PANEL_WIDTH);
      setIsOpen(true);
    }
  };

  const closeAndRun = (fn?: () => void) => {
    triggerHaptic('tap');
    setOffsetX(0);
    setIsOpen(false);
    fn?.();
  };

  return (
    <div
      data-swipe-ignore="true"
      className="relative overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* Revealed Quick Actions Layer */}
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{ width: `${ACTION_PANEL_WIDTH}px` }}
        aria-hidden={!isOpen}
      >
        <button
          type="button"
          onClick={() => closeAndRun(onPrint)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-[#1E3A8A] text-white text-[11px] font-bold hover:opacity-95"
        >
          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
            print
          </span>
          <span>Print</span>
        </button>
        <button
          type="button"
          onClick={() => closeAndRun(onChallan)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-[#0F766E] text-white text-[11px] font-bold hover:opacity-95"
        >
          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
            local_shipping
          </span>
          <span>Challan</span>
        </button>
        <button
          type="button"
          onClick={() => closeAndRun(onShare)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 bg-[#16A34A] text-white text-[11px] font-bold hover:opacity-95"
        >
          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
            share
          </span>
          <span>Share</span>
        </button>
      </div>

      {/* Foreground Sliding Row */}
      <div
        onClick={() => {
          if (isOpen) {
            setOffsetX(0);
            setIsOpen(false);
            return;
          }
          onPrimaryClick?.();
        }}
        style={{ transform: `translateX(${offsetX}px)` }}
        className="relative z-10 flex items-center bg-light-surface-container-lowest dark:bg-dark-surface-container-low transition-transform duration-200 ease-out cursor-pointer hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container"
      >
        <div className="flex-1 min-w-0">{children}</div>
        <button
          type="button"
          onClick={toggleReveal}
          aria-label={isOpen ? 'Hide quick actions' : 'Show Print, Challan and Share actions'}
          title="Swipe left or tap for Print / Challan / Share"
          className="px-2.5 self-stretch flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary shrink-0"
        >
          <span
            className={`material-symbols-outlined text-[20px] transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          >
            chevron_left
          </span>
        </button>
      </div>
    </div>
  );
};
