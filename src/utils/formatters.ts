export function formatINR(amount: number, showDecimals = true): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  });
  return `${amount < 0 ? '- ' : ''}₹${formatted}`;
}

export function formatLakhs(amount: number): string {
  const lakhs = amount / 100000;
  return `₹${lakhs.toFixed(2)}L`;
}

export function numberToIndianWords(num: number): string {
  const n = Math.round(Math.abs(num));
  if (n === 0) return 'Zero Rupees Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function twoDigits(v: number): string {
    if (v < 20) return ones[v];
    return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
  }

  function threeDigits(v: number): string {
    const h = Math.floor(v / 100);
    const rem = v % 100;
    return (h ? ones[h] + ' Hundred' + (rem ? ' ' : '') : '') + (rem ? twoDigits(rem) : '');
  }

  let rem = n;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  const parts: string[] = [];
  if (crore) parts.push(threeDigits(crore) + ' Crore');
  if (lakh) parts.push(twoDigits(lakh) + ' Lakh');
  if (thousand) parts.push(twoDigits(thousand) + ' Thousand');
  if (rem) parts.push(threeDigits(rem));

  return parts.join(' ') + ' Only';
}

export function isNearExpiry(expiryMMYYYY: string, daysThreshold = 90): boolean {
  const parts = expiryMMYYYY.split('/');
  if (parts.length !== 2) return false;
  const month = parseInt(parts[0], 10);
  let year = parseInt(parts[1], 10);
  if (Number.isNaN(month) || Number.isNaN(year)) return false;
  if (year < 100) year += 2000;
  // Compare against reference business date 05 Dec 2026
  const refDate = new Date(2026, 11, 5);
  const expDate = new Date(year, month - 1, 28);
  const diffDays = (expDate.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= daysThreshold;
}

export function isExpired(expiryMMYYYY: string): boolean {
  const parts = expiryMMYYYY.split('/');
  if (parts.length !== 2) return false;
  const month = parseInt(parts[0], 10);
  let year = parseInt(parts[1], 10);
  if (Number.isNaN(month) || Number.isNaN(year)) return false;
  if (year < 100) year += 2000;
  const refDate = new Date(2026, 11, 5);
  const expDate = new Date(year, month - 1, 28);
  return expDate.getTime() < refDate.getTime();
}

export function downloadCSV(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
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
