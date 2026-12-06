import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { DrugSchedule } from '../types';

export const AddMedicineView: React.FC = () => {
  const { workspace, editingMedicineId, saveMedicine, navigate, showToast } = useApp();

  const existing = useMemo(
    () => workspace.medicines.find((m) => m.id === editingMedicineId) || null,
    [workspace.medicines, editingMedicineId]
  );

  const [name, setName] = useState(existing?.name ?? 'Telma 40mg Tablet');
  const [genericSalt, setGenericSalt] = useState(existing?.genericSalt ?? 'Telmisartan IP 40mg');
  const [code, setCode] = useState(existing?.code ?? `MED${149 + workspace.medicines.length}`);
  const [pack, setPack] = useState(existing?.pack ?? '1x15 Tab');
  const [manufacturer, setManufacturer] = useState(existing?.manufacturer ?? 'Glenmark Pharma');
  const [category, setCategory] = useState(existing?.category ?? 'Tablet / Cardiac');
  const [hsn, setHsn] = useState(existing?.hsn ?? '30049099');
  const [gstPercent, setGstPercent] = useState<number>(existing?.gstPercent ?? 12);
  const [mrp, setMrp] = useState<number>(existing?.mrp ?? 224.0);
  const [purRate, setPurRate] = useState<number>(existing?.purRate ?? 152.0);
  const [saleRate, setSaleRate] = useState<number>(existing?.saleRate ?? 168.0);
  const [schedule, setSchedule] = useState<DrugSchedule>(existing?.schedule ?? 'H');
  const [barcode, setBarcode] = useState(existing?.barcode ?? '8901234567890');
  const [minStock, setMinStock] = useState<number>(existing?.minStock ?? 40);
  const [reorderLevel, setReorderLevel] = useState<number>(existing?.reorderLevel ?? 75);
  const [rxRequired, setRxRequired] = useState<boolean>(existing?.rxRequired ?? true);
  const [active, setActive] = useState<boolean>(existing?.active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    saveMedicine(
      {
        name: name.trim(),
        genericSalt: genericSalt.trim(),
        code: code.trim(),
        pack: pack.trim(),
        manufacturer: manufacturer.trim(),
        category,
        hsn: hsn.trim(),
        gstPercent,
        oldMrp: existing?.oldMrp ?? mrp,
        mrp,
        purRate,
        saleRate,
        schedule,
        barcode: barcode.trim(),
        minStock,
        reorderLevel,
        rxRequired,
        active,
        formType: 'pharma',
      },
      existing?.id
    );
    navigate('medicine-master');
  };

  return (
    <LayoutShell
      title={existing ? 'Edit Medicine SKU' : 'Add New Medicine'}
      subtitle="Medicine Master · SKU Setup"
      backTo="medicine-master"
      headerRight={
        <button
          type="button"
          onClick={() => {
            const generated = `890${Math.floor(1000000000 + Math.random() * 8999999999)}`;
            setBarcode(generated);
            showToast(`Scanned/generated barcode ${generated}`);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-primary-container text-light-on-primary text-label-sm"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            qr_code_scanner
          </span>
          <span>Scan</span>
        </button>
      }
      stickyFooter={
        <button
          type="submit"
          form="add-medicine-form"
          className="w-full py-2.5 rounded-md bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-label-lg"
        >
          {existing ? 'Update Medicine' : 'Save Medicine'}
        </button>
      }
    >
      <form id="add-medicine-form" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Core Identification */}
        <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
          <h2 className="font-body text-label-md text-light-primary dark:text-dark-primary">
            Identification &amp; Composition
          </h2>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Medicine / Brand Name *</span>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label-sm text-light-on-surface-variant">Generic / Salt Name</span>
            <input
              type="text"
              value={genericSalt}
              onChange={(e) => setGenericSalt(e.target.value)}
              className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Item Code</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Pack Size</span>
              <input
                type="text"
                value={pack}
                onChange={(e) => setPack(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Manufacturer</span>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label-sm text-light-on-surface-variant">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
              >
                <option value="Tablet / Cardiac">Tablet / Cardiac</option>
                <option value="Antibiotic">Antibiotic</option>
                <option value="Syrup">Syrup</option>
                <option value="Injection">Injection</option>
                <option value="Analgesic / Antipyretic">Analgesic / Antipyretic</option>
                <option value="Gastro / PPI">Gastro / PPI</option>
                <option value="Surgical Consumable">Surgical Consumable</option>
              </select>
            </label>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          {/* Tax & Pricing */}
          <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <h2 className="font-body text-label-md text-light-primary dark:text-dark-primary">
              GST &amp; Pricing
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">HSN Code</span>
                <input
                  type="text"
                  value={hsn}
                  onChange={(e) => setHsn(e.target.value)}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-mono text-mono-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">GST %</span>
                <select
                  value={gstPercent}
                  onChange={(e) => setGstPercent(Number(e.target.value))}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
                >
                  <option value={12}>12%</option>
                  <option value={5}>5%</option>
                  <option value={18}>18%</option>
                  <option value={0}>0% (Exempt)</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">MRP (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  value={mrp}
                  onChange={(e) => setMrp(Number(e.target.value))}
                  className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Pur Rate</span>
                <input
                  type="number"
                  step="0.01"
                  value={purRate}
                  onChange={(e) => setPurRate(Number(e.target.value))}
                  className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Sale Rate</span>
                <input
                  type="number"
                  step="0.01"
                  value={saleRate}
                  onChange={(e) => setSaleRate(Number(e.target.value))}
                  className="px-2.5 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md tabular-nums"
                />
              </label>
            </div>
          </section>

          {/* Drug Schedule & Stock Rules */}
          <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <h2 className="font-body text-label-md text-light-primary dark:text-dark-primary">
              Drug Schedule &amp; Stock Control
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Drug Schedule</span>
                <select
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value as DrugSchedule)}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md"
                >
                  <option value="H">Schedule H</option>
                  <option value="H1">Schedule H1</option>
                  <option value="X">Schedule X</option>
                  <option value="OTC">OTC / General</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Barcode</span>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-mono text-mono-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Min Stock Level</span>
                <input
                  type="number"
                  value={minStock}
                  onChange={(e) => setMinStock(Number(e.target.value))}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-label-sm text-light-on-surface-variant">Reorder Level</span>
                <input
                  type="number"
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(Number(e.target.value))}
                  className="px-3 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-white dark:bg-dark-surface font-body text-body-md tabular-nums"
                />
              </label>
            </div>
            <label className="flex items-center justify-between pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant cursor-pointer">
              <span className="text-body-md font-medium">Prescription Required</span>
              <input
                type="checkbox"
                checked={rxRequired}
                onChange={(e) => setRxRequired(e.target.checked)}
                className="w-5 h-5 rounded text-light-secondary"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-body-md font-medium">Active SKU</span>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-5 h-5 rounded text-light-secondary"
              />
            </label>
          </section>
        </div>
      </form>
    </LayoutShell>
  );
};
