import { productMapping } from "@/data/productMapping";

const LINE =
  /(\d{4})\s+([A-Z0-9`'.&\-\s]+?)\s+(Beer|IML)\s+([A-Z])\s+(\d+)\s*\/\s*(\d+)\s*ml\s+(\d+)\s+(\d+)/g;

export type InvoiceProductLine = {
  inventoryName: string;
  bottles: number;
  sizeMl: number;
};

function invoiceBarcodeFromText(text: string) {
  return text.match(/ICDC\d+/i)?.[0]?.toUpperCase() ?? "";
}

function inventoryName(invoiceName: string, kind: string, packQty: number, sizeMl: number) {
  let name = invoiceName.replace(/\s+/g, " ").trim().toUpperCase();
  for (const key of Object.keys(productMapping)) {
    if (name.includes(key) || key.includes(name)) {
      name = productMapping[key as keyof typeof productMapping];
      break;
    }
  }
  if (kind === "Beer" && packQty === 24 && sizeMl === 500) name = "Beer Tin";
  return name;
}

export function parseInvoiceText(text: string) {
  const invoiceBarcode = invoiceBarcodeFromText(text);
  const body = text.replace(/ICDC\d+/gi, " ");
  const lines: InvoiceProductLine[] = [];
  for (const match of body.matchAll(LINE)) {
    const full = match[0] ?? "";
    const packQty = Number(match[5]);
    const sizeMl = Number(match[6]);
    if (full.includes("1 / 30000 ml") || (packQty === 1 && sizeMl >= 30000)) continue;
    const cases = Number(match[7]);
    const loose = Number(match[8]);
    const bottles = cases * packQty + loose;
    if (!Number.isFinite(bottles) || bottles <= 0) continue;
    lines.push({
      inventoryName: inventoryName(match[2] ?? "", match[3] ?? "", packQty, sizeMl),
      bottles,
      sizeMl,
    });
  }
  return { invoiceBarcode, lines };
}

function brandKey(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(q|p|n|d)$/g, "");
}

function sizeLetter(sizeMl: number) {
  if (sizeMl >= 700 && sizeMl <= 750) return "q";
  if (sizeMl === 375) return "p";
  if (sizeMl === 180) return "n";
  if (sizeMl === 90 || sizeMl === 60) return "d";
  return "";
}

export function matchCatalogProduct<T extends { name: string }>(products: T[], line: InvoiceProductLine) {
  const exact = products.find((product) => product.name.toLowerCase() === line.inventoryName.toLowerCase());
  if (exact) return exact;
  const invoiceBrand = brandKey(line.inventoryName);
  const sameBrand = products.filter((product) => {
    const brand = brandKey(product.name);
    return brand.length >= 4 && (invoiceBrand === brand || invoiceBrand.includes(brand));
  });
  sameBrand.sort((a, b) => brandKey(b.name).length - brandKey(a.name).length);
  const bestLength = sameBrand[0] ? brandKey(sameBrand[0].name).length : 0;
  const closest = sameBrand.filter((product) => brandKey(product.name).length === bestLength);
  if (closest.length === 1) return closest[0];
  const size = sizeLetter(line.sizeMl);
  if (!size) return undefined;
  return closest.find((product) => product.name.toLowerCase().replace(/\s/g, "").endsWith(`(${size})`));
}

async function pageText(page: { getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }) {
  const content = await page.getTextContent();
  return content.items.map((item) => item.str ?? "").join(" ");
}

export async function readInvoicePdf(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default as string;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let text = "";
  const pages = Math.min(pdf.numPages, 20);
  for (let pageNum = 1; pageNum <= pages; pageNum += 1) {
    text += `${await pageText(await pdf.getPage(pageNum))}\n`;
  }
  return parseInvoiceText(text);
}
