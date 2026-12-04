import { getDb } from "../config/firestore.js";
import type { ShopDoc } from "../types/domain.js";
import { shopPublicId, toShop } from "./shopAccess.js";
import { syncShopCatalog } from "./syncCatalog.js";

function toApi(shop: ShopDoc) {
  return {
    id: shopPublicId(shop),
    ownerUid: shop.ownerUid,
    ownerEmail: shop.ownerEmail,
    shopName: shop.shopName,
    shopCategory: shop.shopCategory,
    status: shop.status,
    createdAt: shop.createdAt.toISOString(),
  };
}

export async function listShopsForUser(uid: string) {
  const snap = await getDb().collection("shops").where("ownerUid", "==", uid).limit(50).get();
  return snap.docs.map((doc) => toApi(toShop(doc.id, doc.data())));
}

export async function getShopForUser(shop: ShopDoc) {
  return toApi(shop);
}

export async function createShop(input: {
  ownerUid: string;
  ownerEmail: string;
  shopName: string;
  shopCategory: string;
}) {
  const now = new Date();
  const ref = getDb().collection("shops").doc();
  const data = {
    ownerUid: input.ownerUid,
    ownerEmail: input.ownerEmail,
    shopName: input.shopName.trim(),
    shopCategory: input.shopCategory,
    status: "active",
    subscriptionPlan: "standard",
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(data);
  const shop = toShop(ref.id, data);
  await syncShopCatalog(shop);
  return toApi(shop);
}

export async function updateShop(shop: ShopDoc, patch: { shopName?: string; ownerEmail?: string }) {
  const ref = getDb().collection("shops").doc(shop.id);
  const safe: { shopName?: string; ownerEmail?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (patch.shopName) safe.shopName = patch.shopName;
  if (patch.ownerEmail) safe.ownerEmail = patch.ownerEmail;
  await ref.set(safe, { merge: true });
  const updated = await ref.get();
  return toApi(toShop(updated.id, updated.data()!));
}
