import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import { listGovernmentUsers, setGovernmentUserStatus } from "@/lib/api/portal";

export const Route = createFileRoute("/government/users")({
  component: GovernmentUsersPage,
});

function GovernmentUsersPage() {
  const [users, setUsers] = useState<Array<{ uid: string; name: string; email: string; depotId: string; status: string }>>([]);
  const [error, setError] = useState("");

  async function load() {
    setUsers((await listGovernmentUsers()).users);
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load users"));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-5xl font-bold">Users</h1>
      <p className="text-sm text-zinc-400">Warehouse admin accounts. Passwords are set through a reset link and are not stored here.</p>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {users.length === 0 ? <p className="text-sm text-zinc-500">No warehouse admins yet. Create one from a warehouse page.</p> : null}
      <div className="space-y-2">
        {users.map((user) => (
          <div key={user.uid} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3">
            <div>
              <p className="font-medium">{user.name || user.email}</p>
              <p className="text-xs text-zinc-500">{user.email}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill value={user.status} />
              <button
                type="button"
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm"
                onClick={() => {
                  const next = user.status === "active" ? "inactive" : "active";
                  if (next === "inactive" && !window.confirm("Deactivate this warehouse admin? They will not be able to sign in.")) return;
                  void setGovernmentUserStatus(user.uid, next).then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not update user"));
                }}
              >
                {user.status === "active" ? "Deactivate" : "Activate"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
