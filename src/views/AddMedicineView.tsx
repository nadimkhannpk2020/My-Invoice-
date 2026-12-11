import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { LayoutShell } from '../components/LayoutShell';
import { VoiceCommandModal } from '../components/VoiceCommandModal';
import { DrugSchedule } from '../types';
import { parseItemMasterVoiceCommand } from '../utils/voiceCommandUtils';

const INPUT_CLS =
  'w-full min-h-[50px] px-3.5 py-3 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-[15px] text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary/35';
const LABEL_CLS =
  'text-[13px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant';

export const AddMedicineView: React.FC = () => {
  const {
    workspace,
    isPharmacy,
    itemLabel,
    editingMedicineId,
    saveMedicine,
    canCreateOrEdit,
    navigate,
    language,
    showToast,
  } = useApp();
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);

  const existing = useMemo(
    () => workspace.medicines.find((m) => m.id === editingMedicineId) || null,
    [workspace.medicines, editingMedicineId]
  );

  const [name, setName] = useState(existing?.name ?? '');
  const [genericSalt, setGenericSalt] = useState(existing?.genericSalt ?? '');
  const [code, setCode] = useState(
    existing?.code ?? `${isPharmacy ? 'MED' : 'PRD'}${149 + workspace.medicines.length}`
  );
  const [pack, setPack] = useState(existing?.pack ?? '');
  const [manufacturer, setManufacturer] = useState(existing?.manufacturer ?? '');
  const [category, setCategory] = useState(
    existing?.category ?? (isPharmacy ? 'Tablet / Cardiac' : 'General Supply')
  );
  const [hsn, setHsn] = useState(existing?.hsn ?? '');
  const [gstPercent, setGstPercent] = useState<string>(
    existing ? String(existing.gstPercent) : ''
  );
  const [oldMrp, setOldMrp] = useState<string>(
    existing && existing.oldMrp > 0 ? String(existing.oldMrp) : ''
  );
  const [mrp, setMrp] = useState<string>(existing && existing.mrp > 0 ? String(existing.mrp) : '');
  const [purRate, setPurRate] = useState<string>(
    existing && existing.purRate > 0 ? String(existing.purRate) : ''
  );
  const [saleRate, setSaleRate] = useState<string>(
    existing && existing.saleRate > 0 ? String(existing.saleRate) : ''
  );
  const [schedule, setSchedule] = useState<DrugSchedule>(existing?.schedule ?? 'None');
  const [barcode, setBarcode] = useState(existing?.barcode ?? '');
  const [rackLocation, setRackLocation] = useState(existing?.rackLocation ?? '');
  const [minStock, setMinStock] = useState<string>(
    existing && existing.minStock > 0 ? String(existing.minStock) : ''
  );
  const [reorderLevel, setReorderLevel] = useState<string>(
    existing && existing.reorderLevel > 0 ? String(existing.reorderLevel) : ''
  );
  const [rxRequired, setRxRequired] = useState<boolean>(existing?.rxRequired ?? false);
  const [active, setActive] = useState<boolean>(existing?.active ?? true);

  const handleVoiceFill = (transcript: string) => {
    const parsed = parseItemMasterVoiceCommand(transcript);
    if (parsed.name) setName(parsed.name);
    if (parsed.pack) setPack(parsed.pack);
    if (parsed.hsn) setHsn(parsed.hsn);
    if (parsed.gstPercent !== undefined) setGstPercent(String(parsed.gstPercent));
    if (parsed.mrp !== undefined) {
      setMrp(String(parsed.mrp));
      if (parsed.purRate === undefined && !(Number(purRate) > 0)) {
        setPurRate(String(Math.round(parsed.mrp * 0.72 * 100) / 100));
      }
      if (parsed.saleRate === undefined && !(Number(saleRate) > 0)) {
        setSaleRate(String(Math.round(parsed.mrp * 0.85 * 100) / 100));
      }
    }
    if (parsed.purRate !== undefined) setPurRate(String(parsed.purRate));
    if (parsed.saleRate !== undefined) setSaleRate(String(parsed.saleRate));
    if (parsed.rackLocation) setRackLocation(parsed.rackLocation);
    if (parsed.manufacturer) setManufacturer(parsed.manufacturer);
    setVoiceModalOpen(false);
    showToast(`Voice filled ${parsed.name || itemLabel} details — review & save`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const numericMrp = Math.max(0, Number(mrp) || 0);
    const numericOldMrp = Math.max(0, Number(oldMrp) || 0);
    const numericPurRate = Math.max(0, Number(purRate) || 0);
    const numericSaleRate = Math.max(0, Number(saleRate) || 0);
    const numericGst = Math.max(0, Number(gstPercent) || 0);
    const numericMinStock = Math.max(0, Number(minStock) || 0);
    const numericReorder = Math.max(0, Number(reorderLevel) || 0);

    saveMedicine(
      {
        name: name.trim(),
        genericSalt: genericSalt.trim(),
        code: code.trim(),
        pack: pack.trim() || (isPharmacy ? '1x10' : '1 Pc'),
        manufacturer: manufacturer.trim(),
        category,
        hsn: hsn.trim(),
        gstPercent: numericGst,
        oldMrp: numericOldMrp || existing?.oldMrp || numericMrp,
        mrp: numericMrp,
        purRate: numericPurRate,
        saleRate: numericSaleRate,
        schedule: isPharmacy ? schedule : 'None',
        barcode: barcode.trim(),
        rackLocation: rackLocation.trim().toUpperCase(),
        minStock: numericMinStock,
        reorderLevel: numericReorder,
        rxRequired: isPharmacy ? rxRequired : false,
        active,
        formType: isPharmacy ? 'pharma' : 'general',
      },
      existing?.id
    );
    navigate('medicine-master');
  };

  return (
    <LayoutShell
      title={existing ? `Edit ${itemLabel} SKU` : `Add New ${itemLabel}`}
      subtitle={`${itemLabel} Master · SKU Setup`}
      backTo="medicine-master"
      headerRight={
        canCreateOrEdit ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVoiceModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-light-secondary text-light-on-secondary text-label-sm font-semibold"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                mic
              </span>
              <span>Voice Fill</span>
            </button>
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
          </div>
        ) : undefined
      }
      stickyFooter={
        canCreateOrEdit ? (
          <button
            type="submit"
            form="add-medicine-form"
            className="w-full min-h-[52px] rounded-xl bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary text-center font-body text-title-sm font-bold shadow-sm"
          >
            {existing ? `Update ${itemLabel}` : `Save ${itemLabel}`}
          </button>
        ) : undefined
      }
    >
      <form id="add-medicine-form" onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Core Identification */}
        <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-4">
          <h2 className="font-body text-title-sm font-semibold text-light-primary dark:text-dark-primary">
            {isPharmacy ? 'Identification & Composition' : 'Product Identification'}
          </h2>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>
              {isPharmacy ? 'Medicine / Brand Name *' : 'Product Name *'}
            </span>
            <input
              required
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isPharmacy ? 'e.g. Azithral 500mg' : 'e.g. Bosch Brake Pad Set'}
              className={`${INPUT_CLS} font-semibold`}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={LABEL_CLS}>
              {isPharmacy ? 'Generic / Salt Name' : 'Specs / Part No / Description'}
            </span>
            <input
              type="text"
              value={genericSalt}
              onChange={(e) => setGenericSalt(e.target.value)}
              placeholder={isPharmacy ? 'e.g. Azithromycin IP 500mg' : 'Optional description'}
              className={INPUT_CLS}
            />
          </label>
          <div className="grid grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Item Code</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Pack / Unit</span>
              <input
                type="text"
                value={pack}
                onChange={(e) => setPack(e.target.value)}
                placeholder={isPharmacy ? 'e.g. 1x10 Tab' : 'e.g. 1 Pc'}
                className={INPUT_CLS}
              />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                {isPharmacy ? 'Manufacturer' : 'Brand / Manufacturer'}
              </span>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder={isPharmacy ? 'e.g. Cipla / Micro Labs' : 'e.g. Bosch / Stanley'}
                className={INPUT_CLS}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={INPUT_CLS}
              >
                {isPharmacy ? (
                  <>
                    <option value="Tablet / Cardiac">Tablet / Cardiac</option>
                    <option value="Antibiotic">Antibiotic</option>
                    <option value="Syrup">Syrup</option>
                    <option value="Injection">Injection</option>
                    <option value="Analgesic / Antipyretic">Analgesic / Antipyretic</option>
                    <option value="Gastro / PPI">Gastro / PPI</option>
                    <option value="Surgical Consumable">Surgical Consumable</option>
                  </>
                ) : (
                  <>
                    <option value="General Supply">General Supply</option>
                    <option value="Auto Spare Part">Auto Spare Part</option>
                    <option value="Brakes & Engine">Brakes &amp; Engine</option>
                    <option value="Lubricants & Filters">Lubricants &amp; Filters</option>
                    <option value="Hardware & Electrical">Hardware &amp; Electrical</option>
                    <option value="Packaging & Consumables">Packaging &amp; Consumables</option>
                  </>
                )}
              </select>
            </label>
          </div>
        </section>

        <div className="flex flex-col gap-4">
          {/* Tax & Pricing */}
          <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-4">
            <h2 className="font-body text-title-sm font-semibold text-light-primary dark:text-dark-primary">
              GST &amp; Pricing
            </h2>
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>HSN Code</span>
                <input
                  type="text"
                  value={hsn}
                  onChange={(e) => setHsn(e.target.value)}
                  placeholder={isPharmacy ? 'e.g. 30049099' : 'HSN / SAC'}
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>GST %</span>
                <select
                  value={gstPercent}
                  onChange={(e) => setGstPercent(e.target.value)}
                  className={`${INPUT_CLS} font-semibold`}
                >
                  <option value="">Select GST %</option>
                  <option value="0">0% (Exempt)</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>MRP (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={mrp}
                  onChange={(e) => setMrp(e.target.value)}
                  placeholder="0.00"
                  className={`${INPUT_CLS} font-semibold tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Old MRP (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={oldMrp}
                  onChange={(e) => setOldMrp(e.target.value)}
                  placeholder="0.00"
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Purchase Rate (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={purRate}
                  onChange={(e) => setPurRate(e.target.value)}
                  placeholder="0.00"
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Sale Rate (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={saleRate}
                  onChange={(e) => setSaleRate(e.target.value)}
                  placeholder="0.00"
                  className={`${INPUT_CLS} font-semibold tabular-nums`}
                />
              </label>
            </div>
          </section>

          {/* Drug Schedule & Stock Rules */}
          <section className="p-4 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-4">
            <h2 className="font-body text-title-sm font-semibold text-light-primary dark:text-dark-primary">
              {isPharmacy ? 'Drug Schedule & Stock Control' : 'Stock Control & Barcode'}
            </h2>
            <div className={`grid gap-3.5 ${isPharmacy ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {isPharmacy && (
                <label className="flex flex-col gap-1.5">
                  <span className={LABEL_CLS}>Drug Schedule</span>
                  <select
                    value={schedule}
                    onChange={(e) => setSchedule(e.target.value as DrugSchedule)}
                    className={INPUT_CLS}
                  >
                    <option value="None">None (Do Not Print)</option>
                    <option value="OTC">OTC / General</option>
                    <option value="H">Schedule H</option>
                    <option value="H1">Schedule H1</option>
                    <option value="X">Schedule X</option>
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Barcode</span>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan or type barcode"
                  className={`${INPUT_CLS} font-mono`}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className={LABEL_CLS}>
                Rack / Shelf Location{' '}
                <span className="opacity-70 font-normal">(Optional · Syncs with Stock)</span>
              </span>
              <input
                type="text"
                value={rackLocation}
                onChange={(e) => setRackLocation(e.target.value.toUpperCase())}
                placeholder="e.g. R1-A, Shelf 3, Cold-2"
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </label>
            <div className="grid grid-cols-2 gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Min Stock Level</span>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  placeholder="0"
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={LABEL_CLS}>Reorder Level</span>
                <input
                  type="number"
                  min={0}
                  value={reorderLevel}
                  onChange={(e) => setReorderLevel(e.target.value)}
                  placeholder="0"
                  className={`${INPUT_CLS} tabular-nums`}
                />
              </label>
            </div>
            {isPharmacy && (
              <label className="flex items-center justify-between pt-2.5 border-t border-light-outline-variant dark:border-dark-outline-variant cursor-pointer min-h-[44px]">
                <span className="text-[15px] font-medium">Prescription Required</span>
                <input
                  type="checkbox"
                  checked={rxRequired}
                  onChange={(e) => setRxRequired(e.target.checked)}
                  className="w-5 h-5 rounded text-light-secondary"
                />
              </label>
            )}
            <label className="flex items-center justify-between cursor-pointer min-h-[44px]">
              <span className="text-[15px] font-medium">Active SKU</span>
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

      <VoiceCommandModal
        open={voiceModalOpen}
        title={`Voice Fill ${itemLabel} Form`}
        subtitle="Speak item name, pack, HSN, GST %, MRP, and rack location while watching fields update."
        placeholder={
          isPharmacy
            ? 'e.g. "Telma 40 pack 1x15 HSN 30049099 GST 12 MRP 224 rack R2-B"'
            : 'e.g. "Bosch Brake Pad pack 1 Set HSN 87083000 GST 28 MRP 1790 rack B1"'
        }
        submitLabel="Auto-Fill Form"
        defaultLang={language === 'hi' ? 'hi-IN' : 'en-IN'}
        examplePhrases={
          isPharmacy
            ? [
                'Telma 40 company Glenmark pack 1x15 HSN 30049099 GST 12 MRP 224 rack R2-B',
                'Dolo 650 pack 1x15 GST 12 MRP 34 rack R1-A',
              ]
            : [
                'Bosch Brake Pad pack 1 Set HSN 87083000 GST 28 MRP 1790 rack B1',
                'LED Flood Light 50W company Philips pack 1 Pc GST 18 MRP 1250 rack A3',
              ]
        }
        guidedSteps={[
          {
            id: 'name',
            label: `${itemLabel} Name`,
            hint: `Speak ${itemLabel.toLowerCase()} name`,
            currentValue: name || 'Empty',
            onValue: (spoken) => setName(spoken.trim()),
          },
          {
            id: 'pack',
            label: 'Pack / Unit',
            hint: isPharmacy ? 'e.g. "1x10" or "100 ml"' : 'e.g. "1 Pc" or "1 Box"',
            currentValue: pack || 'Empty',
            onValue: (spoken) => setPack(spoken.trim()),
          },
          {
            id: 'hsn',
            label: 'HSN / SAC Code',
            hint: 'Speak HSN digits',
            currentValue: hsn || 'Empty',
            onValue: (spoken) => {
              const digits = spoken.replace(/\D/g, '');
              if (digits) setHsn(digits);
            },
          },
          {
            id: 'mrp',
            label: 'MRP (₹)',
            hint: 'Speak MRP number',
            currentValue: mrp ? `₹${mrp}` : 'Blank',
            onValue: (spoken) => {
              const num = parseFloat(spoken.replace(/[^0-9.]/g, ''));
              if (Number.isFinite(num) && num >= 0) setMrp(String(num));
            },
          },
          {
            id: 'saleRate',
            label: 'Selling Rate (₹)',
            hint: 'Speak selling rate',
            currentValue: saleRate ? `₹${saleRate}` : 'Blank',
            onValue: (spoken) => {
              const num = parseFloat(spoken.replace(/[^0-9.]/g, ''));
              if (Number.isFinite(num) && num >= 0) setSaleRate(String(num));
            },
          },
          {
            id: 'rack',
            label: 'Rack / Shelf Location',
            hint: 'e.g. "R1-A" or "Shelf 3"',
            currentValue: rackLocation || 'Optional',
            onValue: (spoken) => setRackLocation(spoken.trim().toUpperCase()),
          },
        ]}
        onClose={() => setVoiceModalOpen(false)}
        onApply={handleVoiceFill}
      />
    </LayoutShell>
  );
};
