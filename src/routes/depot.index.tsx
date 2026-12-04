import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PortalCard } from "@/components/portal/PortalShell";
import { getDepotDashboard, type DepotNotification } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/")({
  component: DepotDashboardPage,
});

function DepotDashboardPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getDepotDashboard>> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void getDepotDashboard()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load the dashboard"));
  }, []);

  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (!data) return <p className="text-zinc-400">Loading dashboard…</p>;

  return (
    <div>
      <h1 className="mb-8 text-5xl font-bold">Dashboard</h1>
      <div className="grid gap-6 md:grid-cols-4">
        <PortalCard label="Total assigned shops" value={data.totalShops} />
        <PortalCard label="Active shops" value={data.activeShops} tone="green" />
        <PortalCard label="Inactive shops" value={data.inactiveShops} />
        <PortalCard label="Submitted today" value={data.submittedShops} tone="orange" />
        <PortalCard label="Pending today" value={data.pendingShops} tone="orange" />
        <PortalCard label="Stock discrepancies" value={data.discrepancyShops} tone="red" hint="Products at or below 5" />
        <PortalCard label="Today's reporting" value={data.reportingStatus} tone="green" />
      </div>
      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
        <h2 className="mb-4 text-2xl font-bold">Recent activity</h2>
        {data.recent.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No recent submissions or status changes.</p> : null}
        <ul className="mt-3 space-y-2 text-sm">
          {data.recent.map((item: DepotNotification) => (
            <li key={item.id} className="rounded-xl bg-zinc-950 px-3 py-2">
              <p>{item.message}</p>
              <p className="text-xs text-zinc-500">{new Date(item.createdAt).toLocaleString()}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
