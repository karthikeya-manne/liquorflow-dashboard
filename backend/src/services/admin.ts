import { getDb } from "../config/firestore.js";
import { notifyDepot } from "./notifications.js";

export async function isSuperAdmin(uid: string): Promise<boolean> {
  const allow = (process.env.SUPER_ADMIN_UIDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (allow.includes(uid)) return true;

  const snap = await getDb().collection("adminUsers").doc(uid).get();
  return snap.exists && snap.data()?.role === "superadmin" && snap.data()?.active !== false;
}

export async function listAllShops() {
  const snap = await getDb().collection("shops").limit(500).get();
  return snap.docs.map((doc) => ({
    id: doc.id,
    shopName: doc.data().shopName ?? "",
    ownerEmail: doc.data().ownerEmail ?? "",
    ownerUid: doc.data().ownerUid ?? "",
    status: doc.data().status ?? "active",
    shopCategory: doc.data().shopCategory ?? "",
    phone: doc.data().phone ?? "",
    address: doc.data().address ?? "",
    depotId: doc.data().depotId ?? "",
  }));
}

export async function setShopStatus(shopId: string, status: "active" | "inactive") {
  const ref = getDb().collection("shops").doc(shopId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("SHOP_NOT_FOUND");
  await ref.set({ status, updatedAt: new Date() }, { merge: true });
  const depotId = snap.data()?.depotId ? String(snap.data()?.depotId) : undefined;
  await notifyDepot(depotId, {
    type: status === "inactive" ? "shop_inactive" : "status_change",
    shopId,
    shopName: String(snap.data()?.shopName ?? ""),
    message: `${String(snap.data()?.shopName ?? "Shop")} is now ${status}`,
  });
  return { id: shopId, status };
}

