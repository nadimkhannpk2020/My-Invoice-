import React from 'react';
import { Modal } from './Modal';

export interface PendingDriveUpload {
  filename: string;
  description: string;
  mimeType: string;
  buildBlob: () => Blob;
}

interface DriveUploadConfirmModalProps {
  pending: PendingDriveUpload | null;
  uploading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DriveUploadConfirmModal: React.FC<DriveUploadConfirmModalProps> = ({
  pending,
  uploading,
  onCancel,
  onConfirm,
}) => {
  return (
    <Modal
      open={pending !== null}
      title="Confirm Save to Google Drive"
      onClose={uploading ? () => undefined : onCancel}
    >
      {pending && (
        <div className="flex flex-col gap-4">
          <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              File to create in your Google Drive
            </span>
            <p className="font-mono text-mono-sm font-semibold text-light-primary dark:text-dark-primary break-all">
              {pending.filename}
            </p>
            <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {pending.description}
            </p>
          </div>
          <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Proceed to save this file to your connected Google Drive account?
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={uploading}
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant text-label-md disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={uploading}
              onClick={onConfirm}
              className="flex-1 py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-label-lg disabled:opacity-50"
            >
              {uploading ? 'Uploading…' : 'Confirm & Save to Drive'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
