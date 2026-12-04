import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  applyDispatchInvoice,
  confirmDispatch,
  createDispatch,
  getDepotShop,
  listDepotShops,
  listDispatches,
  scanDispatch,
  type PortalShop,
  type StockDispatch,
} from "@/lib/api/portal";
import { matchCatalogProduct, readInvoicePdf } from "@/lib/invoice-pdf";

export const Route = createFileRoute("/depot/scan")({
  component: ScanPage,
});

type LastScan = {
  tone: "ok" | "bad" | "warn";
  title: string;
  detail: string;
};

function cleanBarcode(raw: string) {
  return raw.replace(/[\u0000-\u001F\u007F]/g, "").trim();
}

function ScanPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [shopId, setShopId] = useState("");
  const [dispatch, setDispatch] = useState<StockDispatch | null>(null);
  const [history, setHistory] = useState<StockDispatch[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [pdfName, setPdfName] = useState("");
  const [pdfStatus, setPdfStatus] = useState("");
  const [last, setLast] = useState<LastScan | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dispatchRef = useRef<StockDispatch | null>(null);
  const queue = useRef<string[]>([]);
  const draining = useRef(false);
  const idle = useRef<number | undefined>(undefined);
  const wedge = useRef("");
  const wedgeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    void listDepotShops()
      .then((result) => {
        setShops(result.shops);
        if (result.shops.length === 1) setShopId(result.shops[0]!.id);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load shops"));
  }, []);

  useEffect(() => {
    if (!shopId) {
      dispatchRef.current = null;
      setDispatch(null);
      return;
    }
    let cancelled = false;
    setPreparing(true);
    setError("");
    void (async () => {
      try {
        const listed = await listDispatches();
        if (cancelled) return;
        setHistory(listed.dispatches);
        const draft = listed.dispatches.find((row) => row.shopId === shopId && row.status === "draft");
        const current = draft ?? (await createDispatch(shopId));
        if (cancelled) return;
        dispatchRef.current = current;
        setDispatch(current);
        inputRef.current?.focus();
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not open a dispatch");
      } finally {
        if (!cancelled) setPreparing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  async function applyScan(value: string) {
    const current = dispatchRef.current;
    if (!current || current.status !== "draft") {
      setLast({ tone: "bad", title: "No open dispatch", detail: "Select a shop, then scan again." });
      return;
    }
    const result = await scanDispatch(current.id, value, crypto.randomUUID());
    dispatchRef.current = result.dispatch;
    setDispatch(result.dispatch);
    if (result.outcome === "added" && result.carton) {
      setLast({
        tone: "ok",
        title: result.carton.productName,
        detail: `${result.carton.cartonId} · ${result.dispatch.dispatchedCartonCount ?? 0} cartons on this dispatch`,
      });
      return;
    }
    if (result.outcome === "duplicate") {
      setLast({ tone: "warn", title: "Carton already scanned", detail: result.carton?.cartonId || value });
      return;
    }
    if (result.outcome === "not-carton") {
      setLast({
        tone: "bad",
        title: "This is only a product barcode",
        detail: "Scan the unique carton barcode. It can be the product barcode followed by the carton code.",
      });
      return;
    }
    if (result.outcome === "unauthorized") {
      setLast({ tone: "bad", title: "Carton belongs to another dispatch", detail: result.carton?.cartonId || value });
      return;
    }
    if (result.outcome === "inactive") {
      setLast({ tone: "bad", title: "Product is inactive", detail: value });
      return;
    }
    setLast({
      tone: "bad",
      title: "Barcode not on this shop",
      detail: `${value}. Save the product barcode on Stock Dispatch first.`,
    });
  }

  async function drain() {
    if (draining.current) return;
    draining.current = true;
    setError("");
    try {
      while (queue.current.length > 0) {
        const next = queue.current.shift();
        if (!next) continue;
        await applyScan(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      draining.current = false;
      inputRef.current?.focus();
    }
  }

  function enqueue(raw: string) {
    const value = cleanBarcode(raw);
    if (!value) return;
    queue.current.push(value);
    void drain();
  }

  const enqueueRef = useRef(enqueue);
  enqueueRef.current = enqueue;

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLSelectElement || target instanceof HTMLButtonElement || target instanceof HTMLTextAreaElement) return;
      if (target === fileRef.current) return;
      if (target === inputRef.current) return;
      if (event.key === "Enter") {
        if (wedge.current.length >= 3) {
          event.preventDefault();
          enqueueRef.current(wedge.current);
        }
        wedge.current = "";
        return;
      }
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
      wedge.current += event.key;
      window.clearTimeout(wedgeTimer.current);
      wedgeTimer.current = window.setTimeout(() => {
        if (wedge.current.length >= 4) enqueueRef.current(wedge.current);
        wedge.current = "";
      }, 50);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!dispatch || dispatch.status !== "draft") return;
    inputRef.current?.focus();
    const timer = window.setInterval(() => {
      const active = document.activeElement;
      if (active === fileRef.current || active instanceof HTMLSelectElement) return;
      if (active !== inputRef.current) inputRef.current?.focus();
    }, 400);
    return () => window.clearInterval(timer);
  }, [dispatch]);

  function takeBarcode() {
    window.clearTimeout(idle.current);
    const value = inputRef.current?.value ?? "";
    if (inputRef.current) inputRef.current.value = "";
    setBarcode("");
    return value;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    enqueue(takeBarcode());
  }

  function onBarcodeChange(value: string) {
    setBarcode(value);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      const live = cleanBarcode(inputRef.current?.value ?? "");
      if (live.length >= 4) enqueue(takeBarcode());
    }, 120);
  }

  async function onPdf(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !shopId) return;
    const current = dispatchRef.current;
    if (!current || current.status !== "draft") return;
    setPdfName(file.name);
    setPdfStatus("Reading the invoice…");
    setError("");
    try {
      const invoice = await readInvoicePdf(file);
      if (!invoice.invoiceBarcode) {
        setPdfStatus("No invoice barcode found. The PDF needs an ICDC invoice number.");
        return;
      }
      if (invoice.lines.length === 0) {
        setPdfStatus(`Invoice ${invoice.invoiceBarcode} has no product lines.`);
        return;
      }
      const catalog = await getDepotShop(shopId);
      const matched: Array<{ productId: string; quantity: number }> = [];
      const missing: string[] = [];
      for (const line of invoice.lines) {
        const product = matchCatalogProduct(catalog.products, line);
        if (!product) {
          missing.push(`${line.inventoryName} (${line.bottles})`);
          continue;
        }
        const existing = matched.find((row) => row.productId === product.id);
        if (existing) existing.quantity += line.bottles;
        else matched.push({ productId: product.id, quantity: line.bottles });
      }
      if (matched.length === 0) {
        setPdfStatus(`Invoice ${invoice.invoiceBarcode} did not match any shop products. ${missing.join(", ")}`);
        return;
      }
      const result = await applyDispatchInvoice(current.id, invoice.invoiceBarcode, matched);
      dispatchRef.current = result.dispatch;
      setDispatch(result.dispatch);
      if (result.outcome === "duplicate") {
        setPdfStatus(`Invoice ${invoice.invoiceBarcode} is already on this dispatch.`);
        return;
      }
      const added = result.dispatch.items.filter((item) => matched.some((line) => line.productId === item.productId));
      setLast({
        tone: "ok",
        title: invoice.invoiceBarcode,
        detail: `${matched.length} product${matched.length === 1 ? "" : "s"} added from the invoice.`,
      });
      const unmatched = missing.length > 0 ? ` Not in this shop: ${missing.join(", ")}.` : "";
      setPdfStatus(`${invoice.invoiceBarcode}: ${added.length} product${added.length === 1 ? "" : "s"} on this dispatch.${unmatched}`);
    } catch (err) {
      setPdfStatus("");
      setError(err instanceof Error ? err.message : "Could not read that invoice");
    } finally {
      inputRef.current?.focus();
    }
  }

  async function release() {
    const current = dispatchRef.current;
    if (!current || current.items.length === 0) return;
    setError("");
    try {
      await confirmDispatch(current.id);
      const next = await createDispatch(current.shopId);
      dispatchRef.current = next;
      setDispatch(next);
      setHistory((await listDispatches()).dispatches);
      setLast({
        tone: "ok",
        title: "Released to the shop",
        detail: `${current.code} is confirmed. The next scan starts ${next.code}.`,
      });
      inputRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm");
    }
  }

  const toneClass =
    last?.tone === "ok"
      ? "border-emerald-700 bg-emerald-950 text-emerald-200"
      : last?.tone === "warn"
        ? "border-amber-700 bg-amber-950 text-amber-200"
        : "border-red-800 bg-red-950 text-red-200";

  return (
    <div className="space-y-6">
      <h1 className="mb-8 text-5xl font-bold">Barcode Scan</h1>
      <p className="text-zinc-400">Scan every unique carton barcode. The same barcode is scanned again when that carton arrives at the shop.</p>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <label className="text-sm text-zinc-400">
          Shop
          <select
            value={shopId}
            onChange={(event) => setShopId(event.target.value)}
            className="mt-1 block w-full rounded-xl border border-zinc-700 bg-black px-3 py-3 text-base text-white"
          >
            <option value="">Select shop</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>{shop.shopName}</option>
            ))}
          </select>
        </label>
        <p className="mt-3 text-sm text-zinc-400">
          {preparing
            ? "Opening a dispatch…"
            : dispatch
              ? `${dispatch.code} · ${dispatch.shopName} · ${dispatch.status} · ${dispatch.dispatchedCartonCount ?? 0} cartons`
              : "Select a shop to start scanning."}
        </p>
      </section>

      <section className="relative rounded-2xl border border-orange-500 bg-zinc-900 p-8 text-center">
        <p className="text-sm uppercase tracking-widest text-orange-300">
          {preparing || !dispatch ? "Waiting for a shop" : barcode ? "Reading scan" : "POS scanner ready"}
        </p>
        <p className="mt-3 text-4xl font-bold">{barcode || "Scan a unique carton barcode"}</p>
        <p className="mt-3 text-zinc-400">One scan is one carton. A product barcode with no unique carton code is not counted.</p>
        <form onSubmit={onSubmit} className="absolute inset-0">
          <input
            id="pos-barcode"
            ref={inputRef}
            autoFocus
            value={barcode}
            aria-label="POS scanner capture"
            onChange={(event) => onBarcodeChange(event.target.value)}
            disabled={!dispatch || dispatch.status !== "draft"}
            autoComplete="off"
            className="h-full w-full cursor-default bg-transparent text-transparent caret-transparent outline-none"
          />
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Test with an invoice PDF</h2>
        <p className="mt-1 text-sm text-zinc-400">Upload the invoice. Its barcode is read and the products on that invoice are added to this dispatch.</p>
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => void onPdf(event)}
          disabled={!dispatch || dispatch.status !== "draft"}
          className="mt-3 block w-full text-sm text-zinc-300 file:mr-3 file:rounded-xl file:border-0 file:bg-orange-500 file:px-4 file:py-2 file:font-semibold file:text-black disabled:opacity-40"
        />
        {pdfName ? <p className="mt-2 text-sm text-zinc-400">{pdfName}</p> : null}
        {pdfStatus ? <p className="mt-1 text-sm text-orange-300">{pdfStatus}</p> : null}
      </section>

      {last ? (
        <section className={`rounded-2xl border p-6 ${toneClass}`}>
          <p className="text-3xl font-bold">{last.title}</p>
          <p className="mt-2 text-lg">{last.detail}</p>
        </section>
      ) : null}

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Unique carton barcodes</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {(dispatch?.cartonBarcodes ?? []).map((code) => (
            <li key={code} className="rounded-xl bg-black px-3 py-3">{code}</li>
          ))}
          {dispatch && (dispatch.cartonBarcodes ?? []).length === 0 ? <li className="text-zinc-500">No carton barcodes yet.</li> : null}
        </ul>
        <h2 className="mt-6 font-semibold">Products on this dispatch</h2>
        <ul className="mt-4 space-y-2 text-sm">
          {dispatch?.items.map((item) => (
            <li key={item.productId} className="flex justify-between rounded-xl bg-black px-3 py-3">
              <span>{item.productName} · {item.barcode}</span>
              <span>{item.normalizedQuantity} {item.unit} ({item.scanCount} scans)</span>
            </li>
          ))}
          {dispatch && dispatch.items.length === 0 ? <li className="text-zinc-500">No scans yet.</li> : null}
        </ul>
        {dispatch?.status === "draft" ? (
          <button
            type="button"
            disabled={dispatch.items.length === 0}
            onClick={() => void release()}
            className="mt-4 rounded-xl bg-orange-500 px-4 py-3 font-semibold text-black disabled:opacity-40"
          >
            Confirm release
          </button>
        ) : null}
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Carton dispatch history</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {history.map((row) => (
            <li key={row.id} className="flex justify-between rounded-xl bg-black px-3 py-2">
              <span>{row.code} · {row.shopName}</span>
              <span>{row.dispatchedCartonCount ?? 0} cartons · {row.verificationStatus || row.status}{row.emailStatus ? ` · email ${row.emailStatus}` : ""}</span>
            </li>
          ))}
          {history.length === 0 ? <li className="text-zinc-500">No dispatches yet.</li> : null}
        </ul>
      </section>
    </div>
  );
}
