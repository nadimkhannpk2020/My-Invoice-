import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { ColumnConfig, ColumnTarget } from '../types';

const TARGETS: Array<{ id: ColumnTarget; label: string }> = [
  { id: 'pharma', label: 'Form 1: Pharmacy' },
  { id: 'surgical', label: 'Form 2: Surgical / Supply' },
  { id: 'general', label: 'Form 3: General Sales' },
  { id: 'purchase', label: 'Purchase Entry' },
  { id: 'stock', label: 'Stock Register' },
];

export const ColumnManagerView: React.FC = () => {
  const { workspace, saveColumnProfile, addCustomColumn, navigate } = useApp();
  const [target, setTarget] = useState<ColumnTarget>('pharma');
  const [localCols, setLocalCols] = useState<ColumnConfig[]>(() =>
    structuredClone(workspace.columnProfiles.pharma)
  );
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState('');

  const handleSelectTarget = (nextTarget: ColumnTarget) => {
    setTarget(nextTarget);
    setLocalCols(structuredClone(workspace.columnProfiles[nextTarget] || []));
  };

  const toggleCol = (id: string) => {
    setLocalCols((prev) =>
      prev.map((c) => (c.id === id && !c.mandatory ? { ...c, visible: !c.visible } : c))
    );
  };

  const moveCol = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= localCols.length) return;
    const copy = [...localCols];
    const [removed] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, removed);
    setLocalCols(copy);
  };

  const handleSave = () => {
    saveColumnProfile(target, localCols);
    navigate(target === 'purchase' ? 'purchase-entry' : target === 'stock' ? 'batch-stock' : 'sales-invoice');
  };

  return (
    <LayoutShell
      title="Column Manager"
      subtitle="Profile: Wholesale Standard"
      backTo="sales-invoice"
      headerRight={
        <button
          type="button"
          onClick={() => setCustomModalOpen(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            add
          </span>
          <span>Custom</span>
        </button>
      }
      stickyFooter={
        <button
          type="button"
          onClick={handleSave}
          className="w-full py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg"
        >
          Save Column Profile
        </button>
      }
    >
      {/* Target Form / Register Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {TARGETS.map((tItem) => {
          const active = target === tItem.id;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => handleSelectTarget(tItem.id)}
              className={`px-3 py-1.5 rounded-full text-label-sm whitespace-nowrap transition-colors ${
                active
                  ? 'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              {tItem.label}
            </button>
          );
        })}
      </div>

      {/* Printing Rule Banner */}
      <div className="p-3 rounded-md bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-start gap-2.5">
        <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
          print_lock
        </span>
        <p className="font-body text-body-sm">
          <strong>Smart Print Rule:</strong> Disabled or completely blank optional columns are automatically hidden on printed invoices with zero blank gaps.
        </p>
      </div>

      {/* Reorderable Column List */}
      <div className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant divide-y divide-light-outline-variant dark:divide-dark-outline-variant overflow-hidden">
        {localCols.map((col, idx) => (
          <div
            key={col.id}
            className={`p-3.5 flex items-center justify-between gap-2 ${
              !col.visible ? 'bg-light-surface-container-low/50 dark:bg-dark-surface-container/60' : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex flex-col gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveCol(idx, -1)}
                  aria-label="Move up"
                  className="text-light-on-surface-variant disabled:opacity-25 hover:text-light-primary"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    keyboard_arrow_up
                  </span>
                </button>
                <button
                  type="button"
                  disabled={idx === localCols.length - 1}
                  onClick={() => moveCol(idx, 1)}
                  aria-label="Move down"
                  className="text-light-on-surface-variant disabled:opacity-25 hover:text-light-primary"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    keyboard_arrow_down
                  </span>
                </button>
              </div>
              <div className="min-w-0">
                <p
                  className={`font-body text-title-md truncate ${
                    col.visible
                      ? 'text-light-on-surface dark:text-dark-on-surface'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {col.label}
                </p>
                <span
                  className={`text-label-sm ${
                    col.mandatory
                      ? 'text-light-primary dark:text-dark-primary font-semibold'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                  }`}
                >
                  {col.subtitle}
                </span>
              </div>
            </div>

            {col.mandatory ? (
              <span className="material-symbols-outlined text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">
                lock
              </span>
            ) : (
              <input
                type="checkbox"
                checked={col.visible}
                onChange={() => toggleCol(col.id)}
                className="w-5 h-5 rounded text-light-secondary focus:ring-light-secondary shrink-0"
              />
            )}
          </div>
        ))}
      </div>

      <Modal open={customModalOpen} title="Add Custom Column" onClose={() => setCustomModalOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customLabel.trim()) return;
            addCustomColumn(target, customLabel.trim());
            const newId = `custom_${customLabel.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}_${Date.now().toString().slice(-3)}`;
            setLocalCols((prev) => [
              ...prev,
              { id: newId, label: customLabel.trim(), subtitle: 'Custom Field · Editable', visible: true, isCustom: true },
            ]);
            setCustomLabel('');
            setCustomModalOpen(false);
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Column Title</span>
            <input
              required
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="e.g. Rack No, Cold Chain, Doctor Ref"
              className="px-3 py-2 rounded-md border border-light-outline-variant bg-white dark:bg-dark-surface text-body-md"
            />
          </label>
          <button type="submit" className="py-2.5 rounded-md bg-light-primary text-light-on-primary text-label-lg">
            Add Column to {TARGETS.find((tItem) => tItem.id === target)?.label}
          </button>
        </form>
      </Modal>
    </LayoutShell>
  );
};
