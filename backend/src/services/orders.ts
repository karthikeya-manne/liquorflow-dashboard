import { getDb, toDate } from "../config/firestore.js";
import type { ShopDoc } from "../types/domain.js";

function orders(shopId: string) {
  return getDb().collection("shops").doc(shopId).collection("orders");
}

function toApiOrder(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    customerName: String(data.customerName ?? ""),
    productName: String(data.productName ?? ""),
    status: String(data.status ?? "Pending"),
    createdAt: toDate(data.createdAt).toISOString(),
  };
}

export async function listOrders(shop: ShopDoc) {
  const snap = await orders(shop.id).orderBy("createdAt", "desc").limit(200).get();
  return snap.docs.map((doc) => toApiOrder(doc.id, doc.data()));
}

export async function createOrder(shop: ShopDoc, input: { customerName: string; productName: string }) {
  const ref = orders(shop.id).doc();
  const data = {
    customerName: input.customerName,
    productName: input.productName,
    status: "Pending",
    createdAt: new Date(),
  };
  await ref.set(data);
  return toApiOrder(ref.id, data);
}

export async function completeOrder(shop: ShopDoc, orderId: string) {
  const ref = orders(shop.id).doc(orderId);
  const existing = await ref.get();
  if (!existing.exists) throw new Error("SHOP_NOT_FOUND");
  await ref.set({ status: "Completed", updatedAt: new Date() }, { merge: true });
  const updated = await ref.get();
  return toApiOrder(updated.id, updated.data()!);
}
