import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { Modal } from '../components/Modal';
import { ColumnConfig, ColumnTarget } from '../types';

export const ColumnManagerView: React.FC = () => {
  const {
    activeFirm,
    isPharmacy,
    workspace,
    saveColumnProfile,
    addCustomColumn,
    removeCustomColumn,
    navigate,
  } = useApp();

  const targets: Array<{ id: ColumnTarget; label: string }> = isPharmacy
    ? [
        { id: 'pharma', label: 'Form 1: Pharmacy Invoice' },
        { id: 'surgical', label: 'Form 2: Surgical / Supply' },
        { id: 'general', label: 'Form 3: General Invoice' },
        { id: 'purchase', label: 'Purchase Entry' },
        { id: 'stock', label: 'Stock Register' },
      ]
    : [
        { id: 'general', label: 'Sales Invoice' },
        { id: 'purchase', label: 'Purchase Entry' },
        { id: 'stock', label: 'Stock Register' },
        { id: 'pharma', label: 'Alternate Invoice Layout' },
        { id: 'surgical', label: 'Supply / Quote Layout' },
      ];

  const defaultTarget: ColumnTarget = isPharmacy ? 'pharma' : 'general';
  const [target, setTarget] = useState<ColumnTarget>(defaultTarget);
  const [localCols, setLocalCols] = useState<ColumnConfig[]>(() =>
    structuredClone(workspace.columnProfiles[defaultTarget] || [])
  );
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [inlineCustomName, setInlineCustomName] = useState('');

  useEffect(() => {
    const nextDefault: ColumnTarget = isPharmacy ? 'pharma' : 'general';
    setTarget(nextDefault);
    setLocalCols(structuredClone(workspace.columnProfiles[nextDefault] || []));
  }, [activeFirm.id, isPharmacy]);

  const handleSelectTarget = (nextTarget: ColumnTarget) => {
    setTarget(nextTarget);
    setLocalCols(structuredClone(workspace.columnProfiles[nextTarget] || []));
  };

  const toggleCol = (id: string) => {
    setLocalCols((prev) => {
      const next = prev.map((c) =>
        c.id === id && !c.mandatory ? { ...c, visible: !c.visible } : c
      );
      saveColumnProfile(target, next);
      return next;
    });
  };

  const handleDeleteCustomCol = (id: string) => {
    removeCustomColumn(target, id);
    setLocalCols((prev) => prev.filter((c) => c.id !== id || !c.isCustom));
  };

  const handleCreateCustomColumn = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const created = addCustomColumn(target, trimmed);
    setLocalCols((prev) => [...prev, created]);
  };

  const moveCol = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= localCols.length) return;
    const copy = [...localCols];
    const [removed] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, removed);
    setLocalCols(copy);
    saveColumnProfile(target, copy);
  };

  const handleSave = () => {
    saveColumnProfile(target, localCols);
    navigate(target === 'purchase' ? 'purchase-entry' : target === 'stock' ? 'batch-stock' : 'sales-invoice');
  };

  return (
    <LayoutShell
      title="Column Manager"
      subtitle={`${activeFirm.name} · ${isPharmacy ? 'Pharmacy Profile' : `${activeFirm.businessType} Profile`}`}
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
          Done &amp; Return to Form
        </button>
      }
    >
      {/* Target Form / Register Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {targets.map((tItem) => {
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

      {/* Inline Manual Custom Column Creator */}
      <section className="p-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-headline text-title-md text-light-primary dark:text-dark-primary flex items-center gap-1.5">
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_box
            </span>
            Create Custom Column Manually
          </h2>
          <span className="text-[11px] text-light-on-surface-variant">
            Appears immediately on Invoice
          </span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!inlineCustomName.trim()) return;
            handleCreateCustomColumn(inlineCustomName);
            setInlineCustomName('');
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={inlineCustomName}
            onChange={(e) => setInlineCustomName(e.target.value)}
            placeholder={
              isPharmacy
                ? 'Enter custom column name (e.g. Rack No, Cold Chain, Doctor Ref)'
                : 'Enter custom column name (e.g. Part No, Vehicle Model, Warranty, Color)'
            }
            className="flex-1 min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
          />
          <button
            type="submit"
            className="min-h-[50px] px-5 py-2.5 rounded-xl bg-light-secondary text-light-on-secondary text-[14px] font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              add_circle
            </span>
            <span>Add &amp; Enable Column</span>
          </button>
        </form>
      </section>

      {/* Printing Rule Banner */}
      <div className="p-3 rounded-md bg-light-secondary-container/60 dark:bg-dark-secondary-container/40 text-light-on-secondary-container dark:text-dark-on-secondary-container flex items-start gap-2.5">
        <span className="material-symbols-outlined text-title-lg shrink-0" aria-hidden="true">
          print_lock
        </span>
        <p className="font-body text-body-sm">
          <strong>Live Sync &amp; Smart Print Rule:</strong> Ticking any standard or custom column activates it immediately in your Invoice sheet and PDF output. Disabled columns stay cleanly hidden.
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
                <div className="flex items-center gap-1.5">
                  <p
                    className={`font-body text-title-md truncate ${
                      col.visible
                        ? 'text-light-on-surface dark:text-dark-on-surface'
                        : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                    }`}
                  >
                    {col.label}
                  </p>
                  {col.isCustom && (
                    <span className="px-1.5 py-0.5 rounded bg-light-secondary-container text-light-on-secondary-container text-[10px] font-semibold">
                      Custom
                    </span>
                  )}
                </div>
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

            <div className="flex items-center gap-2.5 shrink-0">
              {col.isCustom && (
                <button
                  type="button"
                  onClick={() => handleDeleteCustomCol(col.id)}
                  aria-label={`Delete custom column ${col.label}`}
                  className="text-light-error hover:opacity-80 p-1"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    delete
                  </span>
                </button>
              )}
              {col.mandatory ? (
                <span className="material-symbols-outlined text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true">
                  lock
                </span>
              ) : (
                <input
                  type="checkbox"
                  checked={col.visible}
                  onChange={() => toggleCol(col.id)}
                  aria-label={`Enable column ${col.label}`}
                  className="w-5 h-5 rounded text-light-secondary focus:ring-light-secondary shrink-0 cursor-pointer"
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <Modal open={customModalOpen} title="Add Custom Column" onClose={() => setCustomModalOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customLabel.trim()) return;
            handleCreateCustomColumn(customLabel);
            setCustomLabel('');
            setCustomModalOpen(false);
          }}
          className="flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Column Title *
            </span>
            <input
              required
              type="text"
              value={customLabel}
              onChange={(e) => setCustomLabel(e.target.value)}
              placeholder="e.g. Part No, Rack No, Vehicle Model, Warranty"
              className="w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px]"
            />
          </label>
          <button type="submit" className="min-h-[50px] rounded-xl bg-light-primary text-light-on-primary text-[15px] font-bold">
            Add &amp; Enable Column in {targets.find((tItem) => tItem.id === target)?.label}
          </button>
        </form>
      </Modal>
    </LayoutShell>
  );
};
