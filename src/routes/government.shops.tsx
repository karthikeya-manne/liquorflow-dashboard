import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import { listGovernmentDepots, listGovernmentShops, setGovernmentShopStatus, type Depot, type PortalShop } from "@/lib/api/portal";

export const Route = createFileRoute("/government/shops")({
  component: GovernmentShopsPage,
});

function GovernmentShopsPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const [shopPage, depotPage] = await Promise.all([listGovernmentShops(), listGovernmentDepots()]);
    setShops(shopPage.shops);
    setDepots(depotPage.depots);
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load shops"));
  }, []);

  const names = useMemo(() => new Map(depots.map((depot) => [depot.id, depot.depotName])), [depots]);
  const visible = shops.filter((shop) => `${shop.shopName} ${shop.id} ${shop.address ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      <h1 className="text-5xl font-bold">Shops</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search shops" className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
      <div className="overflow-x-auto rounded-2xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900 text-zinc-400">
            <tr>
              <th className="px-3 py-2">Shop</th>
              <th className="px-3 py-2">Owner</th>
              <th className="px-3 py-2">Warehouse</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((shop) => (
              <tr key={shop.id} className="border-t border-zinc-800">
                <td className="px-3 py-2">{shop.shopName}</td>
                <td className="px-3 py-2">{shop.ownerEmail}</td>
                <td className="px-3 py-2">{shop.depotId ? names.get(shop.depotId) ?? "Assigned" : "Unassigned"}</td>
                <td className="px-3 py-2">
                  <button type="button" onClick={() => void setGovernmentShopStatus(shop.id, shop.status === "active" ? "inactive" : "active").then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not update shop"))}>
                    <StatusPill value={shop.status} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visible.length === 0 ? <p className="text-sm text-zinc-500">No shops found.</p> : null}
    </div>
  );
}
