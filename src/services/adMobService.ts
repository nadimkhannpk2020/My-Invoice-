import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdPosition,
  BannerAdSize,
  RewardAdPluginEvents,
} from '@capacitor-community/admob';

/**
 * STRICT TEST MODE ONLY — Google Official AdMob Test Ad Unit IDs.
 * Do NOT replace with production IDs until Play Store release setup.
 */
export const ADMOB_TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
export const ADMOB_TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';
export const ADMOB_TEST_INTERSTITIAL_ID = 'ca-app-pub-3940256099942544/1033173712';
export const ADMOB_TEST_REWARDED_ID = 'ca-app-pub-3940256099942544/5224354917';

const ACTIVITY_COUNTER_KEY = 'my_invoice_ad_activity_counter_v1';
const INTERSTITIAL_COOLDOWN_MS = 45_000;
const ACTIVITY_DEDUPE_WINDOW_MS = 650;

export function isNativeAndroidPlatform(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

class AdMobController {
  private initialized = false;
  private initializingPromise: Promise<void> | null = null;
  private adsAllowed = false;
  private adThreshold = 5;
  private bannerVisible = false;
  private bannerMarginDp = 68;
  private lastInterstitialShownAt = 0;
  private interstitialPrepared = false;
  private interstitialLoading = false;
  private interstitialShowing = false;
  private lastActivityKey = '';
  private lastActivityAt = 0;

  private readActivityCounter(): number {
    try {
      const raw = localStorage.getItem(ACTIVITY_COUNTER_KEY);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private writeActivityCounter(val: number): void {
    try {
      localStorage.setItem(ACTIVITY_COUNTER_KEY, String(Math.max(0, Math.floor(val))));
    } catch {
      // ignore storage errors
    }
  }

  /**
   * Synchronizes remote AdMob policy flags (`adsEnabled` && `!isVip`) and remote threshold.
   * Immediately removes any active banner when ads are disabled or user is VIP/Pro.
   */
  public configure(params: { adsAllowed: boolean; adThreshold: number }): void {
    const nextAllowed = Boolean(params.adsAllowed) && isNativeAndroidPlatform();
    const nextThreshold = Math.max(1, Math.min(50, Math.round(params.adThreshold || 5)));

    this.adsAllowed = nextAllowed;
    this.adThreshold = nextThreshold;

    if (!this.adsAllowed) {
      this.interstitialPrepared = false;
      void this.hideAndRemoveBanner();
      return;
    }

    void this.ensureInitialized().then(() => {
      void this.preloadInterstitial();
    });
  }

  public isAdsActive(): boolean {
    return this.adsAllowed && isNativeAndroidPlatform();
  }

  public async ensureInitialized(): Promise<boolean> {
    if (!isNativeAndroidPlatform()) return false;
    if (this.initialized) return true;
    if (this.initializingPromise) {
      await this.initializingPromise;
      return this.initialized;
    }
    this.initializingPromise = (async () => {
      try {
        await AdMob.initialize({
          initializeForTesting: true,
        });
        this.initialized = true;
      } catch {
        this.initialized = false;
      } finally {
        this.initializingPromise = null;
      }
    })();
    await this.initializingPromise;
    return this.initialized;
  }

  /**
   * Rule A: Policy-Safe Adaptive Bottom Banner Ad cleanly above the Bottom Navigation Bar.
   */
  public async syncBottomBanner(options: {
    shouldDisplay: boolean;
    bottomMarginDp?: number;
  }): Promise<void> {
    if (!isNativeAndroidPlatform()) return;

    const wantVisible = Boolean(options.shouldDisplay) && this.adsAllowed;
    const nextMargin = Math.max(0, Math.round(options.bottomMarginDp ?? 68));

    if (!wantVisible) {
      await this.hideAndRemoveBanner();
      return;
    }

    const ready = await this.ensureInitialized();
    if (!ready || !this.adsAllowed) return;

    if (this.bannerVisible && this.bannerMarginDp === nextMargin) {
      return;
    }

    try {
      if (this.bannerVisible) {
        await AdMob.removeBanner().catch(() => {});
      }
      await AdMob.showBanner({
        adId: ADMOB_TEST_BANNER_ID,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position: BannerAdPosition.BOTTOM_CENTER,
        margin: nextMargin,
        isTesting: true,
      });
      this.bannerVisible = true;
      this.bannerMarginDp = nextMargin;
    } catch {
      this.bannerVisible = false;
    }
  }

  public async hideAndRemoveBanner(): Promise<void> {
    if (!isNativeAndroidPlatform()) return;
    if (!this.bannerVisible) return;
    this.bannerVisible = false;
    try {
      await AdMob.removeBanner();
    } catch {
      // ignore if banner was already removed
    }
  }

  private async preloadInterstitial(): Promise<void> {
    if (!this.adsAllowed || !isNativeAndroidPlatform()) return;
    if (this.interstitialPrepared || this.interstitialLoading) return;
    const ready = await this.ensureInitialized();
    if (!ready || !this.adsAllowed) return;

    this.interstitialLoading = true;
    try {
      await AdMob.prepareInterstitial({
        adId: ADMOB_TEST_INTERSTITIAL_ID,
        isTesting: true,
      });
      this.interstitialPrepared = true;
    } catch {
      this.interstitialPrepared = false;
    } finally {
      this.interstitialLoading = false;
    }
  }

  private async showPolicySafeInterstitial(): Promise<boolean> {
    if (!this.adsAllowed || !isNativeAndroidPlatform()) return false;
    if (this.interstitialShowing) return false;

    const now = Date.now();
    if (now - this.lastInterstitialShownAt < INTERSTITIAL_COOLDOWN_MS) {
      return false;
    }

    const ready = await this.ensureInitialized();
    if (!ready || !this.adsAllowed) return false;

    this.interstitialShowing = true;
    try {
      if (!this.interstitialPrepared) {
        await AdMob.prepareInterstitial({
          adId: ADMOB_TEST_INTERSTITIAL_ID,
          isTesting: true,
        });
        this.interstitialPrepared = true;
      }
      await AdMob.showInterstitial();
      this.lastInterstitialShownAt = Date.now();
      this.interstitialPrepared = false;
      window.setTimeout(() => {
        void this.preloadInterstitial();
      }, 1500);
      return true;
    } catch {
      this.interstitialPrepared = false;
      return false;
    } finally {
      this.interstitialShowing = false;
    }
  }

  /**
   * Rule B: Global Activity Interstitial Ad Counter across all unlocked forms.
   * Increments by 1 once per completed save/print/export/share action.
   * At `adThreshold`, shows 1 Test Interstitial Ad (with 45s cooldown) and resets to 0.
   */
  public recordAdActivity(actionTag = 'activity'): void {
    if (!this.adsAllowed || !isNativeAndroidPlatform()) return;

    const now = Date.now();
    if (actionTag === this.lastActivityKey && now - this.lastActivityAt < ACTIVITY_DEDUPE_WINDOW_MS) {
      return;
    }
    this.lastActivityKey = actionTag;
    this.lastActivityAt = now;

    const nextCount = this.readActivityCounter() + 1;
    if (nextCount >= this.adThreshold) {
      this.writeActivityCounter(0);
      window.setTimeout(() => {
        void this.showPolicySafeInterstitial();
      }, 380);
    } else {
      this.writeActivityCounter(nextCount);
      if (nextCount >= this.adThreshold - 1) {
        void this.preloadInterstitial();
      }
    }
  }

  /**
   * Rule C: Form Switch Interstitial Ad when switching between two unlocked forms.
   * Respects the 45-second policy cooldown.
   */
  public triggerFormSwitchInterstitial(): void {
    if (!this.adsAllowed || !isNativeAndroidPlatform()) return;
    window.setTimeout(() => {
      void this.showPolicySafeInterstitial();
    }, 250);
  }

  /**
   * Rewarded Video Ad to unlock a single locked form for 24 hours.
   * Uses ONLY Google's Official Test Rewarded Ad Unit ID.
   */
  public async showRewardedUnlockAd(): Promise<{ earned: boolean; message?: string }> {
    if (!isNativeAndroidPlatform()) {
      return {
        earned: false,
        message: 'Video ads are available on the official MY INVOICE Android Mobile App.',
      };
    }

    const ready = await this.ensureInitialized();
    if (!ready) {
      return {
        earned: false,
        message: 'Ad service is initializing. Please check your internet connection and try again.',
      };
    }

    let earnedByEvent = false;
    let rewardHandle: { remove: () => Promise<void> } | null = null;

    try {
      rewardHandle = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => {
        earnedByEvent = true;
      });

      await AdMob.prepareRewardVideoAd({
        adId: ADMOB_TEST_REWARDED_ID,
        isTesting: true,
      });

      const rewardItem = await AdMob.showRewardVideoAd();
      const earned = Boolean(earnedByEvent || (rewardItem && rewardItem.amount > 0));
      return earned
        ? { earned: true }
        : {
            earned: false,
            message: 'Please watch the full video ad to unlock this form for 24 hours.',
          };
    } catch {
      return {
        earned: false,
        message: 'Unable to load test video ad right now. Please try again in a moment.',
      };
    } finally {
      if (rewardHandle) {
        await rewardHandle.remove().catch(() => {});
      }
    }
  }
}

export const adMobController = new AdMobController();
