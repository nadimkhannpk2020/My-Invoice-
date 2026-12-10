import React, { useRef, useState } from 'react';
import { triggerHaptic } from '../utils/haptics';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  children: React.ReactNode;
}

const PULL_THRESHOLD = 66;
const MAX_PULL = 96;

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ onRefresh, children }) => {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (refreshing || e.touches.length !== 1) return;
    if (typeof window !== 'undefined' && window.scrollY > 2) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [role="dialog"], [data-swipe-ignore="true"]')) {
      return;
    }
    startYRef.current = e.touches[0].clientY;
    activeRef.current = true;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!activeRef.current || startYRef.current === null || refreshing) return;
    if (typeof window !== 'undefined' && window.scrollY > 2) {
      activeRef.current = false;
      setPullDistance(0);
      return;
    }
    const dy = e.touches[0].clientY - startYRef.current;
    if (dy <= 0) {
      setPullDistance(0);
      return;
    }
    // Rubber-band spring resistance
    const damped = Math.min(MAX_PULL, Math.pow(dy, 0.85));
    setPullDistance(damped);
  };

  const handleTouchEnd = async () => {
    if (!activeRef.current) return;
    activeRef.current = false;
    startYRef.current = null;

    if (pullDistance >= PULL_THRESHOLD && !refreshing) {
      setRefreshing(true);
      setPullDistance(48);
      triggerHaptic('tap');
      try {
        await Promise.resolve(onRefresh());
      } finally {
        window.setTimeout(() => {
          setRefreshing(false);
          setPullDistance(0);
        }, 420);
      }
    } else {
      setPullDistance(0);
    }
  };

  const progress = Math.min(1, pullDistance / PULL_THRESHOLD);

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className="relative"
    >
      <div
        className="no-print overflow-hidden flex items-center justify-center transition-[height,opacity] duration-200 ease-out"
        style={{
          height: refreshing ? 46 : pullDistance > 6 ? Math.round(pullDistance * 0.72) : 0,
          opacity: refreshing ? 1 : progress,
        }}
        aria-live="polite"
      >
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant shadow-sm text-[12px] font-semibold text-light-primary dark:text-dark-primary">
          <span
            className={`material-symbols-outlined text-[18px] ${refreshing ? 'animate-spin' : ''}`}
            style={
              !refreshing
                ? { transform: `rotate(${Math.round(progress * 300)}deg)` }
                : undefined
            }
          >
            {refreshing ? 'progress_activity' : 'refresh'}
          </span>
          <span>
            {refreshing
              ? 'MY INVOICE · Refreshing...'
              : pullDistance >= PULL_THRESHOLD
              ? 'Release to refresh MY INVOICE'
              : 'Pull down to refresh'}
          </span>
        </div>
      </div>
      {children}
    </div>
  );
};
