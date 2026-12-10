import React from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DigitalInvoiceSharePayload } from '../utils/qrCodeUtils';
import { downloadPDFBlob } from '../utils/pdfShareUtils';
import { formatINR } from '../utils/formatters';

interface DigitalInvoicePublicViewProps {
  payload: DigitalInvoiceSharePayload;
  onOpenApp: () => void;
}

export const DigitalInvoicePublicView: React.FC<DigitalInvoicePublicViewProps> = ({
  payload,
  onOpenApp,
}) => {
  const handleDownloadPdf = async () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 12;

    doc.setFillColor(30, 58, 138);
    doc.rect(margin, margin, pageW - margin * 2, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(payload.fn.toUpperCase(), margin + 4, margin + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    if (payload.fa) doc.text(payload.fa, margin + 4, margin + 14);
    const metaParts: string[] = [];
    if (payload.fg) metaParts.push(`GSTIN: ${payload.fg}`);
    if (payload.fp) metaParts.push(`Ph: ${payload.fp}`);
    if (metaParts.length) doc.text(metaParts.join('  |  '), margin + 4, margin + 19.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('DIGITAL TAX INVOICE', pageW - margin - 4, margin + 9, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Invoice: ${payload.no}`, pageW - margin - 4, margin + 15, { align: 'right' });
    doc.text(`Date: ${payload.dt}`, pageW - margin - 4, margin + 20, { align: 'right' });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Billed To: ${payload.cn}`, margin, margin + 33);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const buyerMeta = [
      payload.cg ? `GSTIN: ${payload.cg}` : null,
      payload.pm ? `Mode: ${payload.pm}` : null,
    ]
      .filter(Boolean)
      .join('  |  ');
    if (buyerMeta) doc.text(buyerMeta, margin, margin + 38);

    autoTable(doc, {
      startY: margin + 43,
      margin: { left: margin, right: margin },
      head: [['#', 'Item Description', 'Qty', 'Rate', 'Amount']],
      body: payload.it.map((item, idx) => [
        String(idx + 1),
        item.n,
        String(item.q),
        item.r.toFixed(2),
        item.t.toFixed(2),
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        2: { halign: 'right', cellWidth: 18 },
        3: { halign: 'right', cellWidth: 26 },
        4: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
      },
    });

    const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120) + 8;
    const rightX = pageW - margin;
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`Taxable Value: Rs. ${payload.sub.toFixed(2)}`, rightX, finalY, { align: 'right' });
    doc.text(`Total GST: Rs. ${payload.tax.toFixed(2)}`, rightX, finalY + 5.5, { align: 'right' });
    let nextY = finalY + 11;
    if (payload.fr && payload.fr > 0) {
      doc.text(`Freight / Transport: Rs. ${payload.fr.toFixed(2)}`, rightX, nextY, {
        align: 'right',
      });
      nextY += 5.5;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(30, 58, 138);
    doc.text(`Grand Total: Rs. ${payload.gt.toFixed(2)}`, rightX, nextY + 2, { align: 'right' });

    const blob = doc.output('blob');
    const safeNo = payload.no.replace(/[^a-zA-Z0-9_-]/g, '_');
    await downloadPDFBlob(`Digital_Invoice_${safeNo}.pdf`, blob);
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 py-6 px-4 flex flex-col items-center">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-lg overflow-hidden">
        <header className="bg-[#1E3A8A] text-white p-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-block px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold uppercase tracking-wider mb-1.5">
              Verified Digital Invoice
            </span>
            <h1 className="font-headline text-lg font-bold leading-snug">{payload.fn}</h1>
            {payload.fa && <p className="text-xs text-white/80 mt-0.5">{payload.fa}</p>}
            <p className="font-mono text-[11px] text-white/90 mt-1">
              {[payload.fg ? `GSTIN: ${payload.fg}` : null, payload.fp ? `Ph: ${payload.fp}` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="block text-[11px] text-white/75">Invoice No</span>
            <span className="block font-mono font-bold text-sm">{payload.no}</span>
            <span className="block text-[11px] text-white/80 mt-1">{payload.dt}</span>
          </div>
        </header>

        <div className="p-5 flex flex-col gap-4">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-[11px] font-semibold uppercase text-slate-500">
                Billed To
              </span>
              <span className="block font-bold text-slate-900">{payload.cn}</span>
              {payload.cg && (
                <span className="block font-mono text-[11px] text-slate-600">
                  GSTIN: {payload.cg}
                </span>
              )}
            </div>
            {payload.pm && (
              <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-[#1E3A8A] text-xs font-bold">
                {payload.pm}
              </span>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs tabular-nums">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="py-2 px-2.5">#</th>
                  <th className="py-2 px-2.5">Item</th>
                  <th className="py-2 px-2.5 text-right">Qty</th>
                  <th className="py-2 px-2.5 text-right">Rate</th>
                  <th className="py-2 px-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {payload.it.map((item, idx) => (
                  <tr key={`${item.n}-${idx}`}>
                    <td className="py-2 px-2.5 text-slate-500">{idx + 1}</td>
                    <td className="py-2 px-2.5 font-semibold text-slate-900">{item.n}</td>
                    <td className="py-2 px-2.5 text-right">{item.q}</td>
                    <td className="py-2 px-2.5 text-right">{formatINR(item.r)}</td>
                    <td className="py-2 px-2.5 text-right font-bold">{formatINR(item.t)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-1.5 text-sm tabular-nums">
            <div className="flex justify-between text-slate-600">
              <span>Taxable Value</span>
              <span className="font-semibold text-slate-900">{formatINR(payload.sub)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Total GST</span>
              <span className="font-semibold text-slate-900">{formatINR(payload.tax)}</span>
            </div>
            {payload.fr && payload.fr > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>Freight / Transport</span>
                <span className="font-semibold text-slate-900">{formatINR(payload.fr)}</span>
              </div>
            ) : null}
            <div className="flex justify-between items-center pt-2 mt-1 border-t border-slate-300">
              <span className="font-bold text-slate-900">Grand Total</span>
              <span className="font-headline text-xl font-bold text-[#1E3A8A]">
                {formatINR(payload.gt)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1E3A8A] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                picture_as_pdf
              </span>
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-slate-50"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                print
              </span>
              <span>Print Receipt</span>
            </button>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onOpenApp}
        className="mt-5 text-xs font-semibold text-[#1E3A8A] underline hover:opacity-80"
      >
        Open Full MY INVOICE App
      </button>
    </div>
  );
};
