import * as XLSX from "xlsx";

export function exportRowsToExcel(filename: string, rows: Array<Record<string, string | number | boolean>>) {
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  XLSX.writeFile(book, filename);
}

export async function exportRowsToPdf(filename: string, title: string, rows: Array<Record<string, string | number | boolean>>) {
  const { default: jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF();
  doc.text(title, 14, 16);
  const keys = rows[0] ? Object.keys(rows[0]) : [];
  autoTable(doc, {
    startY: 22,
    head: [keys],
    body: rows.map((row) => keys.map((key) => String(row[key] ?? ""))),
  });
  doc.save(filename);
}
