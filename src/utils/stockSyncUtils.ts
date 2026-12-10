import {
  BatchStockItem,
  InvoiceLineItem,
  MedicineItem,
  PurchaseEntryRecord,
  SalesInvoiceRecord,
} from '../types';
import { matchesFyFilter } from './dateFyUtils';

export function normText(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

/**
 * Parses expiry strings such as "09/2028", "09/28", "2028-09" into a numeric YYYYMM sort key.
 * Missing or unparseable expiries return Infinity so FEFO deducts dated batches first.
 */
export function parseExpirySortKey(expiry?: string): number {
  const raw = (expiry || '').trim();
  if (!raw) return Number.POSITIVE_INFINITY;

  const slashMatch = raw.match(/^(\d{1,2})\s*[/-]\s*(\d{2,4})$/);
  if (slashMatch) {
    const mm = parseInt(slashMatch[1], 10);
    let yyyy = parseInt(slashMatch[2], 10);
    if (yyyy < 100) yyyy += 2000;
    if (mm >= 1 && mm <= 12) return yyyy * 100 + mm;
  }

  const isoMatch = raw.match(/^(\d{4})\s*[/-]\s*(\d{1,2})/);
  if (isoMatch) {
    const yyyy = parseInt(isoMatch[1], 10);
    const mm = parseInt(isoMatch[2], 10);
    if (mm >= 1 && mm <= 12) return yyyy * 100 + mm;
  }

  return Number.POSITIVE_INFINITY;
}

/**
 * Checks if a batch belongs to a given item by medicineId or case-insensitive trimmed Item Name.
 */
export function batchMatchesItem(
  batch: BatchStockItem,
  itemName: string,
  medicineId?: string
): boolean {
  if (medicineId && batch.medicineId && batch.medicineId === medicineId) return true;
  const targetName = normText(itemName);
  return Boolean(targetName) && normText(batch.medicineName) === targetName;
}

/**
 * Finds exact matching batch index by (Item Name or medicineId) + Batch Number (case-insensitive trimmed).
 */
export function findExactBatchIndex(
  batches: BatchStockItem[],
  itemName: string,
  batchNo: string,
  medicineId?: string
): number {
  const cleanBatch = normText(batchNo);
  const cleanName = normText(itemName);

  // 1. Exact trimmed Item Name + Batch No match
  const byNameAndBatch = batches.findIndex(
    (b) => normText(b.medicineName) === cleanName && normText(b.batchNo) === cleanBatch
  );
  if (byNameAndBatch >= 0) return byNameAndBatch;

  // 2. Fallback: exact medicineId + Batch No match
  if (medicineId) {
    const byIdAndBatch = batches.findIndex(
      (b) => b.medicineId === medicineId && normText(b.batchNo) === cleanBatch
    );
    if (byIdAndBatch >= 0) return byIdAndBatch;
  }

  return -1;
}

/**
 * Recomputes live totalStock (sum of active batch avail) and latestBatch / latestExpiry
 * for every item in Medicine / Item Master so both sheets stay 100% synced in real time.
 */
export function syncMedicinesWithBatches(
  medicines: MedicineItem[],
  batches: BatchStockItem[]
): MedicineItem[] {
  return medicines.map((med) => {
    const matchingBatches = batches.filter((b) =>
      batchMatchesItem(b, med.name, med.id)
    );
    const totalStock = matchingBatches.reduce((sum, b) => sum + Math.max(0, b.avail), 0);
    const primaryBatch =
      matchingBatches.find((b) => b.avail > 0) || matchingBatches[0];
    const batchWithRack =
      matchingBatches.find((b) => b.avail > 0 && Boolean(b.rackLocation?.trim())) ||
      matchingBatches.find((b) => Boolean(b.rackLocation?.trim()));

    return {
      ...med,
      totalStock,
      latestBatch: primaryBatch?.batchNo || med.latestBatch || '',
      latestExpiry: primaryBatch?.expiry || med.latestExpiry || '',
      supplierName: primaryBatch?.supplierName || med.supplierName || '',
      rackLocation: med.rackLocation?.trim() || batchWithRack?.rackLocation?.trim() || '',
    };
  });
}

/**
 * Deducts sold quantities (Qty + Free Qty) from Batch-Wise Stock:
 * - Matches exact Item Name + Batch Number first (case-insensitive trimmed).
 * - If batch is blank or multiple batches exist and remaining qty needs coverage,
 *   deducts from matching batches sorted by earliest expiry (FEFO).
 */
export function applySalesStockDeduction(
  batches: BatchStockItem[],
  items: InvoiceLineItem[]
): BatchStockItem[] {
  const updated = batches.map((b) => ({ ...b }));

  for (const item of items) {
    let remaining = Math.max(0, (Number(item.qty) || 0) + (Number(item.freeQty) || 0));
    if (remaining <= 0) continue;

    const cleanBatch = normText(item.batchNo);

    // Step 1: Exact Item Name + Batch Number match when batch is provided
    if (cleanBatch) {
      const exactIdx = findExactBatchIndex(updated, item.medicineName, item.batchNo, item.medicineId);
      if (exactIdx >= 0) {
        const b = updated[exactIdx];
        const deduct = Math.min(b.avail, remaining);
        updated[exactIdx] = {
          ...b,
          soldFree: b.soldFree + (deduct > 0 ? deduct : remaining),
          avail: Math.max(0, b.avail - remaining),
        };
        remaining = Math.max(0, remaining - deduct);
        // If batch existed and matched explicitly, check whether other batches exist for overflow
        if (remaining <= 0) continue;
      }
    }

    // Step 2: Deduct remaining from matching item batches sorted by earliest expiry (FEFO)
    const candidateIndices = updated
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => batchMatchesItem(b, item.medicineName, item.medicineId))
      .sort((a, b) => {
        // Prefer batches with available stock first, then earliest expiry
        const aHas = a.b.avail > 0 ? 0 : 1;
        const bHas = b.b.avail > 0 ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        return parseExpirySortKey(a.b.expiry) - parseExpirySortKey(b.b.expiry);
      });

    for (const { idx } of candidateIndices) {
      if (remaining <= 0) break;
      const b = updated[idx];
      if (b.avail <= 0) continue;
      const take = Math.min(b.avail, remaining);
      updated[idx] = {
        ...b,
        soldFree: b.soldFree + take,
        avail: Math.max(0, b.avail - take),
      };
      remaining -= take;
    }

    // If still remaining and at least one batch exists for that item (avail already 0), record soldFree on first candidate
    if (remaining > 0 && candidateIndices.length > 0 && !cleanBatch) {
      const firstIdx = candidateIndices[0].idx;
      const b = updated[firstIdx];
      updated[firstIdx] = {
        ...b,
        soldFree: b.soldFree + remaining,
        avail: Math.max(0, b.avail - remaining),
      };
    }
  }

  return updated;
}

/**
 * Reverses a previously saved Sales Invoice's stock deductions before editing or deleting.
 */
export function reverseSalesStockImpact(
  batches: BatchStockItem[],
  oldInvoice: SalesInvoiceRecord
): BatchStockItem[] {
  const updated = batches.map((b) => ({ ...b }));

  for (const item of oldInvoice.items) {
    const totalOut = Math.max(0, (Number(item.qty) || 0) + (Number(item.freeQty) || 0));
    if (totalOut <= 0) continue;

    let idx = findExactBatchIndex(updated, item.medicineName, item.batchNo, item.medicineId);
    if (idx < 0) {
      idx = updated.findIndex((b) => batchMatchesItem(b, item.medicineName, item.medicineId));
    }
    if (idx >= 0) {
      const b = updated[idx];
      updated[idx] = {
        ...b,
        soldFree: Math.max(0, b.soldFree - totalOut),
        avail: b.avail + totalOut,
      };
    }
  }

  return updated;
}

/**
 * Reverses a previously saved Purchase Entry's stock additions before editing or deleting.
 */
export function reversePurchaseStockImpact(
  batches: BatchStockItem[],
  oldPurchase: PurchaseEntryRecord
): BatchStockItem[] {
  const updated = batches.map((b) => ({ ...b }));

  for (const item of oldPurchase.items) {
    const totalIn = Math.max(0, (Number(item.qty) || 0) + (Number(item.freeQty) || 0));
    if (totalIn <= 0) continue;

    let idx = findExactBatchIndex(updated, item.medicineName, item.batchNo, item.medicineId);
    if (idx < 0) {
      idx = updated.findIndex((b) => batchMatchesItem(b, item.medicineName, item.medicineId));
    }
    if (idx >= 0) {
      const b = updated[idx];
      updated[idx] = {
        ...b,
        openPur: Math.max(0, b.openPur - totalIn),
        avail: Math.max(0, b.avail - totalIn),
      };
    }
  }

  return updated;
}

/**
 * Strict Duplicate Sales Invoice Number detector (case-insensitive trimmed match within active firm & FY).
 * Excludes `excludeInvoiceId` when editing an existing saved invoice.
 */
export function findDuplicateSalesInvoice(
  salesInvoices: SalesInvoiceRecord[],
  invoiceNo: string,
  resolvedFy: string,
  excludeInvoiceId?: string | null
): SalesInvoiceRecord | undefined {
  const targetNo = normText(invoiceNo);
  if (!targetNo) return undefined;

  return salesInvoices.find((inv) => {
    if (excludeInvoiceId && inv.id === excludeInvoiceId) return false;
    if (normText(inv.invoiceNo) !== targetNo) return false;
    return matchesFyFilter(inv.fy, inv.date, resolvedFy);
  });
}

/**
 * Strict Duplicate Purchase Bill detector:
 * Checks Supplier + Supplier Invoice/Bill Number (or Invoice/Bill Number alone if supplier is blank)
 * within active firm & FY. Excludes `excludePurchaseId` when editing an existing saved purchase.
 */
export function findDuplicatePurchaseBill(
  purchaseEntries: PurchaseEntryRecord[],
  supplierName: string,
  supplierInvNo: string,
  resolvedFy: string,
  excludePurchaseId?: string | null
): PurchaseEntryRecord | undefined {
  const targetBillNo = normText(supplierInvNo);
  if (!targetBillNo) return undefined;
  const targetSupplier = normText(supplierName);

  return purchaseEntries.find((pur) => {
    if (excludePurchaseId && pur.id === excludePurchaseId) return false;
    if (!matchesFyFilter(pur.fy, pur.date, resolvedFy)) return false;

    const existingBillNo = normText(pur.supplierInvNo || pur.purchaseNo);
    if (existingBillNo !== targetBillNo) return false;

    if (!targetSupplier) return true;
    return normText(pur.supplierName) === targetSupplier;
  });
}
