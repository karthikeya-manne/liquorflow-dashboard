import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import Sidebar from "../components/Sidebar";
import { listProducts, type Product } from "@/lib/api/liquorflow";
import { acceptIncoming, listIncoming, scanReceipt, submitIncomingInvoice, submitReceipt, type StockDispatch } from "@/lib/api/portal";
import { getCurrentShopId } from "@/lib/currentShop";

export const Route = createFileRoute("/incoming")({
  ssr: false,
  component: IncomingPage,
});

function IncomingPage() {
  const [rows, setRows] = useState<StockDispatch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [dispatchId, setDispatchId] = useState("");
  const [lines, setLines] = useState<Array<{ productId: string; quantity: string }>>([{ productId: "", quantity: "" }]);
  const [result, setResult] = useState<StockDispatch | null>(null);
  const [scanCode, setScanCode] = useState("");
  const [scans, setScans] = useState<Array<{ cartonId: string; productName: string; outcome: string }>>([]);
  const [error, setError] = useState("");

  const selected = rows.find((row) => row.id === dispatchId) ?? result;

  useEffect(() => {
    const shopId = getCurrentShopId();
    void listIncoming(shopId).then((data) => setRows(data.dispatches)).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load incoming stock");
    });
    void listProducts(shopId).then(setProducts).catch(() => undefined);
  }, []);

  async function scanCarton(event: React.FormEvent) {
    event.preventDefault();
    const value = scanCode.trim();
    if (!dispatchId || !value) return;
    setScanCode("");
    setError("");
    try {
      const scanned = await scanReceipt(getCurrentShopId(), dispatchId, value, crypto.randomUUID());
      setResult(scanned.dispatch);
      setScans((current) => [
        { cartonId: scanned.cartonId || value, productName: scanned.productName || "", outcome: scanned.outcome },
        ...current,
      ]);
      setRows((current) => current.map((row) => (row.id === scanned.dispatch.id ? scanned.dispatch : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not scan that carton");
    }
  }

  async function finishReceiving() {
    if (!dispatchId) return;
    setError("");
    try {
      const submitted = await submitReceipt(getCurrentShopId(), dispatchId);
      setResult(submitted);
      setRows((current) => current.map((row) => (row.id === submitted.id ? submitted : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify the cartons");
    }
  }

  async function compare(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const shopId = getCurrentShopId();
      const submitted = await submitIncomingInvoice(
        shopId,
        dispatchId,
        lines.filter((line) => line.productId && Number(line.quantity) > 0).map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity),
        })),
      );
      setResult(submitted);
      setRows((current) => current.map((row) => (row.id === submitted.id ? submitted : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not compare the invoice");
    }
  }

  async function accept() {
    setError("");
    try {
      const accepted = await acceptIncoming(getCurrentShopId(), dispatchId);
      setResult(accepted);
      setRows((current) => current.map((row) => (row.id === accepted.id ? accepted : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept stock");
    }
  }

  const comparison = result?.id === dispatchId ? result.comparison : selected?.comparison ?? [];

  return (
    <div className="min-h-screen bg-black text-white">
      <Sidebar />
      <main className="p-6 md:ml-0">
        <h1 className="mb-8 text-5xl font-bold">Incoming Warehouse Stock</h1>
        {error ? <p className="mb-4 text-sm text-red-300">{error}</p> : null}
        <section className="rounded-2xl bg-zinc-900 p-4">
          <label className="text-sm text-zinc-400">
            Confirmed dispatch
            <select value={dispatchId} onChange={(event) => { setDispatchId(event.target.value); setResult(null); setScans([]); }} className="mt-1 block w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-white">
              <option value="">Select</option>
              {rows.map((row) => (
                <option key={row.id} value={row.id}>{row.code} · {row.status}</option>
              ))}
            </select>
          </label>
          {selected ? (
            <ul className="mt-4 space-y-2 text-sm">
              {selected.items.map((item) => (
                <li key={item.productId} className="flex justify-between rounded-xl bg-black px-3 py-2">
                  <span>{item.productName}</span>
                  <span>{item.normalizedQuantity} {item.unit}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 text-sm text-zinc-500">No warehouse release is waiting.</p>}
        </section>

        {selected && selected.status !== "accepted" && selected.status !== "draft" ? (
          <form onSubmit={(event) => void scanCarton(event)} className="mt-6 rounded-2xl bg-zinc-900 p-4">
            <h2 className="font-semibold">Scan received cartons</h2>
            <p className="mt-1 text-sm text-zinc-400">Scan each unique carton barcode from this dispatch. The barcode must match the one scanned at the warehouse.</p>
            <input
              autoFocus
              value={scanCode}
              onChange={(event) => setScanCode(event.target.value)}
              placeholder="Scan a carton"
              className="mt-3 w-full rounded-xl border border-orange-500 bg-black px-3 py-3"
            />
            <ul className="mt-3 space-y-2 text-sm">
              {scans.map((scan, index) => (
                <li key={`${scan.cartonId}-${index}`} className="flex justify-between rounded-xl bg-black px-3 py-2">
                  <span>{scan.cartonId} · {scan.productName || "Unknown"}</span>
                  <span>{scan.outcome}</span>
                </li>
              ))}
            </ul>
          </form>
        ) : null}

        {(result?.cartonRows?.length ?? 0) > 0 ? (
          <section className="mt-6 rounded-2xl bg-zinc-900 p-4">
            <h2 className="font-semibold">Carton comparison</h2>
            <p className="mt-1 text-sm text-zinc-400">
              Matched {result?.matchedCartonCount ?? 0} · Missing {result?.missingCartonCount ?? 0} · Unexpected {result?.unexpectedCartonCount ?? 0}
              {result?.emailStatus ? ` · Email ${result.emailStatus}` : ""}
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {result?.cartonRows?.map((line) => (
                <li key={`${line.cartonId}-${line.status}`} className="flex justify-between rounded-xl bg-black px-3 py-2">
                  <span>{line.cartonId} · {line.productName || "Unknown"}</span>
                  <span>{line.depotScan ? "Warehouse" : "—"} / {line.shopScan ? "Shop" : "—"} · {line.status}</span>
                </li>
              ))}
            </ul>
            {selected?.status !== "accepted" ? (
              <button type="button" onClick={() => void finishReceiving()} className="mt-4 rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">
                Finish receiving
              </button>
            ) : <p className="mt-4 text-sm text-green-300">Verified cartons were added to inventory once.</p>}
          </section>
        ) : selected && selected.status !== "accepted" && selected.status !== "draft" ? (
          <button type="button" onClick={() => void finishReceiving()} className="mt-4 rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">
            Finish receiving
          </button>
        ) : null}

        <section className="mt-6 rounded-2xl bg-zinc-900 p-4">
          <h2 className="font-semibold">Stock receiving history</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {rows.map((row) => (
              <li key={row.id} className="flex justify-between rounded-xl bg-black px-3 py-2">
                <span>{row.code}</span>
                <span>
                  {row.dispatchedCartonCount ?? 0} dispatched · {row.receivedCartonCount ?? 0} scanned · {row.verificationStatus || row.status}
                </span>
              </li>
            ))}
            {rows.length === 0 ? <li className="text-zinc-500">No receiving records yet.</li> : null}
          </ul>
        </section>

        {selected && selected.status !== "accepted" ? (
          <form onSubmit={(event) => void compare(event)} className="mt-6 space-y-3 rounded-2xl bg-zinc-900 p-4">
            <h2 className="font-semibold">Invoice quantities</h2>
            {lines.map((line, index) => (
              <div key={index} className="grid gap-3 md:grid-cols-2">
                <select
                  value={line.productId}
                  onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, productId: event.target.value } : row))}
                  className="rounded-xl border border-zinc-700 bg-black px-3 py-2"
                >
                  <option value="">Product</option>
                  {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
                <input
                  value={line.quantity}
                  onChange={(event) => setLines((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))}
                  placeholder="Quantity"
                  className="rounded-xl border border-zinc-700 bg-black px-3 py-2"
                />
              </div>
            ))}
            <button type="button" onClick={() => setLines((current) => [...current, { productId: "", quantity: "" }])} className="text-sm text-orange-400">
              Add line
            </button>
            <div>
              <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">Compare</button>
            </div>
          </form>
        ) : null}

        {comparison.length > 0 ? (
          <section className="mt-6 rounded-2xl bg-zinc-900 p-4">
            <h2 className="font-semibold">Difference (invoice − warehouse)</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {comparison.map((line) => (
                <li key={line.productId} className="flex justify-between rounded-xl bg-black px-3 py-2">
                  <span>{line.productName}</span>
                  <span>{line.difference} · {line.status}</span>
                </li>
              ))}
            </ul>
            {selected?.status === "matched" ? (
              <button type="button" onClick={() => void accept()} className="mt-4 rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">
                Accept stock
              </button>
            ) : null}
            {selected?.status === "mismatch" ? (
              <p className="mt-4 text-sm text-red-300">Quantities do not match. Stock was not added. The warehouse was notified in the app.</p>
            ) : null}
            {selected?.status === "accepted" ? <p className="mt-4 text-sm text-green-300">Stock was added once.</p> : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
