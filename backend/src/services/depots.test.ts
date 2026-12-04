import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeFirestore } from "../test/fakeFirestore.js";

const h = vi.hoisted(() => ({ db: undefined as FakeFirestore | undefined, disabled: [] as string[] }));

vi.mock("../config/firestore.js", () => ({
  getDb: () => h.db,
  toDate: (value: unknown) => (value instanceof Date ? value : new Date(0)),
  dayKey: (value: Date) => new Date(value).toISOString().slice(0, 10),
}));

vi.mock("../config/authAdmin.js", () => ({
  getAuthAdmin: () => ({
    createUser: async ({ email }: { email: string }) => ({ uid: `uid-${email}` }),
    setDisabled: async (uid: string) => {
      h.disabled.push(uid);
    },
    resetLink: async (email: string) => `https://reset.example/${encodeURIComponent(email)}`,
  }),
}));

import { resolveAccess, requireDepotAdmin } from "./depotAccess.js";
import {
  assignShops,
  createDepot,
  createDepotAdmin,
  deleteDepot,
  registerDepotAccount,
  setDepotAdminStatus,
  shopsForDepot,
} from "./depots.js";
import { getShopInDepot } from "./depots.js";

const depotInput = {
  depotName: "Depot A",
  depotCode: "DEP-A",
  state: "Telangana",
  district: "Hyderabad",
  mandal: "Charminar",
  address: "Depot road",
  contactPerson: "Anita",
  contactNumber: "9000000000",
  officialEmail: "depot-a@example.com",
};

async function seedShop(id: string, name: string) {
  await h.db!.collection("shops").doc(id).set({
    ownerUid: `owner-${id}`,
    ownerEmail: `${id}@shop.test`,
    shopName: name,
    shopCategory: "Wines",
    status: "active",
    address: "Shop lane",
    phone: "9111111111",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

beforeEach(() => {
  h.db = new FakeFirestore();
  h.disabled = [];
});

describe("depot management", () => {
  it("assigns only the selected shops and hides the other depot", async () => {
    const depotA = await createDepot(depotInput);
    const depotB = await createDepot({ ...depotInput, depotName: "Depot B", depotCode: "DEP-B", officialEmail: "b@example.com" });
    for (const [id, name] of [
      ["s1", "Shop 001"],
      ["s2", "Shop 002"],
      ["s3", "Shop 003"],
      ["s4", "Shop 004"],
      ["s5", "Shop 005"],
      ["s6", "Shop 006"],
    ] as const) {
      await seedShop(id, name);
    }

    await assignShops(depotA.id, ["s1", "s2", "s3", "s4", "s5"]);
    await assignShops(depotB.id, ["s6"]);
    const admin = await createDepotAdmin(depotA.id, { name: "Depot Admin", email: "admin-a@example.com" });

    const visible = await shopsForDepot(depotA.id);
    expect(visible.map((shop) => shop.shopName).sort()).toEqual([
      "Shop 001",
      "Shop 002",
      "Shop 003",
      "Shop 004",
      "Shop 005",
    ]);
    await expect(getShopInDepot(depotA.id, "s6")).rejects.toThrow("SHOP_NOT_FOUND");

    const access = await resolveAccess(admin.uid);
    expect(access.role).toBe("depot_admin");
    expect(access.depotId).toBe(depotA.id);
    expect(await requireDepotAdmin(admin.uid)).toMatchObject({ depotId: depotA.id });
    expect(admin.resetLink).toContain("admin-a%40example.com");
  });

  it("moves a shop from depot A to depot B", async () => {
    const depotA = await createDepot(depotInput);
    const depotB = await createDepot({ ...depotInput, depotName: "Depot B", depotCode: "DEP-B", officialEmail: "b@example.com" });
    await seedShop("s1", "Shop 001");
    await assignShops(depotA.id, ["s1"]);
    await assignShops(depotB.id, ["s1"]);
    expect(await shopsForDepot(depotA.id)).toHaveLength(0);
    expect((await shopsForDepot(depotB.id)).map((shop) => shop.id)).toEqual(["s1"]);
  });

  it("rejects a deactivated depot admin and a shop owner", async () => {
    const depot = await createDepot(depotInput);
    const admin = await createDepotAdmin(depot.id, { name: "Depot Admin", email: "admin-a@example.com" });
    await setDepotAdminStatus(admin.uid, "inactive");
    await expect(requireDepotAdmin(admin.uid)).rejects.toThrow("ACCOUNT_DISABLED");
    expect(h.disabled).toContain(admin.uid);
    await expect(resolveAccess("shop-owner")).resolves.toMatchObject({ role: "shop_owner" });
  });

  it("creates a depot for a self-registered account", async () => {
    const depot = await registerDepotAccount("new-admin", "new@example.com", { depotName: "North Depot" });
    expect(depot.depotName).toBe("North Depot");
    expect(depot.officialEmail).toBe("new@example.com");
    const access = await resolveAccess("new-admin");
    expect(access).toMatchObject({ role: "depot_admin", status: "active", depotId: depot.id, depotName: "North Depot" });
    const again = await registerDepotAccount("new-admin", "new@example.com", { depotName: "North Depot" });
    expect(again.id).toBe(depot.id);
  });

  it("refuses to delete a depot that still has shops", async () => {
    const depot = await createDepot(depotInput);
    await seedShop("s1", "Shop 001");
    await assignShops(depot.id, ["s1"]);
    await expect(deleteDepot(depot.id)).rejects.toThrow("DEPOT_HAS_SHOPS");
  });
});
