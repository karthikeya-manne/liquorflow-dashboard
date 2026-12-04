import type { ApiProduct, ProductDoc } from "../types/domain.js";

export function toApiProduct(product: ProductDoc): ApiProduct {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    quantity: product.quantity,
    price: product.price,
    barcode: product.barcode,
    unit: product.unit,
    unitsPerScan: product.unitsPerScan,
    productStatus: product.productStatus,
  };
}
