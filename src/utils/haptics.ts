import type React from 'react';

export type HapticKind = 'tap' | 'medium' | 'success' | 'warning';

function webVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Fail silently on unsupported browsers / iOS / restricted webviews
  }
}

export function triggerHaptic(kind: HapticKind = 'tap'): void {
  try {
    if (kind === 'success') {
      webVibrate(35);
      return;
    }
    if (kind === 'warning') {
      webVibrate([25, 35, 25]);
      return;
    }
    if (kind === 'medium') {
      webVibrate(35);
      return;
    }
    webVibrate(14);
  } catch {
    // Fail silently
  }
}

/**
 * Triggers a gentle 35ms mobile haptic vibration (standard browser API, zero extra packages)
 * and plays a crisp CSS micro-vibrate press effect on the clicked button.
 */
export function triggerActionFeedback(
  eventOrElement?: React.MouseEvent<HTMLElement> | HTMLElement | null
): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  } catch {
    // Fail silently
  }

  try {
    const el: HTMLElement | null =
      eventOrElement && 'currentTarget' in eventOrElement
        ? (eventOrElement.currentTarget as HTMLElement | null)
        : (eventOrElement as HTMLElement | null);

    if (el && el.classList) {
      el.classList.remove('animate-btn-vibrate');
      // Force reflow so rapid re-clicks replay the animation cleanly
      void el.offsetWidth;
      el.classList.add('animate-btn-vibrate');
      window.setTimeout(() => {
        try {
          el.classList.remove('animate-btn-vibrate');
        } catch {
          // ignore
        }
      }, 240);
    }
  } catch {
    // Fail silently
  }
}
