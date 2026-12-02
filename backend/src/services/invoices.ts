import { getDb, toDate } from "../config/firestore.js";
import type { InvoiceItem, ShopDoc } from "../types/domain.js";

function col(shopId: string, name: string) {
  return getDb().collection("shops").doc(shopId).collection(name);
}

function bottles(item: InvoiceItem): number {
  return Number(item.qty) * Number(item.packQty) + Number(item.bottles ?? 0);
}

function toApiInvoice(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    invoiceNumber: String(data.invoiceNumber ?? ""),
    uploadedAt: toDate(data.uploadedAt).toISOString(),
    totalProducts: Number(data.totalProducts ?? 0),
    totalCases: Number(data.totalCases ?? 0),
    items: (data.items as InvoiceItem[]) ?? [],
  };
}

export async function listInvoices(shop: ShopDoc) {
  const snap = await col(shop.id, "invoiceHistory").orderBy("uploadedAt", "desc").limit(200).get();
  return snap.docs.map((doc) => toApiInvoice(doc.id, doc.data()));
}

export async function importInvoice(shop: ShopDoc, input: { invoiceNumber: string; items: InvoiceItem[] }) {
  const db = getDb();
  await db.runTransaction(async (tx) => {
    const indexRef = col(shop.id, "invoiceIndex").doc(input.invoiceNumber);
    const existing = await tx.get(indexRef);
    if (existing.exists) throw new Error("INVOICE_ALREADY_PROCESSED");

    const products = await tx.get(col(shop.id, "products"));
    const matches = input.items.map((item) => {
      const doc = products.docs.find((entry) => entry.data().name === item.inventoryName);
      return { item, doc, add: bottles(item) };
    });

    const invoiceRef = col(shop.id, "invoiceHistory").doc();
    for (const row of matches) {
      if (!row.doc) continue;
      tx.update(row.doc.ref, {
        quantity: Number(row.doc.data().quantity ?? 0) + row.add,
        updatedAt: new Date(),
      });
    }

    tx.set(invoiceRef, {
      invoiceNumber: input.invoiceNumber,
      uploadedAt: new Date(),
      totalProducts: input.items.length,
      totalCases: input.items.reduce((sum, item) => sum + Number(item.qty), 0),
      items: input.items,
    });
    tx.set(indexRef, { invoiceId: invoiceRef.id, createdAt: new Date() });
  });

  const products = await col(shop.id, "products").get();
  const totalStock = products.docs.reduce((sum, doc) => sum + Number(doc.data().quantity || 0), 0);
  return { totalStock };
}

export async function deleteInvoice(shop: ShopDoc, invoiceId: string) {
  const db = getDb();
  await db.runTransaction(async (tx) => {
    const invoiceRef = col(shop.id, "invoiceHistory").doc(invoiceId);
    const invoice = await tx.get(invoiceRef);
    if (!invoice.exists) throw new Error("SHOP_NOT_FOUND");
    const items = (invoice.data()?.items as InvoiceItem[]) ?? [];
    const products = await tx.get(col(shop.id, "products"));

    const planned = items.map((item) => {
      const doc = products.docs.find((entry) => entry.data().name === item.inventoryName);
      return { item, doc, remove: bottles(item) };
    });

    for (const row of planned) {
      if (!row.doc) continue;
      if (Number(row.doc.data().quantity ?? 0) < row.remove) {
        throw new Error("INVOICE_STOCK_UNAVAILABLE");
      }
    }

    for (const row of planned) {
      if (!row.doc) continue;
      tx.update(row.doc.ref, {
        quantity: Number(row.doc.data().quantity ?? 0) - row.remove,
        updatedAt: new Date(),
      });
    }
    tx.delete(invoiceRef);
    const number = String(invoice.data()?.invoiceNumber ?? "");
    if (number) tx.delete(col(shop.id, "invoiceIndex").doc(number));
  });

  const products = await col(shop.id, "products").get();
  const totalStock = products.docs.reduce((sum, doc) => sum + Number(doc.data().quantity || 0), 0);
  return { totalStock };
}
