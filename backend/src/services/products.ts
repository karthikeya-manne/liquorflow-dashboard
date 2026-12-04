import { dayKey, getDb, toDate } from "../config/firestore.js";
import type { ProductDoc, ShopDoc } from "../types/domain.js";
import { toApiProduct } from "./productMapper.js";

type Tx = FirebaseFirestore.Transaction;

function productsCol(shopId: string) {
  return getDb().collection("shops").doc(shopId).collection("products");
}

function toProduct(id: string, data: FirebaseFirestore.DocumentData): ProductDoc {
  return {
    id,
    name: String(data.name ?? ""),
    category: String(data.category ?? ""),
    quantity: Number(data.quantity ?? 0),
    price: Number(data.price ?? 0),
    barcode: data.barcode ? String(data.barcode) : undefined,
    unit: data.unit ? String(data.unit) : undefined,
    unitsPerScan: data.unitsPerScan != null ? Number(data.unitsPerScan) : undefined,
    productStatus: data.productStatus === "inactive" ? "inactive" : data.productStatus === "active" ? "active" : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function listProducts(shop: ShopDoc) {
  const snap = await productsCol(shop.id).get();
  return snap.docs.map((doc) => toApiProduct(toProduct(doc.id, doc.data())));
}

export async function findProductInShop(shop: ShopDoc, productId: string): Promise<ProductDoc | null> {
  const snap = await productsCol(shop.id).doc(productId).get();
  if (!snap.exists) return null;
  return toProduct(snap.id, snap.data()!);
}

export async function createProduct(
  shop: ShopDoc,
  input: { name: string; category: string; price: number; quantity?: number },
) {
  if ((input.quantity ?? 0) > 0) throw new Error("STOCK_INCREASE_BLOCKED");
  const now = new Date();
  const ref = productsCol(shop.id).doc();
  const doc: ProductDoc = {
    id: ref.id,
    name: input.name.trim(),
    category: input.category,
    price: input.price,
    quantity: input.quantity ?? 0,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(doc);
  return toApiProduct(doc);
}

export async function updateProduct(
  shop: ShopDoc,
  productId: string,
  patch: Partial<Pick<ProductDoc, "name" | "category" | "price" | "quantity" | "barcode" | "unit" | "unitsPerScan" | "productStatus">>,
) {
  const ref = productsCol(shop.id).doc(productId);
  const existing = await ref.get();
  if (!existing.exists) throw new Error("SHOP_NOT_FOUND");
  if (patch.quantity != null && patch.quantity < 0) throw new Error("INSUFFICIENT_STOCK");
  if (patch.quantity != null && patch.quantity > Number(existing.data()?.quantity ?? 0)) {
    throw new Error("STOCK_INCREASE_BLOCKED");
  }
  const safe = { ...patch };
  await ref.set({ ...safe, updatedAt: new Date() }, { merge: true });
  const updated = await ref.get();
  return toApiProduct(toProduct(updated.id, updated.data()!));
}

export async function deleteProduct(shop: ShopDoc, productId: string): Promise<void> {
  const ref = productsCol(shop.id).doc(productId);
  const existing = await ref.get();
  if (!existing.exists) throw new Error("SHOP_NOT_FOUND");
  await ref.delete();
}

export async function adjustProductQuantity(shop: ShopDoc, productId: string, delta: number): Promise<ProductDoc> {
  const [updated] = await adjustProductQuantities(shop, [{ productId, delta }]);
  return updated!;
}

export async function adjustProductQuantities(
  shop: ShopDoc,
  lines: Array<{ productId: string; delta: number }>,
  actorUid?: string,
  options?: { allowIncrease?: boolean; reason?: string },
): Promise<ProductDoc[]> {
  const db = getDb();
  return db.runTransaction(async (tx) => {
    const reads = await Promise.all(
      lines.map(async (line) => {
        const ref = productsCol(shop.id).doc(line.productId);
        const snap = await tx.get(ref);
        return { line, ref, snap };
      }),
    );

    for (const row of reads) {
      if (!row.snap.exists) throw new Error("SHOP_NOT_FOUND");
      if (row.line.delta > 0 && !options?.allowIncrease) throw new Error("STOCK_INCREASE_BLOCKED");
      const next = Number(row.snap.data()?.quantity ?? 0) + row.line.delta;
      if (next < 0) throw new Error("INSUFFICIENT_STOCK");
    }

    const updated: ProductDoc[] = [];
    for (const row of reads) {
      const current = Number(row.snap.data()?.quantity ?? 0);
      const next = current + row.line.delta;
      tx.update(row.ref, { quantity: next, updatedAt: new Date() });
      const movement = db.collection("shops").doc(shop.id).collection("stockMovements").doc();
      tx.set(movement, {
        productId: row.line.productId,
        delta: row.line.delta,
        reason: options?.reason ?? "adjustment",
        actorUid: actorUid ?? shop.ownerUid,
        createdAt: new Date(),
        day: dayKey(new Date()),
      });
      updated.push(toProduct(row.ref.id, { ...row.snap.data(), quantity: next }));
    }
    return updated;
  });
}

export async function readProductTx(tx: Tx, shopId: string, productId: string) {
  const ref = getDb().collection("shops").doc(shopId).collection("products").doc(productId);
  const snap = await tx.get(ref);
  return { ref, snap };
}
