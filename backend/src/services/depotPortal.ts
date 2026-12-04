import { dayKey, getDb, toDate } from "../config/firestore.js";
import { listInvoices } from "./invoices.js";
import { listDepotNotifications } from "./notifications.js";
import { listProducts } from "./products.js";
import { listSales } from "./sales.js";
import { getShopInDepot, shopsForDepot } from "./depots.js";
import type { ShopDoc } from "../types/domain.js";

const LOW_STOCK = 5;

function inRange(day: string, from?: string, to?: string): boolean {
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

async function submittedOn(shopId: string, day: string): Promise<boolean> {
  const summary = await getDb().collection("shops").doc(shopId).collection("dailySummaries").doc(day).get();
  if (summary.exists && Number(summary.data()?.saleCount ?? 0) > 0) return true;
  const sales = await getDb().collection("shops").doc(shopId).collection("sales").orderBy("soldAt", "desc").limit(20).get();
  return sales.docs.some((doc) => dayKey(toDate(doc.data().soldAt)) === day);
}

async function lowStockCount(shop: ShopDoc): Promise<number> {
  const products = await listProducts(shop);
  return products.filter((product) => product.quantity <= LOW_STOCK).length;
}

export async function depotDashboard(depotId: string) {
  const today = dayKey(new Date());
  const shops = await shopsForDepot(depotId);
  const rows = await Promise.all(
    shops.map(async (shop) => ({
      shop,
      submitted: await submittedOn(shop.id, today),
      lowStock: await lowStockCount(shop),
    })),
  );
  const active = rows.filter((row) => row.shop.status === "active").length;
  const submitted = rows.filter((row) => row.submitted).length;
  const discrepancies = rows.filter((row) => row.lowStock > 0).length;
  const notifications = await listDepotNotifications(depotId);
  return {
    totalShops: shops.length,
    activeShops: active,
    inactiveShops: shops.length - active,
    submittedShops: submitted,
    pendingShops: shops.length - submitted,
    discrepancyShops: discrepancies,
    reportingStatus: shops.length === 0 ? "No shops" : submitted === shops.length ? "Complete" : "Pending",
    recent: notifications.slice(0, 8),
  };
}

export async function depotShopRows(depotId: string, day = dayKey(new Date())) {
  const shops = await shopsForDepot(depotId);
  return Promise.all(
    shops.map(async (shop) => {
      const summary = await getDb().collection("shops").doc(shop.id).collection("dailySummaries").doc(day).get();
      const submitted = await submittedOn(shop.id, day);
      return {
        id: shop.id,
        shopName: shop.shopName,
        address: shop.address ?? "",
        ownerEmail: shop.ownerEmail,
        phone: shop.phone ?? "",
        lastSubmission: summary.exists ? day : "",
        submissionStatus: submitted ? "submitted" : "pending",
        status: shop.status,
        depotId: shop.depotId ?? "",
      };
    }),
  );
}

export async function depotShopDetail(depotId: string, shopId: string) {
  const shop = await getShopInDepot(depotId, shopId);
  const [products, salesPage, invoices] = await Promise.all([
    listProducts(shop),
    listSales(shop, { limit: 50 }),
    listInvoices(shop),
  ]);
  return {
    shop: {
      id: shop.id,
      shopName: shop.shopName,
      address: shop.address ?? "",
      ownerEmail: shop.ownerEmail,
      phone: shop.phone ?? "",
      status: shop.status,
      shopCategory: shop.shopCategory,
    },
    products,
    sales: salesPage.sales,
    invoices,
  };
}

export async function depotRecords(depotId: string, filters: { shopId?: string; date?: string }) {
  const shops = await shopsForDepot(depotId);
  const selected = filters.shopId ? shops.filter((shop) => shop.id === filters.shopId) : shops;
  if (filters.shopId && selected.length === 0) throw new Error("SHOP_NOT_FOUND");
  const day = filters.date;
  const records = [];
  for (const shop of selected) {
    const page = await listSales(shop, { limit: 100 });
    for (const sale of page.sales) {
      const saleDay = sale.soldAt.slice(0, 10);
      if (day && saleDay !== day) continue;
      records.push({ ...sale, shopId: shop.id, shopName: shop.shopName, day: saleDay });
    }
  }
  records.sort((a, b) => (a.soldAt < b.soldAt ? 1 : -1));
  return { records };
}

export async function depotStock(depotId: string, shopId?: string) {
  const shops = await shopsForDepot(depotId);
  const selected = shopId ? shops.filter((shop) => shop.id === shopId) : shops;
  if (shopId && selected.length === 0) throw new Error("SHOP_NOT_FOUND");
  const lines = [];
  for (const shop of selected) {
    const products = await listProducts(shop);
    const movements = await getDb().collection("shops").doc(shop.id).collection("stockMovements").limit(40).get();
    for (const product of products) {
      lines.push({
        shopId: shop.id,
        shopName: shop.shopName,
        productId: product.id,
        name: product.name,
        category: product.category,
        quantity: product.quantity,
        low: product.quantity <= LOW_STOCK,
      });
    }
    for (const movement of movements.docs) {
      const data = movement.data();
      lines.push({
        shopId: shop.id,
        shopName: shop.shopName,
        movementId: movement.id,
        productName: String(data.productName ?? data.productId ?? ""),
        delta: Number(data.delta ?? 0),
        reason: String(data.reason ?? ""),
        day: String(data.day ?? ""),
      });
    }
  }
  return { lines };
}

export async function depotReports(depotId: string, filters: { from?: string; to?: string; shopId?: string }) {
  const today = dayKey(new Date());
  const from = filters.from ?? today;
  const to = filters.to ?? today;
  const shops = await shopsForDepot(depotId);
  const selected = filters.shopId ? shops.filter((shop) => shop.id === filters.shopId) : shops;
  if (filters.shopId && selected.length === 0) throw new Error("SHOP_NOT_FOUND");

  const rows = [];
  for (const shop of selected) {
    const summaries = await getDb().collection("shops").doc(shop.id).collection("dailySummaries").get();
    const movements = await getDb().collection("shops").doc(shop.id).collection("stockMovements").limit(300).get();
    let revenue = 0;
    let saleCount = 0;
    let submittedDays = 0;
    for (const doc of summaries.docs) {
      if (!inRange(doc.id, from, to)) continue;
      if (Number(doc.data().saleCount ?? 0) > 0) submittedDays += 1;
      revenue += Number(doc.data().revenue ?? 0);
      saleCount += Number(doc.data().saleCount ?? 0);
    }
    let stockIn = 0;
    let stockOut = 0;
    for (const doc of movements.docs) {
      const day = String(doc.data().day ?? "");
      if (!inRange(day, from, to)) continue;
      const delta = Number(doc.data().delta ?? 0);
      if (delta >= 0) stockIn += delta;
      else stockOut += Math.abs(delta);
    }
    const lowStock = await lowStockCount(shop);
    rows.push({
      shopId: shop.id,
      shopName: shop.shopName,
      status: shop.status,
      submittedDays,
      revenue,
      saleCount,
      stockIn,
      stockOut,
      lowStock,
      pending: submittedDays === 0,
    });
  }

  return {
    from,
    to,
    rows,
    totals: {
      shops: rows.length,
      pending: rows.filter((row) => row.pending).length,
      revenue: rows.reduce((sum, row) => sum + row.revenue, 0),
      stockIn: rows.reduce((sum, row) => sum + row.stockIn, 0),
      stockOut: rows.reduce((sum, row) => sum + row.stockOut, 0),
      discrepancies: rows.filter((row) => row.lowStock > 0).length,
    },
  };
}
