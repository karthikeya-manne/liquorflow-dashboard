import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import { createGovernmentDepot, listGovernmentDepots, type Depot, type DepotInput } from "@/lib/api/portal";

export const Route = createFileRoute("/government/depots")({
  component: DepotsPage,
});

const empty: DepotInput = {
  depotName: "",
  depotCode: "",
  state: "",
  district: "",
  mandal: "",
  address: "",
  contactPerson: "",
  contactNumber: "",
  officialEmail: "",
  status: "active",
};

function DepotsPage() {
  const [depots, setDepots] = useState<Depot[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [form, setForm] = useState<DepotInput>(empty);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      setDepots((await listGovernmentDepots()).depots);
      setError("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not load warehouses");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const visible = useMemo(() => {
    const text = query.trim().toLowerCase();
    return depots.filter((depot) => {
      const matchesText = !text || `${depot.depotName} ${depot.depotCode} ${depot.district}`.toLowerCase().includes(text);
      const matchesStatus = status === "all" || depot.status === status;
      return matchesText && matchesStatus;
    });
  }, [depots, query, status]);

  async function submit() {
    setError("");
    try {
      await createGovernmentDepot(form);
      setForm(empty);
      setOpen(false);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not create the warehouse");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-5xl font-bold">Warehouses</h1>
        <button type="button" className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold" onClick={() => setOpen(true)}>
          New warehouse
        </button>
      </div>
      {error ? <p className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, code, district" className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm" />
        <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>
      {loading ? <p className="text-zinc-400">Loading warehouses…</p> : null}
      {!loading && visible.length === 0 ? <p className="text-zinc-500">No warehouses match this search.</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-zinc-800">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-zinc-900 text-zinc-400">
            <tr>
              <th className="px-3 py-2">Warehouse</th>
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">District</th>
              <th className="px-3 py-2">Shops</th>
              <th className="px-3 py-2">Admin</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((depot) => (
              <tr key={depot.id} className="border-t border-zinc-800">
                <td className="px-3 py-2">
                  <Link to="/government/depots/$depotId" params={{ depotId: depot.id }} className="text-orange-400">
                    {depot.depotName}
                  </Link>
                </td>
                <td className="px-3 py-2">{depot.depotCode}</td>
                <td className="px-3 py-2">{depot.district}</td>
                <td className="px-3 py-2">{depot.shopCount}</td>
                <td className="px-3 py-2">{depot.adminEmail ?? "Not assigned"}</td>
                <td className="px-3 py-2"><StatusPill value={depot.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-5"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h2 className="text-xl font-semibold">Create warehouse</h2>
            {(Object.keys(empty) as Array<keyof DepotInput>).filter((key) => key !== "status").map((key) => (
              <input
                key={key}
                required
                value={String(form[key] ?? "")}
                placeholder={key === "depotName" ? "Warehouse name" : key === "depotCode" ? "Warehouse code" : key}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
              />
            ))}
            <label className="block text-sm text-zinc-400">
              Account status
              <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as "active" | "inactive" })} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg px-3 py-2 text-sm" onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" className="rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold">Create</button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
