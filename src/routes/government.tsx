import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PortalShell } from "@/components/portal/PortalShell";
import { useSessionRole } from "@/lib/session-role";

export const Route = createFileRoute("/government")({
  component: GovernmentLayout,
});

const items = [
  { to: "/government", label: "Dashboard", icon: "📊" },
  { to: "/government/depots", label: "Warehouses", icon: "🏬" },
  { to: "/government/shops", label: "Shops", icon: "🏪" },
  { to: "/government/users", label: "Users", icon: "👤" },
];

function GovernmentLayout() {
  const { profile } = useSessionRole();
  if (profile && profile.role !== "superadmin") {
    return <p className="p-8 text-zinc-300">Government admin access is required.</p>;
  }
  return (
    <PortalShell subtitle="Government" items={items}>
      <Outlet />
    </PortalShell>
  );
}
