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
  createdAt: Date;
  updatedAt: Date;
};

export type ProductDoc = {
  id: string;
  name: string;
  category: string;
  quantity: number;
  price: number;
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
