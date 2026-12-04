import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PortalShell } from "@/components/portal/PortalShell";
import { useSessionRole } from "@/lib/session-role";

export const Route = createFileRoute("/depot")({
  component: DepotLayout,
});

const items = [
  { to: "/depot", label: "Dashboard", icon: "📊" },
  { to: "/depot/shops", label: "My Shops", icon: "🏪" },
  { to: "/depot/records", label: "Shop Records", icon: "📜" },
  { to: "/depot/stock", label: "Stock Monitoring", icon: "📦" },
  { to: "/depot/dispatch", label: "Stock Dispatch", icon: "🏷️" },
  { to: "/depot/scan", label: "Barcode Scan", icon: "📷" },
  { to: "/depot/reports", label: "Reports", icon: "📈" },
  { to: "/depot/notifications", label: "Notifications", icon: "🔔" },
  { to: "/depot/profile", label: "Profile", icon: "👤" },
];

function DepotLayout() {
  const { profile } = useSessionRole();
  if (profile?.role === "depot_admin" && profile.status !== "active") {
    return <p className="p-8 text-zinc-200">This warehouse account is inactive.</p>;
  }
  if (profile && profile.role !== "depot_admin") {
    return <p className="p-8 text-zinc-300">Warehouse admin access is required.</p>;
  }
  return (
    <PortalShell subtitle={profile?.depotName ?? "Warehouse"} items={items}>
      <Outlet />
    </PortalShell>
  );
}
