import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getDepotProfile, type SessionProfile } from "@/lib/api/portal";
import { useAuth } from "@/lib/auth-context";

export const Route = createFileRoute("/depot/profile")({
  component: DepotProfilePage,
});

function DepotProfilePage() {
  const { signOut } = useAuth();
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void getDepotProfile()
      .then(setProfile)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load profile"));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">Profile</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {profile ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 text-sm">
          <p>{profile.name || "Warehouse admin"}</p>
          <p className="text-zinc-400">{profile.email}</p>
          <p className="mt-2 text-zinc-400">Warehouse: {profile.depotName}</p>
          <p className="text-zinc-400">Status: {profile.status}</p>
        </div>
      ) : <p className="text-zinc-400">Loading profile…</p>}
      <button
        type="button"
        className="rounded-xl bg-red-500 px-4 py-2 text-sm font-semibold"
        onClick={() => void signOut().then(() => { window.location.href = "/login"; })}
      >
        Logout
      </button>
    </div>
  );
}
