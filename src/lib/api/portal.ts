import { apiFetch } from "./client";

export type SessionProfile = {
  role: "superadmin" | "depot_admin" | "shop_owner";
  status: "active" | "inactive";
  depotId?: string;
  depotName?: string;
  name?: string;
  email?: string;
};

export type Depot = {
  id: string;
  depotName: string;
  depotCode: string;
  state: string;
  district: string;
  mandal: string;
  address: string;
  contactPerson: string;
  contactNumber: string;
  officialEmail: string;
  status: "active" | "inactive";
  adminUid?: string;
  adminEmail?: string;
  adminName?: string;
  shopCount: number;
  createdAt: string;
  updatedAt: string;
};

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

export type PortalShop = {
  id: string;
  shopName: string;
  ownerEmail: string;
  phone?: string;
  address?: string;
  status: "active" | "inactive";
  depotId?: string;
  shopCategory?: string;
  lastSubmission?: string;
  submissionStatus?: "submitted" | "pending";
};

export type DepotNotification = {
  id: string;
  type: string;
  shopId?: string;
  shopName?: string;
  message: string;
  createdAt: string;
  read: boolean;
};

export function getMe(): Promise<SessionProfile> {
  return apiFetch<SessionProfile>("/api/me");
}

export function registerDepotAccount(depotName: string) {
  return apiFetch<Depot>("/api/depot/register", {
    method: "POST",
    body: JSON.stringify({ depotName }),
  });
}

export function homePath(profile: SessionProfile): "/government" | "/depot" | "/dashboard" | "/select-shop" {
  if (profile.role === "superadmin") return "/government";
  if (profile.role === "depot_admin") return "/depot";
  return typeof window !== "undefined" && localStorage.getItem("selectedShopId") ? "/dashboard" : "/select-shop";
}

export function listGovernmentDepots() {
  return apiFetch<{ depots: Depot[] }>("/api/admin/depots");
}

export function createGovernmentDepot(input: DepotInput) {
  return apiFetch<Depot>("/api/admin/depots", { method: "POST", body: JSON.stringify(input) });
}

export function updateGovernmentDepot(depotId: string, input: DepotInput) {
  return apiFetch<Depot>(`/api/admin/depots/${depotId}`, { method: "PATCH", body: JSON.stringify(input) });
}

export function setGovernmentDepotStatus(depotId: string, status: "active" | "inactive") {
  return apiFetch<Depot>(`/api/admin/depots/${depotId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function deleteGovernmentDepot(depotId: string) {
  return apiFetch<void>(`/api/admin/depots/${depotId}`, { method: "DELETE" });
}

export function getGovernmentDepot(depotId: string) {
  return apiFetch<{ depot: Depot; shops: PortalShop[] }>(`/api/admin/depots/${depotId}`);
}

export function assignDepotShops(depotId: string, shopIds: string[]) {
  return apiFetch<{ assigned: string[] }>(`/api/admin/depots/${depotId}/shops`, {
    method: "POST",
    body: JSON.stringify({ shopIds }),
  });
}

export function createDepotAdminAccount(depotId: string, input: { name: string; email: string }) {
  return apiFetch<{ uid: string; email: string; resetLink: string }>(`/api/admin/depots/${depotId}/admin`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function resetDepotAdminAccount(depotId: string) {
  return apiFetch<{ email: string; resetLink: string }>(`/api/admin/depots/${depotId}/admin/reset`, {
    method: "POST",
  });
}

export function removeDepotAdminAccount(depotId: string) {
  return apiFetch<void>(`/api/admin/depots/${depotId}/admin`, { method: "DELETE" });
}

export function listGovernmentShops() {
  return apiFetch<{ shops: PortalShop[] }>("/api/admin/shops");
}

export function setGovernmentShopStatus(shopId: string, status: "active" | "inactive") {
  return apiFetch<{ id: string; status: string }>(`/api/admin/shops/${shopId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function listGovernmentUsers() {
  return apiFetch<{ users: Array<{ uid: string; name: string; email: string; depotId: string; status: string }> }>(
    "/api/admin/users",
  );
}

export function setGovernmentUserStatus(uid: string, status: "active" | "inactive") {
  return apiFetch<{ uid: string; status: string }>(`/api/admin/users/${uid}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function getDepotDashboard() {
  return apiFetch<{
    totalShops: number;
    activeShops: number;
    inactiveShops: number;
    submittedShops: number;
    pendingShops: number;
    discrepancyShops: number;
    reportingStatus: string;
    recent: DepotNotification[];
  }>("/api/depot/dashboard");
}

export function listDepotShops(date?: string) {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiFetch<{ shops: PortalShop[] }>(`/api/depot/shops${query}`);
}

export function getDepotShop(shopId: string) {
  return apiFetch<{
    shop: PortalShop;
    products: Array<{ id: string; name: string; category: string; quantity: number; price: number }>;
    sales: Array<{ id: string; productName: string; quantity: number; price: number; soldAt: string; paymentMethod?: string }>;
    invoices: Array<{ id: string; invoiceNumber?: string; uploadedAt?: string }>;
  }>(`/api/depot/shops/${shopId}`);
}

export function listDepotRecords(filters: { shopId?: string; date?: string }) {
  const params = new URLSearchParams();
  if (filters.shopId) params.set("shopId", filters.shopId);
  if (filters.date) params.set("date", filters.date);
  const query = params.toString();
  return apiFetch<{
    records: Array<{
      id: string;
      shopId: string;
      shopName: string;
      productName: string;
      quantity: number;
      price: number;
      soldAt: string;
      paymentMethod?: string;
      day: string;
    }>;
  }>(`/api/depot/records${query ? `?${query}` : ""}`);
}

export function listDepotStock(shopId?: string) {
  const query = shopId ? `?shopId=${encodeURIComponent(shopId)}` : "";
  return apiFetch<{
    lines: Array<Record<string, string | number | boolean | undefined>>;
  }>(`/api/depot/stock${query}`);
}

export function getDepotReports(filters: { from?: string; to?: string; shopId?: string }) {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.shopId) params.set("shopId", filters.shopId);
  const query = params.toString();
  return apiFetch<{
    from: string;
    to: string;
    rows: Array<{
      shopId: string;
      shopName: string;
      status: string;
      submittedDays: number;
      revenue: number;
      saleCount: number;
      stockIn: number;
      stockOut: number;
      lowStock: number;
      pending: boolean;
    }>;
    totals: { shops: number; pending: number; revenue: number; stockIn: number; stockOut: number; discrepancies: number };
  }>(`/api/depot/reports${query ? `?${query}` : ""}`);
}

export function listDepotNotifications() {
  return apiFetch<{ notifications: DepotNotification[] }>("/api/depot/notifications");
}

export function getDepotProfile() {
  return apiFetch<SessionProfile>("/api/depot/profile");
}

export type StockDispatch = {
  id: string;
  code: string;
  shopId: string;
  shopName: string;
  status: string;
  items: Array<{
    productId: string;
    barcode: string;
    productName: string;
    unit: string;
    unitsPerScan: number;
    scanCount: number;
    normalizedQuantity: number;
  }>;
  comparison: Array<{
    productId: string;
    productName: string;
    depotQuantity: number;
    invoiceQuantity: number;
    difference: number;
    status: string;
  }>;
  createdAt: string;
  invoiceBarcode?: string;
  dispatchedCartonCount?: number;
  receivedCartonCount?: number;
  matchedCartonCount?: number;
  missingCartonCount?: number;
  unexpectedCartonCount?: number;
  verificationStatus?: string;
  emailStatus?: string;
  cartonRows?: Array<{
    cartonId: string;
    productName: string;
    depotScan: boolean;
    shopScan: boolean;
    status: string;
  }>;
  cartonBarcodes?: string[];
  receivedCartonBarcodes?: string[];
};

export function listDispatches() {
  return apiFetch<{ dispatches: StockDispatch[] }>("/api/depot/dispatches");
}

export function createDispatch(shopId: string) {
  return apiFetch<StockDispatch>("/api/depot/dispatches", {
    method: "POST",
    body: JSON.stringify({ shopId }),
  });
}

export function scanDispatch(dispatchId: string, barcode: string, clientScanId: string) {
  return apiFetch<{
    dispatch: StockDispatch;
    outcome: "added" | "unknown" | "inactive" | "duplicate" | "not-carton" | "unauthorized" | "invalid";
    carton?: { cartonId: string; productName: string; unitsPerCarton: number };
  }>(
    `/api/depot/dispatches/${dispatchId}/scans`,
    { method: "POST", body: JSON.stringify({ barcode, clientScanId }) },
  );
}

export function applyDispatchInvoice(
  dispatchId: string,
  invoiceBarcode: string,
  lines: Array<{ productId: string; quantity: number }>,
) {
  return apiFetch<{ dispatch: StockDispatch; outcome: "added" | "duplicate" | "empty"; skipped: string[] }>(
    `/api/depot/dispatches/${dispatchId}/invoice`,
    { method: "POST", body: JSON.stringify({ invoiceBarcode, lines }) },
  );
}

export function confirmDispatch(dispatchId: string) {
  return apiFetch<StockDispatch>(`/api/depot/dispatches/${dispatchId}/confirm`, { method: "POST" });
}

export function saveProductBarcode(
  shopId: string,
  productId: string,
  input: { barcode: string; unit: string; unitsPerScan: number },
) {
  return apiFetch(`/api/depot/shops/${shopId}/products/${productId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function listIncoming(shopId: string) {
  return apiFetch<{ dispatches: StockDispatch[] }>(`/api/shops/${shopId}/incoming`);
}

export function submitIncomingInvoice(shopId: string, dispatchId: string, lines: Array<{ productId: string; quantity: number }>) {
  return apiFetch<StockDispatch>(`/api/shops/${shopId}/incoming/${dispatchId}/invoice`, {
    method: "POST",
    body: JSON.stringify({ lines }),
  });
}

export function acceptIncoming(shopId: string, dispatchId: string) {
  return apiFetch<StockDispatch>(`/api/shops/${shopId}/incoming/${dispatchId}/accept`, { method: "POST" });
}

export function scanReceipt(shopId: string, dispatchId: string, barcode: string, clientScanId: string) {
  return apiFetch<{ dispatch: StockDispatch; outcome: string; cartonId?: string; productName?: string }>(
    `/api/shops/${shopId}/incoming/${dispatchId}/cartons`,
    { method: "POST", body: JSON.stringify({ barcode, clientScanId }) },
  );
}

export function submitReceipt(shopId: string, dispatchId: string) {
  return apiFetch<StockDispatch>(`/api/shops/${shopId}/incoming/${dispatchId}/receive`, { method: "POST" });
}
