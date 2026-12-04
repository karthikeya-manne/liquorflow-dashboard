import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listDepotShops, listDepotStock, type PortalShop } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/stock")({
  component: StockPage,
});

function StockPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [shopId, setShopId] = useState("");
  const [lines, setLines] = useState<Array<Record<string, string | number | boolean | undefined>>>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void listDepotShops().then((result) => setShops(result.shops)).catch(() => undefined);
  }, []);

  useEffect(() => {
    void listDepotStock(shopId || undefined)
      .then((result) => setLines(result.lines))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load stock"));
  }, [shopId]);

  const products = lines.filter((line) => line.productId);
  const movements = lines.filter((line) => line.movementId);

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">Stock Monitoring</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <select value={shopId} onChange={(event) => setShopId(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
        <option value="">All shops</option>
        {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.shopName}</option>)}
      </select>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Low stock</h2>
        {products.filter((line) => line.low).length === 0 ? <p className="mt-2 text-sm text-zinc-500">No products at or below 5.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {products.filter((line) => line.low).map((line) => (
            <li key={String(line.productId)}>{line.shopName} · {line.name} · {line.quantity}</li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Recent stock movement</h2>
        {movements.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No movements.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {movements.map((line) => (
            <li key={String(line.movementId)}>{line.shopName} · {line.productName} · {line.delta} · {line.reason} · {line.day}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
