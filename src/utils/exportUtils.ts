import * as XLSX from 'xlsx';
import { adMobController } from '../services/adMobService';

export interface SheetDefinition {
  name: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function sanitizeSheetName(name: string): string {
  // Excel sheet names max 31 chars and cannot contain : \ / ? * [ ]
  return name.replace(/[:\\/?*[\]]/g, '').trim().slice(0, 31) || 'Sheet';
}

export function buildCSVBlob(
  headers: string[],
  rows: Array<Array<string | number>>
): Blob {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\n');
  return new Blob([csv], { type: 'text/csv;charset=utf-8;' });
}

export function buildExcelWorkbookBlob(sheets: SheetDefinition[]): Blob {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    let sheetName = sanitizeSheetName(sheet.name);
    let suffix = 1;
    while (usedNames.has(sheetName)) {
      sheetName = `${sheetName.slice(0, 28)}_${suffix++}`;
    }
    usedNames.add(sheetName);

    const aoa: Array<Array<string | number>> = [sheet.headers, ...sheet.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener';
  link.style.display = 'none';
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 15000);
}

export function downloadExcelXLSX(filename: string, sheets: SheetDefinition[]): void {
  const safeName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const blob = buildExcelWorkbookBlob(sheets);
  triggerBlobDownload(safeName, blob);
  adMobController.recordAdActivity('excel-download');
}

export function downloadJSONBackup(filename: string, data: unknown): void {
  const safeName = filename.endsWith('.json') ? filename : `${filename}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(safeName, blob);
}
