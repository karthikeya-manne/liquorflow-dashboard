import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PortalCard, StatusPill } from "@/components/portal/PortalShell";
import { listGovernmentDepots, listGovernmentShops, listGovernmentUsers, type Depot, type PortalShop } from "@/lib/api/portal";

export const Route = createFileRoute("/government/")({
  component: GovernmentDashboard,
});

function GovernmentDashboard() {
  const [depots, setDepots] = useState<Depot[]>([]);
  const [shops, setShops] = useState<PortalShop[]>([]);
  const [users, setUsers] = useState<Array<{ uid: string; name: string; email: string; status: string }>>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([listGovernmentDepots(), listGovernmentShops(), listGovernmentUsers()])
      .then(([depotPage, shopPage, userPage]) => {
        if (cancelled) return;
        setDepots(depotPage.depots);
        setShops(shopPage.shops);
        setUsers(userPage.users);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the dashboard");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-5xl font-bold">Dashboard</h1>
      {error ? <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p> : null}
      {loading ? <p className="text-zinc-400">Loading dashboard…</p> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <PortalCard label="Warehouses" value={depots.length} hint="Government warehouses" />
        <PortalCard label="Shops" value={shops.length} hint="Registered shops" />
        <PortalCard label="Warehouse admins" value={users.length} hint="Warehouse login accounts" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="mb-3 font-semibold">Warehouses</h2>
          {depots.length === 0 ? <p className="text-sm text-zinc-500">No warehouses yet.</p> : null}
          <div className="space-y-2">
            {depots.slice(0, 6).map((depot) => (
              <Link
                key={depot.id}
                to="/government/depots/$depotId"
                params={{ depotId: depot.id }}
                className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2 text-sm"
              >
                <span>{depot.depotName}</span>
                <StatusPill value={depot.status} />
              </Link>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
          <h2 className="mb-3 font-semibold">Warehouse admins</h2>
          {users.length === 0 ? <p className="text-sm text-zinc-500">No warehouse admins yet.</p> : null}
          <div className="space-y-2">
            {users.slice(0, 6).map((user) => (
              <div key={user.uid} className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2 text-sm">
                <span>{user.name || user.email}</span>
                <StatusPill value={user.status} />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
