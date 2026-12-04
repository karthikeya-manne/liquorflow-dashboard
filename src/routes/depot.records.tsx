import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listDepotRecords, listDepotShops, type PortalShop } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/records")({
  component: RecordsPage,
});

function RecordsPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [shopId, setShopId] = useState("");
  const [date, setDate] = useState("");
  const [records, setRecords] = useState<Awaited<ReturnType<typeof listDepotRecords>>["records"]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void listDepotShops().then((result) => setShops(result.shops)).catch(() => undefined);
  }, []);

  useEffect(() => {
    void listDepotRecords({ shopId: shopId || undefined, date: date || undefined })
      .then((result) => setRecords(result.records))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load records"));
  }, [shopId, date]);

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">Shop Records</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <select value={shopId} onChange={(event) => setShopId(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <option value="">All shops</option>
          {shops.map((shop) => <option key={shop.id} value={shop.id}>{shop.shopName}</option>)}
        </select>
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
      </div>
      {records.length === 0 ? <p className="text-sm text-zinc-500">No records for this filter.</p> : null}
      <ul className="space-y-2 text-sm">
        {records.map((record) => (
          <li key={`${record.shopId}-${record.id}`} className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2">
            {record.shopName} · {record.productName} · {record.quantity} · ₹{record.price} · {record.day} · {record.paymentMethod ?? "Sale"}
          </li>
        ))}
      </ul>
    </div>
  );
}
