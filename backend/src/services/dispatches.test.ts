import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeFirestore } from "../test/fakeFirestore.js";
import type { ShopDoc } from "../types/domain.js";

const h = vi.hoisted(() => ({ db: undefined as FakeFirestore | undefined }));

vi.mock("../config/firestore.js", () => ({
  getDb: () => h.db,
  toDate: (value: unknown) => (value instanceof Date ? value : new Date(typeof value === "string" ? value : 0)),
  dayKey: (value: Date) => new Date(value).toISOString().slice(0, 10),
}));

import { createDepot } from "./depots.js";
import {
  acceptDispatch,
  applyInvoiceToDispatch,
  confirmDispatch,
  createDispatch,
  scanDispatch,
  scanReceiptCarton,
  submitCartonReceipt,
  submitDispatchInvoice,
} from "./dispatches.js";
import { adjustProductQuantities, updateProduct } from "./products.js";
import { updateShop } from "./shops.js";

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

function shopDoc(id: string, depotId?: string): ShopDoc {
  return {
    id,
    ownerUid: "owner-1",
    ownerEmail: "shop@example.com",
    shopName: "Lucky",
    shopCategory: "Wines",
    status: "active",
    depotId,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

beforeEach(() => {
  h.db = new FakeFirestore();
});

async function seedAssignedShop() {
  const depot = await createDepot(depotInput);
  const other = await createDepot({ ...depotInput, depotName: "Depot B", depotCode: "DEP-B", officialEmail: "b@example.com" });
  await h.db!.collection("shops").doc("shop-1").set({
    ...shopDoc("shop-1", depot.id),
  });
  await h.db!.collection("shops").doc("shop-1").collection("products").doc("p1").set({
    name: "Teachers",
    category: "Whisky",
    quantity: 4,
    price: 100,
    barcode: "8901",
    unit: "Bottles",
    unitsPerScan: 1,
    productStatus: "active",
  });
  await h.db!.collection("shops").doc("shop-1").collection("products").doc("carton").set({
    name: "Teachers carton",
    category: "Whisky",
    quantity: 0,
    price: 1000,
    barcode: "8902",
    unit: "Carton",
    unitsPerScan: 12,
    productStatus: "active",
  });
  await h.db!.collection("shops").doc("shop-1").collection("products").doc("off").set({
    name: "Old stock",
    category: "Whisky",
    quantity: 1,
    price: 10,
    barcode: "8903",
    productStatus: "inactive",
  });
  return { depot, other, shop: shopDoc("shop-1", depot.id) };
}

describe("depot shop link", () => {
  it("keeps the depot link when the shop profile is edited", async () => {
    const { depot, shop } = await seedAssignedShop();
    await updateShop(shop, { shopName: "Lucky Wines" });
    expect(h.db!.read("shops/shop-1")?.depotId).toBe(depot.id);
    expect(h.db!.read("shops/shop-1")?.shopName).toBe("Lucky Wines");
  });

  it("refuses a shop that belongs to another depot", async () => {
    const { other } = await seedAssignedShop();
    await expect(createDispatch(other.id, "shop-1", "admin")).rejects.toThrow("SHOP_NOT_FOUND");
  });
});

describe("barcode dispatch", () => {
  it("adds one scan, rejects the same scan, and counts a carton as twelve", async () => {
    const { depot, shop } = await seedAssignedShop();
    const draft = await createDispatch(depot.id, shop.id, "admin");
    const first = await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-001", clientScanId: "scan-1" }, "admin");
    expect(first.outcome).toBe("added");
    expect(first.dispatch.items[0]?.normalizedQuantity).toBe(1);
    const again = await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-001", clientScanId: "scan-1" }, "admin");
    expect(again.outcome).toBe("duplicate");
    expect(again.dispatch.items[0]?.normalizedQuantity).toBe(1);
    const second = await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-002", clientScanId: "scan-2" }, "admin");
    expect(second.dispatch.items[0]?.normalizedQuantity).toBe(2);
    const repeatCarton = await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-002", clientScanId: "scan-2b" }, "admin");
    expect(repeatCarton.outcome).toBe("duplicate");
    const carton = await scanDispatch(depot.id, draft.id, { barcode: "8902#BOX-1", clientScanId: "scan-3" }, "admin");
    expect(carton.dispatch.items.find((item) => item.productId === "carton")?.normalizedQuantity).toBe(12);
    expect((await scanDispatch(depot.id, draft.id, { barcode: "8901", clientScanId: "scan-plain" }, "admin")).outcome).toBe("not-carton");
    expect((await scanDispatch(depot.id, draft.id, { barcode: "missing#X", clientScanId: "scan-4" }, "admin")).outcome).toBe("unknown");
    expect((await scanDispatch(depot.id, draft.id, { barcode: "8903#OFF", clientScanId: "scan-5" }, "admin")).outcome).toBe("inactive");

    const confirmed = await confirmDispatch(depot.id, draft.id, "admin");
    expect(confirmed.status).toBe("confirmed");
    await expect(
      scanDispatch(depot.id, draft.id, { barcode: "8901", clientScanId: "scan-6" }, "admin"),
    ).rejects.toThrow("DISPATCH_LOCKED");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(4);
  });

  it("adds the invoice products once for that invoice barcode", async () => {
    const { depot, shop } = await seedAssignedShop();
    const draft = await createDispatch(depot.id, shop.id, "admin");
    const applied = await applyInvoiceToDispatch(
      depot.id,
      draft.id,
      { invoiceBarcode: "ICDC100", lines: [{ productId: "p1", quantity: 10 }, { productId: "missing", quantity: 2 }] },
      "admin",
    );
    expect(applied.outcome).toBe("added");
    expect(applied.dispatch.items.find((item) => item.productId === "p1")?.normalizedQuantity).toBe(10);
    expect(applied.skipped).toEqual(["missing"]);
    const again = await applyInvoiceToDispatch(
      depot.id,
      draft.id,
      { invoiceBarcode: "icdc100", lines: [{ productId: "p1", quantity: 10 }] },
      "admin",
    );
    expect(again.outcome).toBe("duplicate");
    expect(again.dispatch.items.find((item) => item.productId === "p1")?.normalizedQuantity).toBe(10);
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(4);
  });

  it("verifies matching carton ids and rejects a missing or unexpected carton", async () => {
    const { depot, shop } = await seedAssignedShop();
    const draft = await createDispatch(depot.id, shop.id, "admin");
    await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-001", clientScanId: "d1" }, "admin");
    await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-002", clientScanId: "d2" }, "admin");
    await scanDispatch(depot.id, draft.id, { barcode: "8901#CARTON-003", clientScanId: "d3" }, "admin");
    await confirmDispatch(depot.id, draft.id, "admin");

    await scanReceiptCarton(shop, draft.id, { barcode: "8901#CARTON-001", clientScanId: "s1" }, "owner-1");
    await scanReceiptCarton(shop, draft.id, { barcode: "8901#CARTON-002", clientScanId: "s2" }, "owner-1");
    await scanReceiptCarton(shop, draft.id, { barcode: "8901#CARTON-006", clientScanId: "s3" }, "owner-1");
    const mismatch = await submitCartonReceipt(shop, draft.id, "owner-1");
    expect(mismatch.verificationStatus).toBe("mismatch");
    expect(mismatch.missingCartonCount).toBe(1);
    expect(mismatch.unexpectedCartonCount).toBe(1);
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(4);

    const second = await createDispatch(depot.id, shop.id, "admin");
    await scanDispatch(depot.id, second.id, { barcode: "8901#CARTON-010", clientScanId: "d4" }, "admin");
    await confirmDispatch(depot.id, second.id, "admin");
    const stolen = await scanReceiptCarton(shop, second.id, { barcode: "8901#CARTON-001", clientScanId: "s4" }, "owner-1");
    expect(stolen.outcome).toBe("unauthorized");
    await scanReceiptCarton(shop, second.id, { barcode: "8901#CARTON-010", clientScanId: "s5" }, "owner-1");
    const verified = await submitCartonReceipt(shop, second.id, "owner-1");
    expect(verified.status).toBe("mismatch");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(4);

    const third = await createDispatch(depot.id, shop.id, "admin");
    await scanDispatch(depot.id, third.id, { barcode: "8901#CARTON-020", clientScanId: "d5" }, "admin");
    await confirmDispatch(depot.id, third.id, "admin");
    await scanReceiptCarton(shop, third.id, { barcode: "8901#CARTON-020", clientScanId: "s6" }, "owner-1");
    const accepted = await submitCartonReceipt(shop, third.id, "owner-1");
    expect(accepted.status).toBe("accepted");
    expect(accepted.verificationStatus).toBe("verified");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(5);
    await expect(submitCartonReceipt(shop, third.id, "owner-1")).rejects.toThrow("DISPATCH_ACCEPTED");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(5);
  });
});

describe("invoice match and stock lock", () => {
  it("adds stock once when the invoice matches and blocks every other increase", async () => {
    const { depot, shop } = await seedAssignedShop();
    const draft = await createDispatch(depot.id, shop.id, "admin");
    await applyInvoiceToDispatch(
      depot.id,
      draft.id,
      { invoiceBarcode: "ICDC1", lines: [{ productId: "p1", quantity: 1 }] },
      "admin",
    );
    await confirmDispatch(depot.id, draft.id, "admin");

    const mismatch = await submitDispatchInvoice(shop, draft.id, [{ productId: "p1", quantity: 2 }]);
    expect(mismatch.status).toBe("mismatch");
    expect(mismatch.comparison[0]?.difference).toBe(1);
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(4);
    expect(h.db!.list(`depots/${depot.id}/notifications`)).toHaveLength(1);
    expect(mismatch.alertEmails).toMatchObject({ depot: "depot-a@example.com", shop: "shop@example.com" });

    const matched = await submitDispatchInvoice(shop, draft.id, [{ productId: "p1", quantity: 1 }]);
    expect(matched.status).toBe("matched");
    const accepted = await acceptDispatch(shop, draft.id, "owner-1");
    expect(accepted.status).toBe("accepted");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(5);
    expect(h.db!.list("shops/shop-1/stockMovements")[0]?.data.reason).toBe("depot-dispatch");
    await expect(acceptDispatch(shop, draft.id, "owner-1")).rejects.toThrow("DISPATCH_ACCEPTED");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(5);

    await expect(
      adjustProductQuantities(shop, [{ productId: "p1", delta: 1 }]),
    ).rejects.toThrow("STOCK_INCREASE_BLOCKED");
    await expect(
      updateProduct(shop, "p1", { quantity: 9 }),
    ).rejects.toThrow("STOCK_INCREASE_BLOCKED");
    expect(h.db!.read("shops/shop-1/products/p1")?.quantity).toBe(5);
  });
});
