import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticKind = 'tap' | 'medium' | 'success' | 'warning';

function webVibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Silently ignore unsupported browser vibration environments
  }
}

export function triggerHaptic(kind: HapticKind = 'tap'): void {
  try {
    if (kind === 'success') {
      Haptics.notification({ type: NotificationType.Success }).catch(() => {
        webVibrate([16, 36, 22]);
      });
      return;
    }
    if (kind === 'warning') {
      Haptics.notification({ type: NotificationType.Warning }).catch(() => {
        webVibrate([24, 40, 24]);
      });
      return;
    }
    if (kind === 'medium') {
      Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {
        webVibrate(16);
      });
      return;
    }
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {
      webVibrate(10);
    });
  } catch {
    webVibrate(kind === 'success' ? [16, 36, 22] : 10);
  }
}
