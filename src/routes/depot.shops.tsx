import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import { listDepotShops, type PortalShop } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/shops")({
  component: MyShopsPage,
});

function MyShopsPage() {
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [submission, setSubmission] = useState("all");
  const [date, setDate] = useState("");
  const [area, setArea] = useState("");
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    void listDepotShops(date || undefined)
      .then((result) => setShops(result.shops))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load shops"))
      .finally(() => setLoading(false));
  }, [date]);

  const filtered = useMemo(() => {
    return shops.filter((shop) => {
      const text = `${shop.shopName} ${shop.id} ${shop.address ?? ""} ${shop.ownerEmail}`.toLowerCase();
      if (query && !text.includes(query.trim().toLowerCase())) return false;
      if (status !== "all" && shop.status !== status) return false;
      if (submission !== "all" && shop.submissionStatus !== submission) return false;
      if (area && !(shop.address ?? "").toLowerCase().includes(area.trim().toLowerCase())) return false;
      return true;
    });
  }, [shops, query, status, submission, area]);

  const pageSize = 8;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const rows = filtered.slice(current * pageSize, current * pageSize + pageSize);

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">My Shops</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Search shop" className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); }} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <option value="all">Active and inactive</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select value={submission} onChange={(event) => { setSubmission(event.target.value); setPage(0); }} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <option value="all">Submitted and pending</option>
          <option value="submitted">Submitted</option>
          <option value="pending">Pending</option>
        </select>
        <input type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(0); }} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
        <input value={area} onChange={(event) => { setArea(event.target.value); setPage(0); }} placeholder="District or area" className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
      </div>
      {loading ? <p className="text-zinc-400">Loading shops…</p> : null}
      {!loading && rows.length === 0 ? <p className="text-zinc-500">No shops match these filters.</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900 text-zinc-400">
            <tr>
              <th className="px-3 py-2">Shop ID</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Location</th>
              <th className="px-3 py-2">Shop admin</th>
              <th className="px-3 py-2">Phone</th>
              <th className="px-3 py-2">Last submission</th>
              <th className="px-3 py-2">Submission</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((shop) => (
              <tr key={shop.id} className="border-t border-zinc-800">
                <td className="px-3 py-2">
                  <Link to="/depot/shops/$shopId" params={{ shopId: shop.id }} className="text-orange-400">{shop.id.slice(0, 8)}</Link>
                </td>
                <td className="px-3 py-2">{shop.shopName}</td>
                <td className="px-3 py-2">{shop.address || "—"}</td>
                <td className="px-3 py-2">{shop.ownerEmail}</td>
                <td className="px-3 py-2">{shop.phone || "—"}</td>
                <td className="px-3 py-2">{shop.lastSubmission || "—"}</td>
                <td className="px-3 py-2"><StatusPill value={shop.submissionStatus ?? "pending"} /></td>
                <td className="px-3 py-2"><StatusPill value={shop.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <button type="button" disabled={current === 0} className="rounded-lg border border-zinc-700 px-3 py-1 disabled:opacity-40" onClick={() => setPage(current - 1)}>Previous</button>
        <span>{current + 1} / {pages}</span>
        <button type="button" disabled={current + 1 >= pages} className="rounded-lg border border-zinc-700 px-3 py-1 disabled:opacity-40" onClick={() => setPage(current + 1)}>Next</button>
      </div>
    </div>
  );
}
