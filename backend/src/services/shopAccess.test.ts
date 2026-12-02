import { describe, expect, it } from "vitest";
import { shopPublicId } from "./shopAccess.js";
import type { ShopDoc } from "../types/domain.js";

describe("shopPublicId", () => {
  it("uses the Firestore shop document id", () => {
    const shop: ShopDoc = {
      id: "abc123firestore",
      ownerUid: "uid",
      ownerEmail: "a@b.com",
      shopName: "Test",
      shopCategory: "Wines",
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    expect(shopPublicId(shop)).toBe("abc123firestore");
  });
});
