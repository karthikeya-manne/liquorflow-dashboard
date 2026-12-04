import { FieldValue } from "firebase-admin/firestore";
import { dayKey, getDb, toDate } from "../config/firestore.js";
import { notifyDepot } from "./notifications.js";
import type { ApiSale, ShopDoc } from "../types/domain.js";

export type SaleLineInput = {
  productId: string;
  quantity: number;
};

export type CreateSalesInput = {
  items: SaleLineInput[];
  paymentMethod?: string;
  soldAt?: Date;
  includeProfit?: boolean;
  clientRequestId?: string;
};

type SaleRecord = ApiSale & { category: string };

function shopRef(shopId: string) {
  return getDb().collection("shops").doc(shopId);
}

function toSale(id: string, data: FirebaseFirestore.DocumentData): ApiSale {
  return {
    id,
    productName: String(data.productName ?? ""),
    category: String(data.category ?? ""),
    quantity: Number(data.quantity ?? 0),
    price: Number(data.price ?? 0),
    profit: data.profit == null ? undefined : Number(data.profit),
    paymentMethod: data.paymentMethod ? String(data.paymentMethod) : undefined,
    soldAt: toDate(data.soldAt).toISOString(),
  };
}

export async function listSales(shop: ShopDoc, options?: { limit?: number; cursor?: string }) {
  const limit = Math.min(Math.max(options?.limit ?? 300, 1), 500);
  let query = shopRef(shop.id)
    .collection("sales")
    .orderBy("soldAt", "desc")
    .limit(limit) as FirebaseFirestore.Query;

  if (options?.cursor) {
    const cursorSnap = await shopRef(shop.id).collection("sales").doc(options.cursor).get();
    if (cursorSnap.exists) query = query.startAfter(cursorSnap);
  }

  const snap = await query.get();
  const sales = snap.docs.map((doc) => toSale(doc.id, doc.data()));
  const nextCursor = snap.docs.length === limit ? snap.docs[snap.docs.length - 1]?.id : undefined;
  return { sales, nextCursor };
}

export async function createSalesFromItems(shop: ShopDoc, input: CreateSalesInput): Promise<ApiSale[]> {
  const db = getDb();
  const soldAt = input.soldAt ?? new Date();

  const created = await db.runTransaction(async (tx) => {
    const requestRef = input.clientRequestId
      ? shopRef(shop.id).collection("idempotency").doc(input.clientRequestId)
      : null;
    if (requestRef) {
      const existing = await tx.get(requestRef);
      if (existing.exists) {
        return (existing.data()?.sales as ApiSale[]) ?? [];
      }
    }

    const reads = [];
    for (const item of input.items) {
      const ref = shopRef(shop.id).collection("products").doc(item.productId);
      const snap = await tx.get(ref);
      reads.push({ item, ref, snap });
    }

    for (const row of reads) {
      if (!row.snap.exists) throw new Error("SHOP_NOT_FOUND");
      if (Number(row.snap.data()?.quantity ?? 0) < row.item.quantity) {
        throw new Error("INSUFFICIENT_STOCK");
      }
    }

    const created: SaleRecord[] = [];
    const categoryTotals: Record<string, number> = {};
    let revenue = 0;
    let profit = 0;

    for (const row of reads) {
      const product = row.snap.data()!;
      const linePrice = Number(product.price) * row.item.quantity;
      const lineProfit = input.includeProfit === false ? undefined : linePrice;
      const saleRef = shopRef(shop.id).collection("sales").doc();
      const sale: SaleRecord = {
        id: saleRef.id,
        productName: String(product.name),
        category: String(product.category || "Others"),
        quantity: row.item.quantity,
        price: linePrice,
        profit: lineProfit,
        paymentMethod: input.paymentMethod,
        soldAt: soldAt.toISOString(),
      };
      tx.set(saleRef, {
        ...sale,
        soldAt,
        createdAt: new Date(),
      });
      tx.update(row.ref, {
        quantity: Number(product.quantity) - row.item.quantity,
        updatedAt: new Date(),
      });
      const movement = shopRef(shop.id).collection("stockMovements").doc();
      tx.set(movement, {
        productId: row.item.productId,
        productName: product.name,
        delta: -row.item.quantity,
        reason: "sale",
        saleId: saleRef.id,
        createdAt: new Date(),
        day: dayKey(soldAt),
      });
      created.push(sale);
      revenue += linePrice;
      profit += lineProfit ?? linePrice;
      categoryTotals[sale.category] = (categoryTotals[sale.category] ?? 0) + linePrice;
    }

    const summaryRef = shopRef(shop.id).collection("dailySummaries").doc(dayKey(soldAt));
    const summaryPatch: Record<string, unknown> = {
      revenue: FieldValue.increment(revenue),
      profit: FieldValue.increment(profit),
      saleCount: FieldValue.increment(created.length),
      updatedAt: new Date(),
    };
    if (input.paymentMethod) {
      summaryPatch[`payments.${input.paymentMethod}`] = FieldValue.increment(revenue);
    }
    for (const [category, amount] of Object.entries(categoryTotals)) {
      summaryPatch[`categories.${category}`] = FieldValue.increment(amount);
    }
    tx.set(summaryRef, summaryPatch, { merge: true });

    if (requestRef) {
      tx.set(requestRef, { sales: created, createdAt: new Date() });
    }

    return created;
  });

  if (created.length > 0) {
    await notifyDepot(shop.depotId, {
      type: "record_submitted",
      shopId: shop.id,
      shopName: shop.shopName,
      message: `${shop.shopName} submitted a sale`,
    });
  }
  return created;
}

export async function createMorningStockSales(
  shop: ShopDoc,
  lines: Array<{ productId: string; closingQuantity: number; soldQuantity: number }>,
) {
  const db = getDb();
  const soldAt = new Date();
  soldAt.setDate(soldAt.getDate() - 1);
  soldAt.setHours(23, 59, 59, 999);

  await db.runTransaction(async (tx) => {
    const reads = [];
    for (const line of lines) {
      const ref = shopRef(shop.id).collection("products").doc(line.productId);
      const snap = await tx.get(ref);
      reads.push({ line, ref, snap });
    }

    for (const row of reads) {
      if (!row.snap.exists) continue;
      if (row.line.closingQuantity < 0) throw new Error("INSUFFICIENT_STOCK");
      if (row.line.closingQuantity > Number(row.snap.data()?.quantity ?? 0)) {
        throw new Error("STOCK_INCREASE_BLOCKED");
      }
    }

    for (const row of reads) {
      if (!row.snap.exists) continue;
      tx.update(row.ref, {
        quantity: row.line.closingQuantity,
        updatedAt: new Date(),
      });
      if (row.line.soldQuantity > 0) {
        const price = row.line.soldQuantity * Number(row.snap.data()?.price ?? 0);
        const saleRef = shopRef(shop.id).collection("sales").doc();
        tx.set(saleRef, {
          productName: row.snap.data()?.name,
          category: row.snap.data()?.category || "Others",
          quantity: row.line.soldQuantity,
          price,
          profit: price,
          paymentMethod: "Morning Stock",
          soldAt,
          createdAt: new Date(),
        });
        const movement = shopRef(shop.id).collection("stockMovements").doc();
        tx.set(movement, {
          productId: row.line.productId,
          delta: -row.line.soldQuantity,
          reason: "morning-stock",
          createdAt: new Date(),
          day: dayKey(soldAt),
        });
      }
    }
  });

  const sold = lines.some((line) => line.soldQuantity > 0);
  if (sold) {
    await notifyDepot(shop.depotId, {
      type: "record_submitted",
      shopId: shop.id,
      shopName: shop.shopName,
      message: `${shop.shopName} submitted morning stock`,
    });
  }
}

export async function getDashboardSummary(shop: ShopDoc) {
  const productsSnap = await shopRef(shop.id).collection("products").get();
  const summarySnap = await shopRef(shop.id).collection("dailySummaries").get();

  const totalStock = productsSnap.docs.reduce((sum, doc) => sum + Number(doc.data().quantity || 0), 0);
  const today = dayKey(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = dayKey(yesterdayDate);
  const monthPrefix = today.slice(0, 7);

  let monthlyRevenue = 0;
  let todayProfit = 0;
  let yesterdayProfit = 0;
  let salesCount = 0;
  let dailyCategorySales: Record<string, number> = {};

  for (const doc of summarySnap.docs) {
    const data = doc.data();
    salesCount += Number(data.saleCount || 0);
    if (doc.id.startsWith(monthPrefix)) monthlyRevenue += Number(data.revenue || 0);
    if (doc.id === today) {
      todayProfit = Number(data.profit || 0);
      dailyCategorySales = (data.categories as Record<string, number>) ?? {};
    }
    if (doc.id === yesterday) yesterdayProfit = Number(data.profit || 0);
  }

  return {
    totalStock,
    monthlyRevenue,
    todayProfit,
    yesterdayProfit,
    dailyCategorySales,
    salesCount,
  };
}
