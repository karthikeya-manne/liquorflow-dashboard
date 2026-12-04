import { Link, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";

export type PortalNavItem = {
  to: string;
  label: string;
  icon: string;
};

export function PortalShell({
  subtitle,
  items,
  children,
}: {
  subtitle: string;
  items: PortalNavItem[];
  children: ReactNode;
}) {
  const { signOut } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [open, setOpen] = useState(false);

  async function logout() {
    await signOut();
    window.location.href = "/login";
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <div className="fixed top-0 left-0 z-50 flex h-16 w-full items-center border-b border-zinc-800 bg-zinc-950 px-6">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="rounded-xl bg-orange-500 px-4 py-2 font-bold text-white transition-all hover:bg-orange-600"
        >
          ☰
        </button>
        <h1 className="ml-4 text-2xl font-extrabold tracking-wide">
          <span className="text-white">Liquor</span>
          <span className="text-orange-500">Flow</span>
        </h1>
        <p className="ml-auto text-sm text-zinc-400">{subtitle}</p>
      </div>

      {open ? <div onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/50" /> : null}

      <div
        className={`fixed top-0 left-0 z-50 h-screen w-72 overflow-y-auto border-r border-zinc-800 bg-zinc-950 p-6 transition-transform duration-300 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex justify-end">
          <button type="button" onClick={() => setOpen(false)} className="text-3xl font-bold text-white transition-all hover:text-red-400">
            ✕
          </button>
        </div>

        <p className="mt-8 text-sm font-semibold uppercase tracking-wide text-zinc-500">{subtitle}</p>

        <div className="mt-6 flex flex-col gap-4 pb-6">
          {items.map((item) => {
            const current = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
            const active = current === item.to || (item.to !== "/government" && item.to !== "/depot" && current.startsWith(item.to));
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className={`rounded-xl p-4 transition-all ${active ? "bg-orange-500 text-white" : "bg-zinc-900 hover:bg-zinc-800"}`}
              >
                {item.icon} {item.label}
              </Link>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void logout()}
          className="w-full rounded-xl bg-red-500 p-4 font-semibold transition-all hover:bg-red-600"
        >
          Logout
        </button>
      </div>

      <div className="flex-1 p-6 pt-24">{children}</div>
    </div>
  );
}

export function PortalCard({
  label,
  value,
  hint,
  tone = "white",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "white" | "green" | "orange" | "red";
}) {
  const color = tone === "green" ? "text-green-400" : tone === "orange" ? "text-orange-400" : tone === "red" ? "text-red-400" : "text-white";
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
      <h2 className="text-sm text-zinc-400">{label}</h2>
      <p className={`mt-2 text-4xl font-bold ${color}`}>{value}</p>
      {hint ? <p className="mt-2 text-xs text-zinc-500">{hint}</p> : null}
    </div>
  );
}

export function StatusPill({ value }: { value: string }) {
  const positive = value === "active" || value === "submitted" || value === "ACTIVE" || value === "SUBMITTED";
  return (
    <span className={`rounded-lg px-2 py-1 text-xs font-bold ${positive ? "bg-green-500/15 text-green-400" : "bg-zinc-800 text-zinc-300"}`}>
      {value.toUpperCase()}
    </span>
  );
}
