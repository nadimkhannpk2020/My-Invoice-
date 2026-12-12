import React, { useEffect, useState } from 'react';
import { FirmProfile } from '../types';
import { useApp } from '../context/AppContext';
import { Modal } from './Modal';
import { triggerActionFeedback } from '../utils/haptics';

interface LockedFormModalProps {
  firm: FirmProfile | null;
  onClose: () => void;
  onUnlocked?: (firm: FirmProfile) => void;
}

/**
 * Play Store Policy-Compliant Freemium Unlock Modal.
 * STRICT RULE: Contains ZERO external payment links, UPI QR codes, or checkout buttons.
 */
export const LockedFormModal: React.FC<LockedFormModalProps> = ({
  firm,
  onClose,
  onUnlocked,
}) => {
  const { unlockFormWithRewardedAd, remoteSettings } = useApp();
  const [loadingAd, setLoadingAd] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setStatusMessage(null);
    setLoadingAd(false);
  }, [firm?.id]);

  const handleWatchRewardedAd = async (e: React.MouseEvent<HTMLButtonElement>) => {
    triggerActionFeedback(e);
    if (!firm || loadingAd) return;
    setStatusMessage(null);
    setLoadingAd(true);
    try {
      const result = await unlockFormWithRewardedAd(firm);
      if (result.earned) {
        onUnlocked?.(firm);
        onClose();
      } else if (result.message) {
        setStatusMessage(result.message);
      }
    } finally {
      setLoadingAd(false);
    }
  };

  return (
    <Modal
      open={Boolean(firm)}
      title="Unlock This Form"
      subtitle={firm ? `Firm ${firm.slotNumber} · ${firm.name}` : undefined}
      onClose={loadingAd ? () => {} : onClose}
      maxWidthClass="max-w-md"
    >
      {firm && (
        <div className="flex flex-col gap-4 pb-2">
          {/* Locked Form Summary */}
          <div className="p-3.5 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                lock
              </span>
            </div>
            <div className="min-w-0">
              <p className="font-headline text-[14.5px] font-bold text-light-on-surface dark:text-dark-on-surface truncate">
                {firm.name}
              </p>
              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Firm {firm.slotNumber} · {firm.businessType}
              </p>
            </div>
          </div>

          {/* Option 1: Rewarded Video Ad (24-Hour Unlock for This Form Only) */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#0F2C59] to-[#0B6E4F] text-white flex flex-col gap-3 shadow-sm">
            <div className="flex items-start gap-2.5">
              <span className="material-symbols-outlined text-[22px] text-amber-300 shrink-0 mt-0.5" aria-hidden="true">
                play_circle
              </span>
              <div>
                <h3 className="font-headline text-[14.5px] font-bold text-white">
                  Free 24-Hour Unlock
                </h3>
                <p className="text-[12px] text-white/85 leading-snug mt-0.5">
                  Watch one short video ad to unlock <strong>{firm.name}</strong> for 24 hours.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={loadingAd || !remoteSettings.adsEnabled}
              onClick={handleWatchRewardedAd}
              className="w-full min-h-[48px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-bold text-[13.5px] inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {loadingAd ? 'hourglass_top' : 'ondemand_video'}
              </span>
              <span>
                {loadingAd
                  ? 'Loading Video Ad...'
                  : !remoteSettings.adsEnabled
                    ? 'Video Ads Currently Paused'
                    : 'Watch Video Ad to Unlock for 24 Hours'}
              </span>
            </button>

            {statusMessage && (
              <p
                role="status"
                className="text-[12px] font-medium text-amber-100 bg-black/25 px-3 py-2 rounded-lg leading-snug"
              >
                {statusMessage}
              </p>
            )}
          </div>

          {/* Option 2: Pro Plan — Coming Soon (Strictly Informational, Zero External Payment Links) */}
          <div className="p-4 rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-headline text-[14.5px] font-bold text-light-primary dark:text-dark-primary flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  workspace_premium
                </span>
                <span>Pro Plan — Coming Soon</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-light-primary/10 text-light-primary dark:text-dark-primary text-[10px] font-bold uppercase">
                Coming Soon
              </span>
            </div>
            <p className="text-[12.5px] text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              Permanent access to all 8 business forms, Multi-User Team Access (Owner / Editor / Viewer), Desktop Web Portal, and a 100% Ad-Free billing experience.
            </p>
          </div>

          <button
            type="button"
            disabled={loadingAd}
            onClick={onClose}
            className="w-full min-h-[42px] rounded-xl border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface text-[13px] font-semibold"
          >
            Close
          </button>
        </div>
      )}
    </Modal>
  );
};
