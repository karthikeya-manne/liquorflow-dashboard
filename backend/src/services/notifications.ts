import { getDb, toDate } from "../config/firestore.js";

export type DepotNotification = {
  id: string;
  type: string;
  shopId?: string;
  shopName?: string;
  message: string;
  createdAt: string;
  read: boolean;
};

export async function notifyDepot(
  depotId: string | undefined,
  note: { type: string; shopId?: string; shopName?: string; message: string },
): Promise<void> {
  if (!depotId) return;
  const ref = getDb().collection("depots").doc(depotId).collection("notifications").doc();
  await ref.set({
    type: note.type,
    shopId: note.shopId ?? null,
    shopName: note.shopName ?? null,
    message: note.message,
    read: false,
    createdAt: new Date(),
  });
}

export async function listDepotNotifications(depotId: string): Promise<DepotNotification[]> {
  const snap = await getDb().collection("depots").doc(depotId).collection("notifications").limit(100).get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        type: String(data.type ?? ""),
        shopId: data.shopId ? String(data.shopId) : undefined,
        shopName: data.shopName ? String(data.shopName) : undefined,
        message: String(data.message ?? ""),
        createdAt: toDate(data.createdAt).toISOString(),
        read: data.read === true,
      };
    })
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
