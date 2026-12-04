import { getDb } from "../config/firestore.js";
import { isSuperAdmin } from "./admin.js";

export type AccessProfile = {
  role: "superadmin" | "depot_admin" | "shop_owner";
  status: "active" | "inactive";
  depotId?: string;
  depotName?: string;
  name?: string;
  email?: string;
};

export async function resolveAccess(uid: string): Promise<AccessProfile> {
  if (await isSuperAdmin(uid)) {
    return { role: "superadmin", status: "active" };
  }

  const snap = await getDb().collection("adminUsers").doc(uid).get();
  const data = snap.data();
  if (!snap.exists || data?.role !== "depot_admin") {
    return { role: "shop_owner", status: "active" };
  }

  const depotId = String(data.depotId ?? "");
  const profile: AccessProfile = {
    role: "depot_admin",
    status: "active",
    depotId,
    name: data.name ? String(data.name) : undefined,
    email: data.email ? String(data.email) : undefined,
  };

  if (data.status === "inactive" || !depotId) {
    return { ...profile, status: "inactive" };
  }

  const depot = await getDb().collection("depots").doc(depotId).get();
  if (!depot.exists || depot.data()?.status === "inactive") {
    return { ...profile, status: "inactive" };
  }

  return {
    ...profile,
    depotName: depot.data()?.depotName ? String(depot.data()?.depotName) : undefined,
  };
}

export async function requireDepotAdmin(uid: string): Promise<AccessProfile> {
  const access = await resolveAccess(uid);
  if (access.role !== "depot_admin" || access.status !== "active" || !access.depotId) {
    throw new Error(access.role === "depot_admin" ? "ACCOUNT_DISABLED" : "FORBIDDEN");
  }
  return access;
}
