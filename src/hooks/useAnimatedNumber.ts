import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly animates a numeric KPI value from 0 (on mount / resetKey change)
 * or from the previous value to the new target over `durationMs` (default 600ms).
 * Respects prefers-reduced-motion.
 */
export function useAnimatedNumber(
  target: number,
  durationMs = 600,
  resetKey?: string | number
): number {
  const safeTarget = Number.isFinite(target) ? target : 0;
  const [displayValue, setDisplayValue] = useState<number>(0);
  const prevTargetRef = useRef<number>(0);
  const lastResetKeyRef = useRef<string | number | undefined>(resetKey);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || durationMs <= 0) {
      prevTargetRef.current = safeTarget;
      lastResetKeyRef.current = resetKey;
      setDisplayValue(safeTarget);
      return;
    }

    const isReset = lastResetKeyRef.current !== resetKey;
    lastResetKeyRef.current = resetKey;
    const startVal = isReset ? 0 : prevTargetRef.current;
    const delta = safeTarget - startVal;

    if (Math.abs(delta) < 0.001) {
      setDisplayValue(safeTarget);
      prevTargetRef.current = safeTarget;
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-out cubic for crisp deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = startVal + delta * eased;
      setDisplayValue(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevTargetRef.current = safeTarget;
        setDisplayValue(safeTarget);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      prevTargetRef.current = safeTarget;
    };
  }, [safeTarget, durationMs, resetKey]);

  return displayValue;
}
