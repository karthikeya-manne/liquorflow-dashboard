import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getDepotReports, listDepotShops, type PortalShop } from "@/lib/api/portal";
import { exportRowsToExcel, exportRowsToPdf } from "@/lib/exportReport";

export const Route = createFileRoute("/depot/reports")({
  component: ReportsPage,
});

function ReportsPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [shopId, setShopId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<Awaited<ReturnType<typeof getDepotReports>> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void listDepotShops().then((result) => setShops(result.shops)).catch(() => undefined);
  }, []);

  useEffect(() => {
    void getDepotReports({ from: from || undefined, to: to || undefined, shopId: shopId || undefined })
      .then(setReport)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load reports"));
  }, [from, to, shopId]);

  const rows = (report?.rows ?? []).map((row) => ({
    shop: row.shopName,
    status: row.status,
    submittedDays: row.submittedDays,
    pending: row.pending ? "pending" : "submitted",
    revenue: row.revenue,
    sales: row.saleCount,
    stockIn: row.stockIn,
    stockOut: row.stockOut,
    lowStock: row.lowStock,
  }));

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">Reports</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
        <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
        <select value={shopId} onChange={(event) => setShopId(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <option value="">All shops</option>
          {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.shopName}</option>)}
        </select>
        <button type="button" className="rounded-xl border border-zinc-700 px-3 py-2 text-sm" onClick={() => exportRowsToExcel("warehouse-report.xlsx", rows)}>Excel</button>
        <button type="button" className="rounded-xl border border-zinc-700 px-3 py-2 text-sm" onClick={() => void exportRowsToPdf("warehouse-report.pdf", "Warehouse report", rows)}>PDF</button>
      </div>
      {report ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-sm">Pending shops: {report.totals.pending}</p>
          <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-sm">Revenue: ₹{report.totals.revenue}</p>
          <p className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-sm">Stock in {report.totals.stockIn} / out {report.totals.stockOut}</p>
        </div>
      ) : <p className="text-zinc-400">Loading report…</p>}
      <ul className="space-y-2 text-sm">
        {rows.map((row) => (
          <li key={row.shop} className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
            {row.shop} · {row.pending} · {row.submittedDays} days · ₹{row.revenue} · low stock {row.lowStock}
          </li>
        ))}
      </ul>
    </div>
  );
}
