import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listDepotNotifications, type DepotNotification } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/notifications")({
  component: NotificationsPage,
});

function NotificationsPage() {
  const [items, setItems] = useState<DepotNotification[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    void listDepotNotifications()
      .then((result) => setItems(result.notifications))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load notifications"));
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="mb-8 text-5xl font-bold">Notifications</h1>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      {items.length === 0 ? <p className="text-sm text-zinc-500">No notifications for this warehouse.</p> : null}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm">
            <p>{item.message}</p>
            <p className="text-xs text-zinc-500">{item.type} · {new Date(item.createdAt).toLocaleString()}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
