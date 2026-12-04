import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  confirmDispatch,
  createDispatch,
  getDepotShop,
  listDepotShops,
  listDispatches,
  saveProductBarcode,
  scanDispatch,
  type PortalShop,
  type StockDispatch,
} from "@/lib/api/portal";

export const Route = createFileRoute("/depot/dispatch")({
  component: DispatchPage,
});

function DispatchPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [shopId, setShopId] = useState("");
  const [dispatches, setDispatches] = useState<StockDispatch[]>([]);
  const [activeId, setActiveId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [productId, setProductId] = useState("");
  const [configBarcode, setConfigBarcode] = useState("");
  const [unit, setUnit] = useState("Bottles");
  const [unitsPerScan, setUnitsPerScan] = useState("1");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const active = dispatches.find((row) => row.id === activeId);

  async function refresh() {
    const result = await listDispatches();
    setDispatches(result.dispatches);
  }

  useEffect(() => {
    void listDepotShops().then((result) => setShops(result.shops)).catch(() => undefined);
    void refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load dispatches"));
  }, []);

  useEffect(() => {
    if (!shopId) {
      setProducts([]);
      return;
    }
    void getDepotShop(shopId)
      .then((result) => setProducts(result.products))
      .catch(() => setProducts([]));
  }, [shopId]);

  async function startDispatch() {
    setError("");
    try {
      const created = await createDispatch(shopId);
      setActiveId(created.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a dispatch");
    }
  }

  async function onScan(event: React.FormEvent) {
    event.preventDefault();
    if (!active || !barcode.trim()) return;
    setError("");
    const scanId = crypto.randomUUID();
    const value = barcode.trim();
    setBarcode("");
    try {
      const result = await scanDispatch(active.id, value, scanId);
      setNotice(
        result.outcome === "added"
          ? `Added carton ${result.carton?.cartonId ?? ""}`
          : result.outcome === "duplicate"
            ? "That carton was already scanned"
            : result.outcome === "not-carton"
              ? "Scan the unique carton barcode, not the shared product barcode"
            : result.outcome === "unauthorized"
              ? "That carton belongs to another dispatch"
            : result.outcome === "inactive"
              ? "Product is inactive"
              : "Barcode not found",
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    }
  }

  async function release() {
    if (!active) return;
    setError("");
    try {
      await confirmDispatch(active.id);
      setNotice("Released to the shop");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm");
    }
  }

  async function saveBarcode(event: React.FormEvent) {
    event.preventDefault();
    if (!shopId || !productId) return;
    setError("");
    try {
      await saveProductBarcode(shopId, productId, {
        barcode: configBarcode.trim(),
        unit: unit.trim() || "Bottles",
        unitsPerScan: Number(unitsPerScan) || 1,
      });
      setNotice("Barcode saved");
      setConfigBarcode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save barcode");
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="mb-8 text-5xl font-bold">Stock Dispatch</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {notice ? <p className="text-sm text-orange-300">{notice}</p> : null}

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Assigned shop</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <select value={shopId} onChange={(event) => setShopId(event.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm">
            <option value="">Select shop</option>
            {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.shopName}</option>)}
          </select>
          <button type="button" disabled={!shopId} onClick={() => void startDispatch()} className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">
            New dispatch
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Barcode on a shop product</h2>
        <form onSubmit={(event) => void saveBarcode(event)} className="mt-3 grid gap-3 md:grid-cols-4">
          <select value={productId} onChange={(event) => setProductId(event.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm">
            <option value="">Product</option>
            {products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
          <input value={configBarcode} onChange={(event) => setConfigBarcode(event.target.value)} placeholder="Barcode" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm" />
          <input value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="Unit" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm" />
          <input value={unitsPerScan} onChange={(event) => setUnitsPerScan(event.target.value)} placeholder="Units per scan" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm" />
          <button type="submit" className="rounded-xl bg-zinc-800 px-4 py-2 text-sm font-semibold">Save barcode</button>
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <label className="text-sm text-zinc-400">
          Open dispatch
          <select value={activeId} onChange={(event) => setActiveId(event.target.value)} className="mt-1 block w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white">
            <option value="">Select</option>
            {dispatches.map((row) => (
              <option key={row.id} value={row.id}>{row.code} · {row.shopName} · {row.status}</option>
            ))}
          </select>
        </label>
        {active?.status === "draft" ? (
          <form onSubmit={(event) => void onScan(event)} className="mt-4 flex gap-3">
            <input
              autoFocus
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder="Scan or type a barcode"
              className="flex-1 rounded-xl border border-zinc-700 bg-black px-3 py-2"
            />
            <button type="submit" className="rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">Add</button>
          </form>
        ) : null}
        <ul className="mt-4 space-y-2 text-sm">
          {active?.items.map((item) => (
            <li key={item.productId} className="flex justify-between rounded-xl bg-black px-3 py-2">
              <span>{item.productName} · {item.barcode}</span>
              <span>{item.normalizedQuantity} {item.unit} ({item.scanCount} scans × {item.unitsPerScan})</span>
            </li>
          ))}
          {active && active.items.length === 0 ? <li className="text-zinc-500">No scans yet.</li> : null}
        </ul>
        {active?.status === "draft" ? (
          <button type="button" onClick={() => void release()} className="mt-4 rounded-xl bg-orange-500 px-4 py-2 font-semibold text-black">
            Confirm release
          </button>
        ) : null}
      </section>
    </div>
  );
}
