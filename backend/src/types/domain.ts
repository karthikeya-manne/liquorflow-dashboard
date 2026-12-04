export type ShopDoc = {
  id: string;
  ownerUid: string;
  ownerEmail: string;
  shopName: string;
  shopCategory: string;
  status: "active" | "inactive";
  phone?: string;
  address?: string;
  subscriptionPlan?: string;
  depotId?: string;
  createdAt: Date;
  updatedAt: Date;
};

export type ProductDoc = {
  id: string;
  name: string;
  category: string;
  quantity: number;
  price: number;
  barcode?: string;
  unit?: string;
  unitsPerScan?: number;
  productStatus?: "active" | "inactive";
  createdAt: Date;
  updatedAt: Date;
};

export type InvoiceItem = {
  invoiceName?: string;
  inventoryName: string;
  qty: number;
  bottles?: number;
  packQty: number;
  sizeMl?: number;
};

export type ApiProduct = {
  id: string;
  name: string;
  category: string;
  quantity: number;
  price: number;
  barcode?: string;
  unit?: string;
  unitsPerScan?: number;
  productStatus?: "active" | "inactive";
};

export type ApiSale = {
  id: string;
  productName: string;
  category: string;
  quantity: number;
  price: number;
  profit?: number;
  paymentMethod?: string;
  soldAt: string;
};
