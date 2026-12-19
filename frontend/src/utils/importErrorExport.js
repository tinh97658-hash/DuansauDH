export const EXCEL_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Exports failed import rows back to an .xlsx file, preserving original columns
 * and appending a highlighted "Lý do lỗi" column so users can fix and re-import.
 */
export async function exportImportErrorsExcel({
  filename = "Dong_loi_import.xlsx",
  sheetName = "DongLoi",
  headers = [],
  errorRows = [],
}) {
  if (!errorRows.length) return;
  const mod = await import("exceljs");
  const book = new (mod.default || mod).Workbook();
  const sheet = book.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });

  const finalHeaders = ["Dòng Excel", ...headers, "Lý do lỗi"];
  sheet.columns = finalHeaders.map((header, idx) => ({
    header,
    width: idx === finalHeaders.length - 1 ? 48 : idx === 0 ? 12 : Math.max(14, Math.min(32, String(header).length + 5)),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FF102333" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F0F7" } };
  const errHeaderCell = headerRow.getCell(finalHeaders.length);
  errHeaderCell.font = { bold: true, color: { argb: "FF7F1D1D" } };
  errHeaderCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDECEC" } };

  for (const item of errorRows) {
    const rawValues = Array.isArray(item.rawValues) ? item.rawValues : headers.map((h) => item.rawByHeader?.[h] ?? "");
    const message = Array.isArray(item.messages) ? item.messages.join("; ") : String(item.message || "Dữ liệu không hợp lệ");
    const row = sheet.addRow([item.rowNumber ?? "", ...rawValues, message]);
    const errCell = row.getCell(finalHeaders.length);
    errCell.font = { color: { argb: "FFB52D2D" }, bold: true };
    errCell.alignment = { wrapText: true };
  }

  const buffer = await book.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: EXCEL_MIME }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
