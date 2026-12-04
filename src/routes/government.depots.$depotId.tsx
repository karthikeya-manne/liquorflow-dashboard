import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import {
  assignDepotShops,
  createDepotAdminAccount,
  deleteGovernmentDepot,
  getGovernmentDepot,
  listGovernmentDepots,
  listGovernmentShops,
  removeDepotAdminAccount,
  resetDepotAdminAccount,
  setGovernmentDepotStatus,
  updateGovernmentDepot,
  type Depot,
  type DepotInput,
  type PortalShop,
} from "@/lib/api/portal";

export const Route = createFileRoute("/government/depots/$depotId")({
  component: DepotDetailPage,
});

function DepotDetailPage() {
  const { depotId } = Route.useParams();
  const [depot, setDepot] = useState<Depot | null>(null);
  const [assigned, setAssigned] = useState<PortalShop[]>([]);
  const [allShops, setAllShops] = useState<PortalShop[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [search, setSearch] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [resetLink, setResetLink] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const [detail, shopPage, depotPage] = await Promise.all([
      getGovernmentDepot(depotId),
      listGovernmentShops(),
      listGovernmentDepots(),
    ]);
    setDepot(detail.depot);
    setAssigned(detail.shops);
    setAllShops(shopPage.shops);
    setDepots(depotPage.depots.filter((item) => item.id !== depotId));
    setTarget(depotPage.depots.find((item) => item.id !== depotId)?.id ?? "");
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load warehouse"));
  }, [depotId]);

  function formFrom(current: Depot): DepotInput {
    return {
      depotName: current.depotName,
      depotCode: current.depotCode,
      state: current.state,
      district: current.district,
      mandal: current.mandal,
      address: current.address,
      contactPerson: current.contactPerson,
      contactNumber: current.contactNumber,
      officialEmail: current.officialEmail,
      status: current.status,
    };
  }

  const [draft, setDraft] = useState<DepotInput | null>(null);
  useEffect(() => {
    if (depot) setDraft(formFrom(depot));
  }, [depot]);

  const pool = allShops.filter((shop) => {
    const text = search.trim().toLowerCase();
    const matches = !text || `${shop.shopName} ${shop.id} ${shop.address ?? ""}`.toLowerCase().includes(text);
    return matches && shop.depotId !== depotId;
  });
  const unassigned = pool.filter((shop) => !shop.depotId);

  async function run(action: () => Promise<void>) {
    setError("");
    setMessage("");
    try {
      await action();
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Request failed");
    }
  }

  if (!depot || !draft) return <p className="text-zinc-400">Loading warehouse…</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-5xl font-bold">{depot.depotName}</h1>
      {error ? <p className="rounded-xl border border-red-500/40 p-3 text-sm text-red-300">{error}</p> : null}
      {message ? <p className="rounded-xl border border-emerald-500/40 p-3 text-sm text-emerald-300">{message}</p> : null}
      <form
        className="grid gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await updateGovernmentDepot(depotId, draft);
            setMessage("Warehouse saved.");
          });
        }}
      >
        {(Object.keys(draft) as Array<keyof DepotInput>).filter((key) => key !== "status").map((key) => (
          <input key={key} placeholder={key === "depotName" ? "Warehouse name" : key === "depotCode" ? "Warehouse code" : key} value={String(draft[key] ?? "")} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
        ))}
        <div className="flex items-center gap-2">
          <StatusPill value={depot.status} />
          <button type="button" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm" onClick={() => void run(() => setGovernmentDepotStatus(depotId, depot.status === "active" ? "inactive" : "active").then(() => undefined))}>
            {depot.status === "active" ? "Deactivate" : "Activate"}
          </button>
          <button type="submit" className="rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold">Save</button>
        </div>
      </form>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Warehouse admin</h2>
        {depot.adminEmail ? <p className="mt-2 text-sm text-zinc-300">{depot.adminName} · {depot.adminEmail}</p> : <p className="mt-2 text-sm text-zinc-500">No login assigned.</p>}
        {resetLink ? <p className="mt-2 break-all text-xs text-orange-300">Password reset link: {resetLink}</p> : null}
        {!depot.adminUid ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <input value={adminName} onChange={(event) => setAdminName(event.target.value)} placeholder="Admin name" className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
            <input value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} placeholder="Admin email" className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
            <button type="button" className="rounded-lg bg-orange-500 px-3 py-2 text-sm" onClick={() => void run(async () => {
              const created = await createDepotAdminAccount(depotId, { name: adminName, email: adminEmail });
              setResetLink(created.resetLink);
              setMessage("Warehouse admin created. Share the reset link so they can set a password.");
            })}>Create login</button>
          </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <button type="button" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm" onClick={() => void run(async () => {
              const reset = await resetDepotAdminAccount(depotId);
              setResetLink(reset.resetLink);
              setMessage("New password reset link created.");
            })}>Reset credentials</button>
            <button type="button" className="rounded-lg border border-red-500/50 px-3 py-2 text-sm text-red-300" onClick={() => {
              if (!window.confirm("Remove this warehouse admin login?")) return;
              void run(() => removeDepotAdminAccount(depotId));
            }}>Remove admin</button>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Assigned shops</h2>
        {assigned.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No shops assigned.</p> : null}
        <ul className="mt-3 space-y-2 text-sm">
          {assigned.map((shop) => (
            <li key={shop.id} className="flex items-center justify-between rounded-xl bg-zinc-950 px-3 py-2">
              <span>{shop.shopName}</span>
              <StatusPill value={shop.status} />
            </li>
          ))}
        </ul>
        {assigned.length > 0 && target ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <select value={target} onChange={(event) => setTarget(event.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm">
              {depots.map((item) => <option key={item.id} value={item.id}>{item.depotName}</option>)}
            </select>
            <button type="button" className="rounded-lg border border-zinc-700 px-3 py-2 text-sm" onClick={() => void run(async () => {
              if (selected.length === 0) throw new Error("Select shops to transfer");
              await assignDepotShops(target, selected);
              setSelected([]);
              setMessage("Shops transferred.");
            })}>Transfer selected</button>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Assign shops</h2>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search shop name, id, or address" className="mt-3 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm" />
        <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Unassigned</p>
        <ShopPicker shops={unassigned} selected={selected} onChange={setSelected} />
        <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Assigned to another warehouse</p>
        <ShopPicker shops={pool.filter((shop) => shop.depotId)} selected={selected} onChange={setSelected} />
        <button type="button" className="mt-3 rounded-lg bg-orange-500 px-3 py-2 text-sm font-semibold" onClick={() => void run(async () => {
          await assignDepotShops(depotId, selected);
          setSelected([]);
          setMessage("Shops assigned. Each shop now belongs only to this warehouse.");
        })}>Assign selected</button>
      </section>

      <button type="button" className="rounded-lg border border-red-500/50 px-3 py-2 text-sm text-red-300" onClick={() => {
        if (!window.confirm("Delete this warehouse? Shops must be transferred and the admin removed first.")) return;
        void run(async () => {
          await deleteGovernmentDepot(depotId);
          window.location.href = "/government/depots";
        });
      }}>Delete warehouse</button>
    </div>
  );
}

function ShopPicker({ shops, selected, onChange }: { shops: PortalShop[]; selected: string[]; onChange: (ids: string[]) => void }) {
  if (shops.length === 0) return <p className="mt-2 text-sm text-zinc-500">None.</p>;
  return (
    <ul className="mt-2 space-y-1 text-sm">
      {shops.map((shop) => (
        <li key={shop.id}>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={selected.includes(shop.id)}
              onChange={(event) => onChange(event.target.checked ? [...selected, shop.id] : selected.filter((id) => id !== shop.id))}
            />
            <span>{shop.shopName}</span>
            <span className="text-zinc-500">{shop.depotId ? `Warehouse ${shop.depotId.slice(0, 6)}` : "Unassigned"}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
