import { getDb, toDate } from "../config/firestore.js";
import type { ShopDoc } from "../types/domain.js";

function toShop(id: string, data: FirebaseFirestore.DocumentData): ShopDoc {
  return {
    id,
    ownerUid: String(data.ownerUid ?? ""),
    ownerEmail: String(data.ownerEmail ?? ""),
    shopName: String(data.shopName ?? ""),
    shopCategory: String(data.shopCategory ?? ""),
    status: data.status === "inactive" ? "inactive" : "active",
    phone: data.phone ? String(data.phone) : undefined,
    address: data.address ? String(data.address) : undefined,
    subscriptionPlan: data.subscriptionPlan ? String(data.subscriptionPlan) : undefined,
    depotId: data.depotId ? String(data.depotId) : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function getAuthorizedShop(shopIdParam: string, uid: string): Promise<ShopDoc> {
  const snap = await getDb().collection("shops").doc(shopIdParam).get();
  if (!snap.exists) throw new Error("SHOP_NOT_FOUND");
  const shop = toShop(snap.id, snap.data()!);
  if (shop.ownerUid !== uid) throw new Error("SHOP_NOT_FOUND");
  if (shop.status === "inactive") throw new Error("SHOP_INACTIVE");
  return shop;
}

export function shopPublicId(shop: ShopDoc): string {
  return shop.id;
}

export { toShop };
