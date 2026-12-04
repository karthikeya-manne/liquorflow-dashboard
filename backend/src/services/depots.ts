import { getAuthAdmin } from "../config/authAdmin.js";
import { getDb, toDate } from "../config/firestore.js";
import { isSuperAdmin } from "./admin.js";
import { toShop } from "./shopAccess.js";
import type { ShopDoc } from "../types/domain.js";

export type DepotInput = {
  depotName: string;
  depotCode: string;
  state: string;
  district: string;
  mandal: string;
  address: string;
  contactPerson: string;
  contactNumber: string;
  officialEmail: string;
  status?: "active" | "inactive";
};

export type DepotRecord = DepotInput & {
  id: string;
  status: "active" | "inactive";
  adminUid?: string;
  adminEmail?: string;
  adminName?: string;
  shopCount: number;
  createdAt: string;
  updatedAt: string;
};

function depots() {
  return getDb().collection("depots");
}

function shops() {
  return getDb().collection("shops");
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function toDepot(
  id: string,
  data: FirebaseFirestore.DocumentData,
  extras?: { shopCount?: number; adminEmail?: string; adminName?: string },
): DepotRecord {
  return {
    id,
    depotName: String(data.depotName ?? ""),
    depotCode: String(data.depotCode ?? ""),
    state: String(data.state ?? ""),
    district: String(data.district ?? ""),
    mandal: String(data.mandal ?? ""),
    address: String(data.address ?? ""),
    contactPerson: String(data.contactPerson ?? ""),
    contactNumber: String(data.contactNumber ?? ""),
    officialEmail: String(data.officialEmail ?? ""),
    status: data.status === "inactive" ? "inactive" : "active",
    adminUid: data.adminUid ? String(data.adminUid) : undefined,
    adminEmail: extras?.adminEmail,
    adminName: extras?.adminName,
    shopCount: extras?.shopCount ?? 0,
    createdAt: toDate(data.createdAt).toISOString(),
    updatedAt: toDate(data.updatedAt).toISOString(),
  };
}

async function assertCodeAvailable(code: string, exceptId?: string): Promise<void> {
  const snap = await depots().where("depotCode", "==", code).limit(5).get();
  if (snap.docs.some((doc) => doc.id !== exceptId)) throw new Error("DEPOT_CODE_TAKEN");
}

async function adminProfile(uid?: string): Promise<{ email?: string; name?: string; status?: string }> {
  if (!uid) return {};
  const snap = await getDb().collection("adminUsers").doc(uid).get();
  if (!snap.exists) return {};
  const data = snap.data() ?? {};
  return {
    email: data.email ? String(data.email) : undefined,
    name: data.name ? String(data.name) : undefined,
    status: data.status ? String(data.status) : undefined,
  };
}

async function shopCount(depotId: string): Promise<number> {
  const snap = await shops().where("depotId", "==", depotId).get();
  return snap.size;
}

export async function listDepots(): Promise<DepotRecord[]> {
  const snap = await depots().limit(200).get();
  const rows = await Promise.all(
    snap.docs.map(async (doc) => {
      const profile = await adminProfile(doc.data().adminUid ? String(doc.data().adminUid) : undefined);
      return toDepot(doc.id, doc.data(), {
        shopCount: await shopCount(doc.id),
        adminEmail: profile.email,
        adminName: profile.name,
      });
    }),
  );
  return rows.sort((a, b) => a.depotName.localeCompare(b.depotName));
}

export async function getDepot(depotId: string): Promise<DepotRecord> {
  const snap = await depots().doc(depotId).get();
  if (!snap.exists) throw new Error("DEPOT_NOT_FOUND");
  const profile = await adminProfile(snap.data()?.adminUid ? String(snap.data()?.adminUid) : undefined);
  return toDepot(snap.id, snap.data()!, {
    shopCount: await shopCount(snap.id),
    adminEmail: profile.email,
    adminName: profile.name,
  });
}

function randomDepotCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let tail = "";
  for (let i = 0; i < 8; i += 1) tail += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `DEP-${tail}`;
}

export async function registerDepotAccount(
  uid: string,
  email: string,
  input: { depotName: string },
): Promise<DepotRecord> {
  if (await isSuperAdmin(uid)) throw new Error("FORBIDDEN");
  const existing = await getDb().collection("adminUsers").doc(uid).get();
  const existingDepotId = existing.data()?.depotId ? String(existing.data()?.depotId) : "";
  if (existing.exists && existing.data()?.role === "depot_admin" && existingDepotId) {
    return getDepot(existingDepotId);
  }
  const depotName = input.depotName.trim();
  if (!depotName) throw new Error("DEPOT_NOT_FOUND");
  const officialEmail = email.trim().toLowerCase();
  let created: DepotRecord | null = null;
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    try {
      created = await createDepot({
        depotName,
        depotCode: randomDepotCode(),
        state: "",
        district: "",
        mandal: "",
        address: "",
        contactPerson: depotName,
        contactNumber: "",
        officialEmail,
        status: "active",
      });
    } catch (err) {
      if (!(err instanceof Error) || err.message !== "DEPOT_CODE_TAKEN") throw err;
    }
  }
  if (!created) throw new Error("DEPOT_CODE_TAKEN");
  const now = new Date();
  await getDb().collection("adminUsers").doc(uid).set({
    role: "depot_admin",
    depotId: created.id,
    name: depotName,
    email: officialEmail,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await depots().doc(created.id).set({ adminUid: uid, updatedAt: now }, { merge: true });
  return getDepot(created.id);
}

export async function createDepot(input: DepotInput): Promise<DepotRecord> {
  const depotCode = normalizeCode(input.depotCode);
  await assertCodeAvailable(depotCode);
  const now = new Date();
  const ref = depots().doc();
  await ref.set({
    depotName: input.depotName.trim(),
    depotCode,
    state: input.state.trim(),
    district: input.district.trim(),
    mandal: input.mandal.trim(),
    address: input.address.trim(),
    contactPerson: input.contactPerson.trim(),
    contactNumber: input.contactNumber.trim(),
    officialEmail: input.officialEmail.trim().toLowerCase(),
    status: input.status === "inactive" ? "inactive" : "active",
    createdAt: now,
    updatedAt: now,
  });
  return getDepot(ref.id);
}

export async function updateDepot(depotId: string, input: DepotInput): Promise<DepotRecord> {
  const snap = await depots().doc(depotId).get();
  if (!snap.exists) throw new Error("DEPOT_NOT_FOUND");
  const depotCode = normalizeCode(input.depotCode);
  await assertCodeAvailable(depotCode, depotId);
  await depots().doc(depotId).set(
    {
      depotName: input.depotName.trim(),
      depotCode,
      state: input.state.trim(),
      district: input.district.trim(),
      mandal: input.mandal.trim(),
      address: input.address.trim(),
      contactPerson: input.contactPerson.trim(),
      contactNumber: input.contactNumber.trim(),
      officialEmail: input.officialEmail.trim().toLowerCase(),
      status: input.status === "inactive" ? "inactive" : "active",
      updatedAt: new Date(),
    },
    { merge: true },
  );
  if (input.status) await syncAdminDisabled(depotId);
  return getDepot(depotId);
}

export async function setDepotStatus(depotId: string, status: "active" | "inactive"): Promise<DepotRecord> {
  const snap = await depots().doc(depotId).get();
  if (!snap.exists) throw new Error("DEPOT_NOT_FOUND");
  await depots().doc(depotId).set({ status, updatedAt: new Date() }, { merge: true });
  await syncAdminDisabled(depotId);
  return getDepot(depotId);
}

async function syncAdminDisabled(depotId: string): Promise<void> {
  const depot = await depots().doc(depotId).get();
  const adminUid = depot.data()?.adminUid ? String(depot.data()?.adminUid) : "";
  if (!adminUid) return;
  const profile = await adminProfile(adminUid);
  const disabled = depot.data()?.status === "inactive" || profile.status === "inactive";
  await getAuthAdmin().setDisabled(adminUid, disabled);
}

export async function deleteDepot(depotId: string): Promise<void> {
  const snap = await depots().doc(depotId).get();
  if (!snap.exists) throw new Error("DEPOT_NOT_FOUND");
  const assigned = await shops().where("depotId", "==", depotId).limit(1).get();
  if (!assigned.empty) throw new Error("DEPOT_HAS_SHOPS");
  if (snap.data()?.adminUid) throw new Error("DEPOT_HAS_ADMIN");
  await depots().doc(depotId).delete();
}

export async function assignShops(depotId: string, shopIds: string[]): Promise<{ assigned: string[] }> {
  const unique = [...new Set(shopIds.map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) throw new Error("SHOP_NOT_FOUND");
  const db = getDb();
  await db.runTransaction(async (tx) => {
    const depotSnap = await tx.get(depots().doc(depotId));
    if (!depotSnap.exists) throw new Error("DEPOT_NOT_FOUND");
    if (depotSnap.data()?.status === "inactive") throw new Error("DEPOT_INACTIVE");
    for (const shopId of unique) {
      const ref = shops().doc(shopId);
      const shopSnap = await tx.get(ref);
      if (!shopSnap.exists) throw new Error("SHOP_NOT_FOUND");
      tx.update(ref, { depotId, updatedAt: new Date() });
    }
  });
  return { assigned: unique };
}

export async function shopsForDepot(depotId: string): Promise<ShopDoc[]> {
  const snap = await shops().where("depotId", "==", depotId).get();
  return snap.docs.map((doc) => toShop(doc.id, doc.data()));
}

export async function getShopInDepot(depotId: string, shopId: string): Promise<ShopDoc> {
  const snap = await shops().doc(shopId).get();
  if (!snap.exists) throw new Error("SHOP_NOT_FOUND");
  const shop = toShop(snap.id, snap.data()!);
  if (shop.depotId !== depotId) throw new Error("SHOP_NOT_FOUND");
  return shop;
}

export async function createDepotAdmin(
  depotId: string,
  input: { name: string; email: string; password?: string },
): Promise<{ uid: string; email: string; resetLink: string }> {
  const depot = await depots().doc(depotId).get();
  if (!depot.exists) throw new Error("DEPOT_NOT_FOUND");
  if (depot.data()?.adminUid) throw new Error("DEPOT_ADMIN_EXISTS");
  const email = input.email.trim().toLowerCase();
  const created = await getAuthAdmin().createUser({
    email,
    displayName: input.name.trim(),
    password: input.password,
  });
  const now = new Date();
  await getDb().collection("adminUsers").doc(created.uid).set({
    role: "depot_admin",
    depotId,
    name: input.name.trim(),
    email,
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await depots().doc(depotId).set({ adminUid: created.uid, updatedAt: now }, { merge: true });
  const resetLink = await getAuthAdmin().resetLink(email);
  return { uid: created.uid, email, resetLink };
}

export async function removeDepotAdmin(depotId: string): Promise<void> {
  const snap = await depots().doc(depotId).get();
  if (!snap.exists) throw new Error("DEPOT_NOT_FOUND");
  const adminUid = snap.data()?.adminUid ? String(snap.data()?.adminUid) : "";
  if (!adminUid) return;
  await getDb()
    .collection("adminUsers")
    .doc(adminUid)
    .set({ status: "inactive", depotId: null, updatedAt: new Date() }, { merge: true });
  await getAuthAdmin().setDisabled(adminUid, true);
  await depots().doc(depotId).set({ adminUid: null, updatedAt: new Date() }, { merge: true });
}

export async function resetDepotAdmin(depotId: string): Promise<{ email: string; resetLink: string }> {
  const depot = await getDepot(depotId);
  if (!depot.adminUid || !depot.adminEmail) throw new Error("DEPOT_ADMIN_MISSING");
  const resetLink = await getAuthAdmin().resetLink(depot.adminEmail);
  return { email: depot.adminEmail, resetLink };
}

export async function setDepotAdminStatus(
  uid: string,
  status: "active" | "inactive",
): Promise<{ uid: string; status: "active" | "inactive" }> {
  const ref = getDb().collection("adminUsers").doc(uid);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.role !== "depot_admin") throw new Error("DEPOT_ADMIN_MISSING");
  await ref.set({ status, updatedAt: new Date() }, { merge: true });
  const depotId = String(snap.data()?.depotId ?? "");
  if (depotId) await syncAdminDisabled(depotId);
  else await getAuthAdmin().setDisabled(uid, status === "inactive");
  return { uid, status };
}

export async function listDepotAdmins(): Promise<
  Array<{ uid: string; name: string; email: string; depotId: string; status: string }>
> {
  const snap = await getDb().collection("adminUsers").where("role", "==", "depot_admin").limit(200).get();
  return snap.docs.map((doc) => ({
    uid: doc.id,
    name: String(doc.data().name ?? ""),
    email: String(doc.data().email ?? ""),
    depotId: String(doc.data().depotId ?? ""),
    status: doc.data().status === "inactive" ? "inactive" : "active",
  }));
}
