const BARCODE_TEXT = /\b\d{8}\b|\b\d{12,14}\b/g;

type PdfPage = {
  getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void> };
};

function textBarcodes(text: string) {
  return text.match(BARCODE_TEXT) ?? [];
}

async function imageBarcodes(page: PdfPage) {
  const Detector = (window as unknown as {
    BarcodeDetector?: new (options: { formats: string[] }) => {
      detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
    };
  }).BarcodeDetector;
  if (!Detector) return [];

  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext("2d");
  if (!context) return [];
  await page.render({ canvasContext: context, viewport }).promise;

  try {
    const hits = await new Detector({
      formats: ["ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e", "itf", "codabar"],
    }).detect(canvas);
    return hits.map((hit) => (hit.rawValue ?? "").replace(/\s/g, "")).filter((value) => value.length >= 4);
  } catch {
    return [];
  }
}

export async function barcodesFromPdf(file: File) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default as string;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const found: string[] = [];
  const pages = Math.min(pdf.numPages, 8);

  for (let pageNum = 1; pageNum <= pages; pageNum += 1) {
    const page = (await pdf.getPage(pageNum)) as PdfPage;
    const content = await page.getTextContent();
    const printed = textBarcodes(content.items.map((item) => item.str ?? "").join(" "));
    const pictured = await imageBarcodes(page);
    found.push(...(pictured.length > 0 ? pictured : printed));
  }

  return found;
}
