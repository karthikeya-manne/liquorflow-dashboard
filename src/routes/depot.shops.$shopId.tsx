import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { StatusPill } from "@/components/portal/PortalShell";
import { getDepotShop } from "@/lib/api/portal";

export const Route = createFileRoute("/depot/shops/$shopId")({
  component: DepotShopPage,
});

function DepotShopPage() {
  const { shopId } = Route.useParams();
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getDepotShop>> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void getDepotShop(shopId)
      .then(setDetail)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not open this shop"));
  }, [shopId]);

  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (!detail) return <p className="text-zinc-400">Loading shop…</p>;

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <h1 className="text-4xl font-bold">{detail.shop.shopName}</h1>
        <StatusPill value={detail.shop.status} />
      </div>
      <p className="text-sm text-zinc-400">{detail.shop.address || "No address"} · {detail.shop.ownerEmail} · {detail.shop.phone || "No phone"}</p>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Stock</h2>
        {detail.products.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No products.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {detail.products.map((product) => (
            <li key={product.id} className="flex justify-between"><span>{product.name}</span><span>{product.quantity}</span></li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Recent sales</h2>
        {detail.sales.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No sales.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {detail.sales.map((sale) => (
            <li key={sale.id}>{sale.productName} · {sale.quantity} · ₹{sale.price} · {sale.soldAt.slice(0, 10)}</li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
        <h2 className="font-semibold">Invoices</h2>
        {detail.invoices.length === 0 ? <p className="mt-2 text-sm text-zinc-500">No invoices.</p> : null}
        <ul className="mt-2 space-y-1 text-sm">
          {detail.invoices.map((invoice) => (
            <li key={invoice.id}>{invoice.invoiceNumber || invoice.id} · {invoice.uploadedAt?.slice(0, 10)}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
