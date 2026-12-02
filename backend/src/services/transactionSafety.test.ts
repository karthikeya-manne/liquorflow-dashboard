import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeFirestore,
  INCREMENT,
  SERVER_TIMESTAMP,
} from "../test/fakeFirestore.js";
import type { ShopDoc } from "../types/domain.js";

const h = vi.hoisted(() => ({ db: undefined as FakeFirestore | undefined }));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    increment: (n: number) => ({ [INCREMENT]: n }),
    serverTimestamp: () => ({ [SERVER_TIMESTAMP]: true }),
  },
}));

vi.mock("../config/firestore.js", () => ({
  getDb: () => h.db,
  toDate: (value: unknown) =>
    value instanceof Date ? value : new Date(typeof value === "string" ? value : 0),
  dayKey: (value: Date) => new Date(value).toISOString().slice(0, 10),
}));

import { createMorningStockSales, createSalesFromItems } from "./sales.js";
import {
  adjustProductQuantities,
  listProducts,
} from "./products.js";
import { deleteInvoice, importInvoice } from "./invoices.js";

const shop = {
  id: "shop-1",
  ownerUid: "owner-1",
  ownerEmail: "owner@example.com",
  shopName: "Test Shop",
  shopCategory: "Wines",
  status: "active",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
} as ShopDoc;

function db(): FakeFirestore {
  if (!h.db) throw new Error("FakeFirestore not initialized");
  return h.db;
}

function seedProduct(id: string, name: string, quantity: number, price = 100): void {
  db().collection("shops").doc(shop.id).collection("products").doc(id).set({
    name,
    category: "Whisky",
    quantity,
    price,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  });
}

async function quantityOf(id: string): Promise<number> {
  const products = await listProducts(shop);
  return products.find((product) => product.id === id)?.quantity ?? -1;
}

beforeEach(() => {
  h.db = new FakeFirestore();
  seedProduct("p1", "Product A", 10);
  seedProduct("p2", "Product B", 5, 200);
});

describe("sale transactions", () => {
  it("decrements stock once for a retried clientRequestId", async () => {
    const input = {
      items: [{ productId: "p1", quantity: 2 }],
      paymentMethod: "Cash",
      clientRequestId: "pos-checkout-0001",
    };

    const first = await createSalesFromItems(shop, input);
    const second = await createSalesFromItems(shop, input);

    expect(first).toHaveLength(1);
    expect(second.map((sale) => sale.id)).toEqual(first.map((sale) => sale.id));
    expect(await quantityOf("p1")).toBe(8);
    expect(db().list(`shops/${shop.id}/sales`)).toHaveLength(1);
  });

  it("rejects overselling without writing stock movements", async () => {
    await expect(
      createSalesFromItems(shop, { items: [{ productId: "p2", quantity: 6 }] }),
    ).rejects.toThrow("INSUFFICIENT_STOCK");
    expect(await quantityOf("p2")).toBe(5);
    expect(db().list(`shops/${shop.id}/stockMovements`)).toHaveLength(0);
  });
});

describe("refill transactions", () => {
  it("rolls back every item when one product is missing", async () => {
    await expect(
      adjustProductQuantities(shop, [
        { productId: "p1", delta: 3 },
        { productId: "missing", delta: 2 },
      ]),
    ).rejects.toThrow("SHOP_NOT_FOUND");
    expect(await quantityOf("p1")).toBe(10);
  });

  it("applies a valid batch in one pass", async () => {
    await adjustProductQuantities(shop, [
      { productId: "p1", delta: 3 },
      { productId: "p2", delta: 2 },
    ], "owner-1");
    expect(await quantityOf("p1")).toBe(13);
    expect(await quantityOf("p2")).toBe(7);
    expect(db().list(`shops/${shop.id}/stockMovements`)).toHaveLength(2);
  });
});

describe("invoice transactions", () => {
  const items = [
    {
      invoiceName: "PRODUCT A",
      inventoryName: "Product A",
      qty: 2,
      packQty: 5,
      bottles: 0,
      sizeMl: 750,
    },
  ];

  it("rejects a duplicate invoice inside the transaction", async () => {
    await importInvoice(shop, { invoiceNumber: "ICDC12345", items });
    await expect(
      importInvoice(shop, { invoiceNumber: "ICDC12345", items }),
    ).rejects.toThrow("INVOICE_ALREADY_PROCESSED");
    expect(await quantityOf("p1")).toBe(20);
  });

  it("refuses deletion when the imported stock has already been sold", async () => {
    await importInvoice(shop, { invoiceNumber: "ICDC99999", items });
    await createSalesFromItems(shop, {
      items: [{ productId: "p1", quantity: 15 }],
    });
    const invoice = db().list(`shops/${shop.id}/invoiceHistory`)[0];
    await expect(deleteInvoice(shop, invoice.id)).rejects.toThrow(
      "INVOICE_STOCK_UNAVAILABLE",
    );
    expect(await quantityOf("p1")).toBe(5);
  });
});

describe("morning stock transactions", () => {
  it("sets absolute quantities using the transaction snapshot", async () => {
    await createMorningStockSales(shop, [
      { productId: "p1", closingQuantity: 9, soldQuantity: 1 },
    ]);
    expect(await quantityOf("p1")).toBe(9);
    expect(db().list(`shops/${shop.id}/stockMovements`)).toHaveLength(1);
  });
});
