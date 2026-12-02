import { getDb } from "../config/firestore.js";
import type { ShopDoc } from "../types/domain.js";
import { defaultProducts } from "../data/defaultProducts.js";
import { walkInProducts } from "../data/walkInProducts.js";

type CatalogProduct = { name: string; category: string; price: number };

export async function syncShopCatalog(shop: ShopDoc): Promise<void> {
  const catalog: CatalogProduct[] = shop.shopCategory === "Walk-in" ? walkInProducts : defaultProducts;
  const collection = getDb().collection("shops").doc(shop.id).collection("products");
  const existing = await collection.get();
  const now = new Date();

  for (const product of catalog) {
    const match = existing.docs.find(
      (doc) => String(doc.data().name ?? "").trim().toLowerCase() === product.name.trim().toLowerCase(),
    );
    if (!match) {
      await collection.doc().set({
        name: product.name,
        category: product.category,
        price: product.price,
        quantity: 0,
        createdAt: now,
        updatedAt: now,
      });
      continue;
    }
    if (match.data().price !== product.price || match.data().category !== product.category) {
      await match.ref.set({ price: product.price, category: product.category, updatedAt: now }, { merge: true });
    }
  }

  const refreshed = await collection.get();
  for (const doc of refreshed.docs) {
    const keep = catalog.some(
      (product) => product.name.trim().toLowerCase() === String(doc.data().name ?? "").trim().toLowerCase(),
    );
    if (!keep && Number(doc.data().quantity) === 0) await doc.ref.delete();
  }
}
