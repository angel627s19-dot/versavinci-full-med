import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadSaleInvoicePdf(sale, items, settings = {}) {
  const doc = new jsPDF();
  const storeName = settings.store_name || 'MedCare Pharmacy';
  const cur = 'Rs. ';

  doc.setFontSize(16);
  doc.setTextColor(15, 118, 110);
  doc.text(storeName, 14, 18);

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(settings.store_address || '', 14, 24);
  doc.text(`Phone: ${settings.store_phone || ''} | GSTIN: ${settings.store_gstin || ''}`, 14, 29);
  if (settings.drug_license_no) {
    doc.text(`DL No: ${settings.drug_license_no}`, 14, 34);
  }

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`TAX INVOICE: ${sale.invoice_no}`, 135, 18);
  doc.setFontSize(9);
  doc.text(`Date: ${sale.sale_date}`, 135, 24);
  doc.text(`Customer: ${sale.customer_name}`, 135, 29);
  doc.text(`Type: ${(sale.sale_type || 'retail').toUpperCase()} (${(sale.customer_tier || 'normal').replace('_', ' ').toUpperCase()})`, 135, 34);
  doc.text(`Payment: ${sale.payment_mode.toUpperCase()} (${sale.payment_status.toUpperCase()})`, 135, 39);

  autoTable(doc, {
    startY: 46,
    head: [['Medicine', 'Batch', 'Exp', 'Qty', 'Rate', 'Disc%', 'GST%', 'Tax', 'Total']],
    body: items.map((it) => [
      it.medicine_name,
      it.batch_number,
      it.expiry_date,
      it.quantity,
      `${cur}${Number(it.unit_price).toFixed(2)}`,
      `${it.discount_percent}%`,
      `${it.gst_rate}%`,
      `${cur}${Number(it.tax_amount).toFixed(2)}`,
      `${cur}${Number(it.line_total).toFixed(2)}`,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 118, 110] },
  });

  const y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(9);
  doc.text(`Subtotal: ${cur}${Number(sale.subtotal).toFixed(2)}`, 140, y);
  doc.text(`Discount: -${cur}${Number(sale.discount_amount).toFixed(2)}`, 140, y + 5);
  doc.text(`CGST: ${cur}${Number(sale.cgst_amount).toFixed(2)}  SGST: ${cur}${Number(sale.sgst_amount).toFixed(2)}`, 140, y + 10);
  if (Number(sale.igst_amount) > 0) {
    doc.text(`IGST: ${cur}${Number(sale.igst_amount).toFixed(2)}`, 140, y + 15);
  }
  doc.setFontSize(11);
  doc.setTextColor(15, 118, 110);
  doc.text(`Grand Total: ${cur}${Number(sale.grand_total).toFixed(2)}`, 140, y + 22);
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(`Paid: ${cur}${Number(sale.paid_amount).toFixed(2)} | Due: ${cur}${Number(sale.due_amount).toFixed(2)}`, 140, y + 28);

  if (settings.invoice_footer_note) {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(settings.invoice_footer_note, 14, y + 40, { maxWidth: 180 });
  }

  doc.save(`${sale.invoice_no}.pdf`);
}
