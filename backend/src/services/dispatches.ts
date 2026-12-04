import { dayKey, getDb, toDate } from "../config/firestore.js";
import type { ShopDoc } from "../types/domain.js";
import { getShopInDepot } from "./depots.js";
import { notifyDepot } from "./notifications.js";
import { findProductInShop } from "./products.js";

export type DispatchItem = {
  productId: string;
  barcode: string;
  productName: string;
  unit: string;
  unitsPerScan: number;
  scanCount: number;
  normalizedQuantity: number;
};

export type ComparisonLine = {
  productId: string;
  productName: string;
  depotQuantity: number;
  invoiceQuantity: number;
  difference: number;
  status: "matched" | "excess" | "shortage";
};

type DispatchData = {
  code: string;
  depotId: string;
  shopId: string;
  shopName: string;
  depotAdminUid: string;
  status: "draft" | "confirmed" | "mismatch" | "matched" | "accepted";
  items: DispatchItem[];
  scanEventIds: string[];
  comparison: ComparisonLine[];
  alertEmails?: { depot: string; shop: string };
  createdAt: Date;
  confirmedAt?: Date;
  acceptedAt?: Date;
};

function dispatchCol(depotId: string) {
  return getDb().collection("depots").doc(depotId).collection("dispatches");
}

function toApi(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id,
    code: String(data.code ?? ""),
    depotId: String(data.depotId ?? ""),
    shopId: String(data.shopId ?? ""),
    shopName: String(data.shopName ?? ""),
    status: String(data.status ?? "draft"),
    items: (data.items as DispatchItem[]) ?? [],
    comparison: (data.comparison as ComparisonLine[]) ?? [],
    alertEmails: data.alertEmails ?? null,
    invoiceBarcode: String(data.invoiceBarcode ?? ""),
    dispatchedCartonCount: Number(data.dispatchedCartonCount ?? 0),
    receivedCartonCount: Number(data.receivedCartonCount ?? 0),
    matchedCartonCount: Number(data.matchedCartonCount ?? 0),
    missingCartonCount: Number(data.missingCartonCount ?? 0),
    unexpectedCartonCount: Number(data.unexpectedCartonCount ?? 0),
    duplicateCartonCount: Number(data.duplicateCartonCount ?? 0),
    verificationStatus: String(data.verificationStatus ?? ""),
    emailStatus: String(data.emailStatus ?? ""),
    cartonRows: (data.cartonRows as CartonRow[]) ?? [],
    cartonBarcodes: (data.cartonBarcodes as string[]) ?? [],
    receivedCartonBarcodes: (data.receivedCartonBarcodes as string[]) ?? [],
    createdAt: toDate(data.createdAt).toISOString(),
    confirmedAt: data.confirmedAt ? toDate(data.confirmedAt).toISOString() : null,
    acceptedAt: data.acceptedAt ? toDate(data.acceptedAt).toISOString() : null,
  };
}

async function readDispatch(depotId: string, dispatchId: string) {
  const ref = dispatchCol(depotId).doc(dispatchId);
  const snap = await ref.get();
  if (!snap.exists) throw new Error("DISPATCH_NOT_FOUND");
  return { ref, data: snap.data()! };
}

async function audit(
  ref: FirebaseFirestore.DocumentReference,
  action: string,
  actorUid: string,
  detail: string,
) {
  await ref.collection("audit").doc().set({
    action,
    actorUid,
    detail,
    createdAt: new Date(),
  });
}

async function notifyShop(shop: ShopDoc, message: string) {
  await getDb().collection("shops").doc(shop.id).collection("notifications").doc().set({
    type: "depot_dispatch",
    message,
    read: false,
    createdAt: new Date(),
  });
}

export async function createDispatch(depotId: string, shopId: string, adminUid: string) {
  const shop = await getShopInDepot(depotId, shopId);
  const db = getDb();
  const ref = dispatchCol(depotId).doc();
  await db.runTransaction(async (tx) => {
    const depotRef = db.collection("depots").doc(depotId);
    const depotSnap = await tx.get(depotRef);
    if (!depotSnap.exists) throw new Error("DEPOT_NOT_FOUND");
    const year = new Date().getFullYear();
    const seq = Number(depotSnap.data()?.dispatchSeq ?? 0) + 1;
    const code = `${String(depotSnap.data()?.depotCode ?? "DEP")}-${year}-${String(seq).padStart(5, "0")}`;
    tx.update(depotRef, { dispatchSeq: seq });
    tx.set(ref, {
      code,
      depotId,
      shopId: shop.id,
      shopName: shop.shopName,
      depotAdminUid: adminUid,
      status: "draft",
      items: [],
      scanEventIds: [],
      comparison: [],
      createdAt: new Date(),
    } satisfies DispatchData);
  });
  await audit(ref, "created", adminUid, `Draft for ${shop.shopName}`);
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}

export async function listDepotDispatches(depotId: string) {
  const snap = await dispatchCol(depotId).get();
  return snap.docs
    .map((doc) => toApi(doc.id, doc.data()))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

type CartonRow = {
  cartonId: string;
  productName: string;
  depotScan: boolean;
  shopScan: boolean;
  status: "matched" | "missing" | "unexpected" | "duplicate" | "invalid" | "unauthorized";
};

type ResolvedCarton = {
  cartonId: string;
  barcode: string;
  productBarcode: string;
  productId: string;
  productName: string;
  productVariant: string;
  packSize: string;
  unitsPerCarton: number;
};

function cartonDocId(cartonId: string) {
  return encodeURIComponent(cartonId);
}

function resolveCartonCode(
  raw: string,
  products: FirebaseFirestore.QueryDocumentSnapshot[],
): { outcome: "ok"; carton: ResolvedCarton } | { outcome: "not-carton" | "unknown" | "inactive" | "invalid" } {
  const value = raw.trim();
  if (!value || value.includes("/")) return { outcome: "invalid" };
  const hash = value.indexOf("#");
  const pipe = value.indexOf("|");
  const splitAt = hash >= 0 && (pipe < 0 || hash < pipe) ? hash : pipe;
  let productBarcode = "";
  if (splitAt > 0 && splitAt < value.length - 1) {
    productBarcode = value.slice(0, splitAt).trim();
    const serial = value.slice(splitAt + 1).trim();
    if (!serial || serial.includes("#") || serial.includes("|")) return { outcome: "invalid" };
  } else if (splitAt >= 0) {
    return { outcome: "not-carton" };
  } else {
    const prefixes = products
      .map((doc) => String(doc.data().barcode ?? "").trim())
      .filter((code) => code.length > 0 && value.startsWith(code) && value.length > code.length);
    const longest = prefixes.reduce((best, code) => (code.length > best.length ? code : best), "");
    if (!longest || prefixes.filter((code) => code.length === longest.length).length !== 1) return { outcome: "not-carton" };
    productBarcode = longest;
  }
  const cartonId = value;
  const matches = products.filter((doc) => String(doc.data().barcode ?? "") === productBarcode);
  if (matches.length !== 1) return { outcome: "unknown" };
  const product = matches[0]!;
  if (product.data().productStatus === "inactive") return { outcome: "inactive" };
  const unitsPerCarton = Number(product.data().unitsPerScan ?? 1);
  if (!Number.isFinite(unitsPerCarton) || unitsPerCarton <= 0) return { outcome: "unknown" };
  return {
    outcome: "ok",
    carton: {
      cartonId,
      barcode: value,
      productBarcode,
      productId: product.id,
      productName: String(product.data().name ?? ""),
      productVariant: String(product.data().category ?? ""),
      packSize: String(product.data().unit ?? "Bottles"),
      unitsPerCarton,
    },
  };
}

function itemsFromCartons(cartons: ResolvedCarton[]): DispatchItem[] {
  const grouped = new Map<string, DispatchItem>();
  for (const carton of cartons) {
    const current = grouped.get(carton.productId);
    if (current) {
      current.scanCount += 1;
      current.normalizedQuantity += carton.unitsPerCarton;
    } else {
      grouped.set(carton.productId, {
        productId: carton.productId,
        barcode: carton.productBarcode,
        productName: carton.productName,
        unit: carton.packSize,
        unitsPerScan: carton.unitsPerCarton,
        scanCount: 1,
        normalizedQuantity: carton.unitsPerCarton,
      });
    }
  }
  return [...grouped.values()];
}

export async function scanDispatch(
  depotId: string,
  dispatchId: string,
  input: { barcode: string; clientScanId: string },
  actorUid: string,
) {
  const { ref, data } = await readDispatch(depotId, dispatchId);
  if (data.status !== "draft") throw new Error("DISPATCH_LOCKED");
  const scanEventIds = (data.scanEventIds as string[]) ?? [];
  if (scanEventIds.includes(input.clientScanId)) {
    return { dispatch: toApi(ref.id, data), outcome: "duplicate" as const };
  }

  const shop = await getShopInDepot(depotId, String(data.shopId));
  const products = await getDb().collection("shops").doc(shop.id).collection("products").get();
  const resolved = resolveCartonCode(input.barcode, products.docs);
  if (resolved.outcome !== "ok") {
    return { dispatch: toApi(ref.id, data), outcome: resolved.outcome };
  }

  const cartonRef = ref.collection("cartons").doc(cartonDocId(resolved.carton.cartonId));
  const existingCarton = await cartonRef.get();
  if (existingCarton.exists) {
    return { dispatch: toApi(ref.id, data), outcome: "duplicate" as const, carton: resolved.carton };
  }
  const indexRef = getDb().collection("depots").doc(depotId).collection("cartonIndex").doc(cartonDocId(resolved.carton.cartonId));
  const index = await indexRef.get();
  if (index.exists && String(index.data()?.dispatchId ?? "") !== dispatchId) {
    return { dispatch: toApi(ref.id, data), outcome: "unauthorized" as const, carton: resolved.carton };
  }

  await cartonRef.set({
    ...resolved.carton,
    depotId,
    dispatchId,
    shopId: shop.id,
    cartonStatus: "dispatched",
    scannedAt: new Date(),
    scannedBy: actorUid,
  });
  await indexRef.set({ dispatchId, shopId: shop.id, cartonId: resolved.carton.cartonId });
  const cartonSnap = await ref.collection("cartons").get();
  const cartons = cartonSnap.docs.map((doc) => doc.data() as ResolvedCarton);
  const items = itemsFromCartons(cartons);
  await ref.set(
    {
      items,
      scanEventIds: [...scanEventIds, input.clientScanId],
      dispatchedCartonCount: cartons.length,
      cartonBarcodes: cartons.map((carton) => carton.cartonId),
    },
    { merge: true },
  );
  await audit(ref, "carton-scanned", actorUid, resolved.carton.cartonId);
  const saved = await ref.get();
  return { dispatch: toApi(saved.id, saved.data()!), outcome: "added" as const, carton: resolved.carton };
}

export async function applyInvoiceToDispatch(
  depotId: string,
  dispatchId: string,
  input: { invoiceBarcode: string; lines: Array<{ productId: string; quantity: number }> },
  actorUid: string,
) {
  const { ref, data } = await readDispatch(depotId, dispatchId);
  if (data.status !== "draft") throw new Error("DISPATCH_LOCKED");
  const invoiceBarcode = input.invoiceBarcode.trim();
  const applied = ((data.invoiceBarcodes as string[]) ?? []).map((code) => code.toUpperCase());
  if (applied.includes(invoiceBarcode.toUpperCase())) {
    return { dispatch: toApi(ref.id, data), outcome: "duplicate" as const, skipped: [] as string[] };
  }

  const shop = await getShopInDepot(depotId, String(data.shopId));
  const products = await getDb().collection("shops").doc(shop.id).collection("products").get();
  const items = [...((data.items as DispatchItem[]) ?? [])];
  const skipped: string[] = [];

  for (const line of input.lines) {
    const quantity = Math.floor(Number(line.quantity));
    const product = products.docs.find((doc) => doc.id === line.productId);
    if (!product || product.data().productStatus === "inactive" || !Number.isFinite(quantity) || quantity <= 0) {
      skipped.push(line.productId);
      continue;
    }
    const existing = items.find((item) => item.productId === product.id);
    if (existing) {
      existing.normalizedQuantity += quantity;
      existing.scanCount += 1;
    } else {
      items.push({
        productId: product.id,
        barcode: String(product.data().barcode ?? ""),
        productName: String(product.data().name ?? ""),
        unit: String(product.data().unit ?? "Bottles"),
        unitsPerScan: quantity,
        scanCount: 1,
        normalizedQuantity: quantity,
      });
    }
  }

  const added = input.lines.length - skipped.length;
  if (added <= 0) {
    return { dispatch: toApi(ref.id, data), outcome: "empty" as const, skipped };
  }

  await ref.set(
    {
      items,
      invoiceBarcode,
      invoiceBarcodes: [...applied, invoiceBarcode.toUpperCase()],
    },
    { merge: true },
  );
  await audit(ref, "invoice", actorUid, `${invoiceBarcode} +${added} products`);
  const saved = await ref.get();
  return { dispatch: toApi(saved.id, saved.data()!), outcome: "added" as const, skipped };
}

export async function removeDispatchItem(depotId: string, dispatchId: string, productId: string, actorUid: string) {
  const { ref, data } = await readDispatch(depotId, dispatchId);
  if (data.status !== "draft") throw new Error("DISPATCH_LOCKED");
  const items = ((data.items as DispatchItem[]) ?? []).filter((item) => item.productId !== productId);
  await ref.set({ items }, { merge: true });
  await audit(ref, "removed", actorUid, productId);
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}

export async function confirmDispatch(depotId: string, dispatchId: string, actorUid: string) {
  const { ref, data } = await readDispatch(depotId, dispatchId);
  if (data.status !== "draft") throw new Error("DISPATCH_LOCKED");
  const items = (data.items as DispatchItem[]) ?? [];
  if (items.length === 0) throw new Error("DISPATCH_EMPTY");
  await ref.set({ status: "confirmed", confirmedAt: new Date() }, { merge: true });
  await audit(ref, "confirmed", actorUid, "Released to shop");
  const shop = await getShopInDepot(depotId, String(data.shopId));
  await notifyShop(shop, `Warehouse released ${String(data.code)} to ${shop.shopName}.`);
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}

export async function listShopIncoming(shop: ShopDoc) {
  if (!shop.depotId) return [];
  const snap = await dispatchCol(shop.depotId).where("shopId", "==", shop.id).get();
  return snap.docs
    .map((doc) => toApi(doc.id, doc.data()))
    .filter((row) => row.status !== "draft")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function compareLines(items: DispatchItem[], invoice: Array<{ productId: string; quantity: number; productName: string }>): ComparisonLine[] {
  const depot = new Map(items.map((item) => [item.productId, item]));
  const billed = new Map<string, { quantity: number; productName: string }>();
  for (const line of invoice) {
    const current = billed.get(line.productId);
    billed.set(line.productId, {
      quantity: (current?.quantity ?? 0) + line.quantity,
      productName: line.productName,
    });
  }
  const ids = new Set([...depot.keys(), ...billed.keys()]);
  return [...ids].map((productId) => {
    const depotQuantity = depot.get(productId)?.normalizedQuantity ?? 0;
    const invoiceQuantity = billed.get(productId)?.quantity ?? 0;
    const difference = invoiceQuantity - depotQuantity;
    return {
      productId,
      productName: depot.get(productId)?.productName ?? billed.get(productId)?.productName ?? "",
      depotQuantity,
      invoiceQuantity,
      difference,
      status: difference === 0 ? "matched" : difference > 0 ? "excess" : "shortage",
    } as const;
  });
}

export async function scanReceiptCarton(
  shop: ShopDoc,
  dispatchId: string,
  input: { barcode: string; clientScanId: string },
  actorUid: string,
) {
  if (!shop.depotId) throw new Error("DISPATCH_NOT_FOUND");
  const { ref, data } = await readDispatch(shop.depotId, dispatchId);
  if (data.shopId !== shop.id) throw new Error("DISPATCH_NOT_FOUND");
  if (data.status === "draft") throw new Error("DISPATCH_LOCKED");
  if (data.status === "accepted") throw new Error("DISPATCH_ACCEPTED");
  const scanEventIds = (data.receiptScanEventIds as string[]) ?? [];
  if (scanEventIds.includes(input.clientScanId)) {
    return { dispatch: toApi(ref.id, data), outcome: "duplicate" as const };
  }

  const products = await getDb().collection("shops").doc(shop.id).collection("products").get();
  const resolved = resolveCartonCode(input.barcode, products.docs);
  const receiptRef = ref.collection("receiptCartons").doc(
    cartonDocId(resolved.outcome === "ok" ? resolved.carton.cartonId : input.barcode.trim() || "invalid"),
  );
  const existing = await receiptRef.get();
  if (existing.exists) {
    const scans = Number(existing.data()?.scanCount ?? 1) + 1;
    await receiptRef.set({ scanCount: scans, scanStatus: "duplicate" }, { merge: true });
    await ref.set({ receiptScanEventIds: [...scanEventIds, input.clientScanId] }, { merge: true });
    await audit(ref, "receipt-duplicate", actorUid, String(existing.data()?.cartonId ?? input.barcode));
    return { dispatch: toApi((await ref.get()).id, (await ref.get()).data()!), outcome: "duplicate" as const };
  }

  let scanStatus: CartonRow["status"] = "invalid";
  let cartonId = input.barcode.trim();
  let productName = "";
  let productId = "";
  let unitsPerCarton = 0;
  if (resolved.outcome === "ok") {
    cartonId = resolved.carton.cartonId;
    productName = resolved.carton.productName;
    productId = resolved.carton.productId;
    unitsPerCarton = resolved.carton.unitsPerCarton;
    const index = await getDb().collection("depots").doc(shop.depotId).collection("cartonIndex").doc(cartonDocId(cartonId)).get();
    const ownerDispatch = String(index.data()?.dispatchId ?? "");
    if (index.exists && ownerDispatch !== dispatchId) scanStatus = "unauthorized";
    else if ((await ref.collection("cartons").doc(cartonDocId(cartonId)).get()).exists) scanStatus = "matched";
    else scanStatus = "unexpected";
  } else if (resolved.outcome === "not-carton") scanStatus = "invalid";
  else scanStatus = "invalid";

  await receiptRef.set({
    cartonId,
    barcode: input.barcode.trim(),
    productId,
    productName,
    unitsPerCarton,
    scannedAt: new Date(),
    scannedBy: actorUid,
    scanStatus,
    scanCount: 1,
  });
  const receiptSnap = await ref.collection("receiptCartons").get();
  await ref.set(
    {
      receiptScanEventIds: [...scanEventIds, input.clientScanId],
      receivedCartonCount: receiptSnap.size,
      receivedCartonBarcodes: receiptSnap.docs.map((doc) => String(doc.data().cartonId ?? doc.id)),
    },
    { merge: true },
  );
  await audit(ref, "receipt-scanned", actorUid, `${cartonId} ${scanStatus}`);
  const saved = await ref.get();
  return { dispatch: toApi(saved.id, saved.data()!), outcome: scanStatus, cartonId, productName };
}

function compareCartons(
  depotCartons: Array<{ cartonId: string; productName: string }>,
  receiptCartons: Array<{ cartonId: string; productName: string; scanStatus: string; scanCount: number }>,
): CartonRow[] {
  const depotIds = new Set(depotCartons.map((carton) => carton.cartonId));
  const rows: CartonRow[] = depotCartons.map((carton) => {
    const receipt = receiptCartons.find((row) => row.cartonId === carton.cartonId);
    const status = !receipt ? "missing" : Number(receipt.scanCount) > 1 || receipt.scanStatus === "duplicate" ? "duplicate" : "matched";
    return {
      cartonId: carton.cartonId,
      productName: carton.productName,
      depotScan: true,
      shopScan: Boolean(receipt),
      status,
    };
  });
  for (const receipt of receiptCartons) {
    if (depotIds.has(receipt.cartonId) && receipt.scanStatus !== "unauthorized" && receipt.scanStatus !== "invalid") continue;
    const status = receipt.scanStatus === "unauthorized" || receipt.scanStatus === "invalid" || receipt.scanStatus === "duplicate"
      ? receipt.scanStatus
      : "unexpected";
    rows.push({
      cartonId: receipt.cartonId,
      productName: receipt.productName,
      depotScan: false,
      shopScan: true,
      status: status as CartonRow["status"],
    });
  }
  return rows;
}

async function sendCartonAlert(input: {
  to: string[];
  dispatchCode: string;
  depotName: string;
  shopName: string;
  body: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ALERT_FROM;
  if (!apiKey || !from || input.to.filter(Boolean).length === 0) return "not_configured";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: input.to.filter(Boolean),
      subject: `LiquorFlow – Carton Stock Verification Alert – ${input.dispatchCode}`,
      text: input.body,
    }),
  });
  return response.ok ? "sent" : "failed";
}

export async function submitCartonReceipt(shop: ShopDoc, dispatchId: string, actorUid: string) {
  if (!shop.depotId) throw new Error("DISPATCH_NOT_FOUND");
  const db = getDb();
  const ref = dispatchCol(shop.depotId).doc(dispatchId);
  const depotCartonSnap = await ref.collection("cartons").get();
  const receiptSnap = await ref.collection("receiptCartons").get();
  const depotCartons = depotCartonSnap.docs.map((doc) => doc.data() as ResolvedCarton);
  const receiptCartons = receiptSnap.docs.map((doc) => ({
    cartonId: String(doc.data().cartonId ?? ""),
    productName: String(doc.data().productName ?? ""),
    productId: String(doc.data().productId ?? ""),
    unitsPerCarton: Number(doc.data().unitsPerCarton ?? 0),
    scanStatus: String(doc.data().scanStatus ?? ""),
    scanCount: Number(doc.data().scanCount ?? 1),
  }));
  const rows = compareCartons(depotCartons, receiptCartons);
  const matched = rows.filter((row) => row.status === "matched");
  const missing = rows.filter((row) => row.status === "missing");
  const unexpected = rows.filter((row) => row.status === "unexpected");
  const duplicates = rows.filter((row) => row.status === "duplicate");
  const invalid = rows.filter((row) => row.status === "invalid" || row.status === "unauthorized");
  const verified = depotCartons.length > 0 && missing.length === 0 && unexpected.length === 0 && duplicates.length === 0 && invalid.length === 0
    && matched.length === depotCartons.length;
  const fingerprint = rows.map((row) => `${row.cartonId}:${row.status}`).sort().join("|");

  if (!verified) {
    const saved = await db.runTransaction(async (tx) => {
      const current = await tx.get(ref);
      if (!current.exists || current.data()?.shopId !== shop.id) throw new Error("DISPATCH_NOT_FOUND");
      if (current.data()?.status === "accepted") throw new Error("DISPATCH_ACCEPTED");
      tx.set(ref, {
        status: "mismatch",
        verificationStatus: "mismatch",
        cartonRows: rows,
        matchedCartonCount: matched.length,
        missingCartonCount: missing.length,
        unexpectedCartonCount: unexpected.length,
        duplicateCartonCount: duplicates.length,
        receivedCartonCount: receiptCartons.length,
      }, { merge: true });
      return current.data();
    });
    await audit(ref, "carton-mismatch", actorUid, fingerprint);
    let emailStatus = String(saved?.emailStatus ?? "");
    if (saved?.alertFingerprint !== fingerprint) {
      const depot = await db.collection("depots").doc(shop.depotId).get();
      const depotEmail = String(depot.data()?.officialEmail ?? "");
      const body = [
        `Dispatch ${String(saved?.code ?? dispatchId)}`,
        `Warehouse: ${String(depot.data()?.depotName ?? "")}`,
        `Shop: ${shop.shopName}`,
        `Warehouse cartons: ${depotCartons.length}`,
        `Shop cartons: ${receiptCartons.length}`,
        `Matched: ${matched.length}`,
        `Missing: ${missing.length}`,
        `Unexpected: ${unexpected.length}`,
        `Duplicates: ${duplicates.length}`,
        "Status: MISMATCH DETECTED",
      ].join("\n");
      emailStatus = await sendCartonAlert({
        to: [depotEmail, shop.ownerEmail],
        dispatchCode: String(saved?.code ?? dispatchId),
        depotName: String(depot.data()?.depotName ?? ""),
        shopName: shop.shopName,
        body,
      });
      const message = `${shop.shopName} carton check for ${String(saved?.code ?? dispatchId)} does not match. Stock was not added.`;
      await notifyDepot(shop.depotId, { type: "stock_mismatch", shopId: shop.id, shopName: shop.shopName, message });
      await notifyShop(shop, message);
      await ref.set({ alertFingerprint: fingerprint, emailStatus, alertEmails: { depot: depotEmail, shop: shop.ownerEmail } }, { merge: true });
      await audit(ref, "email-alert", actorUid, emailStatus);
    }
    const latest = await ref.get();
    return toApi(latest.id, latest.data()!);
  }

  await db.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (!current.exists || current.data()?.shopId !== shop.id) throw new Error("DISPATCH_NOT_FOUND");
    if (current.data()?.status === "accepted") throw new Error("DISPATCH_ACCEPTED");
    const totals = new Map<string, number>();
    for (const carton of depotCartons) {
      totals.set(carton.productId, (totals.get(carton.productId) ?? 0) + carton.unitsPerCarton);
    }
    for (const [productId, quantity] of totals) {
      const productRef = db.collection("shops").doc(shop.id).collection("products").doc(productId);
      const product = await tx.get(productRef);
      if (!product.exists) throw new Error("SHOP_NOT_FOUND");
      tx.update(productRef, { quantity: Number(product.data()?.quantity ?? 0) + quantity, updatedAt: new Date() });
      const movement = db.collection("shops").doc(shop.id).collection("stockMovements").doc();
      tx.set(movement, {
        dispatchId,
        shopId: shop.id,
        productId,
        acceptedCartonCount: depotCartons.filter((carton) => carton.productId === productId).length,
        acceptedUnitQuantity: quantity,
        delta: quantity,
        movementType: "verified-dispatch",
        reason: "depot-dispatch",
        actorUid,
        createdAt: new Date(),
        day: dayKey(new Date()),
      });
    }
    tx.set(ref, {
      status: "accepted",
      verificationStatus: "verified",
      cartonRows: rows,
      matchedCartonCount: matched.length,
      missingCartonCount: 0,
      unexpectedCartonCount: 0,
      duplicateCartonCount: 0,
      receivedCartonCount: receiptCartons.length,
      acceptedAt: new Date(),
      emailStatus: "not_required",
    }, { merge: true });
  });
  await audit(ref, "verified", actorUid, `${matched.length} cartons accepted once`);
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}

export async function submitDispatchInvoice(
  shop: ShopDoc,
  dispatchId: string,
  lines: Array<{ productId: string; quantity: number }>,
) {
  if (!shop.depotId) throw new Error("DISPATCH_NOT_FOUND");
  const { ref, data } = await readDispatch(shop.depotId, dispatchId);
  if (data.shopId !== shop.id) throw new Error("DISPATCH_NOT_FOUND");
  if (Number(data.dispatchedCartonCount ?? 0) > 0) throw new Error("CARTON_DISPATCH");
  if (data.status === "draft") throw new Error("DISPATCH_LOCKED");
  if (data.status === "accepted") throw new Error("DISPATCH_ACCEPTED");

  const named = [];
  for (const line of lines) {
    const product = await findProductInShop(shop, line.productId);
    if (!product) throw new Error("SHOP_NOT_FOUND");
    named.push({ productId: product.id, quantity: line.quantity, productName: product.name });
  }
  const comparison = compareLines((data.items as DispatchItem[]) ?? [], named);
  const matched = comparison.length > 0 && comparison.every((line) => line.status === "matched");
  const depot = await getDb().collection("depots").doc(shop.depotId).get();
  const alertEmails = {
    depot: String(depot.data()?.officialEmail ?? ""),
    shop: shop.ownerEmail,
  };
  await ref.set(
    {
      comparison,
      alertEmails,
      status: matched ? "matched" : "mismatch",
    },
    { merge: true },
  );
  await audit(ref, matched ? "matched" : "mismatch", shop.ownerUid, `${comparison.length} lines`);
  if (!matched) {
    const message = `${shop.shopName} invoice does not match ${String(data.code)}. Stock was not added.`;
    await notifyDepot(shop.depotId, { type: "stock_mismatch", shopId: shop.id, shopName: shop.shopName, message });
    await notifyShop(shop, message);
  }
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}

export async function acceptDispatch(shop: ShopDoc, dispatchId: string, actorUid: string) {
  if (!shop.depotId) throw new Error("DISPATCH_NOT_FOUND");
  const db = getDb();
  const ref = dispatchCol(shop.depotId).doc(dispatchId);
  await db.runTransaction(async (tx) => {
    const current = await tx.get(ref);
    if (!current.exists || current.data()?.shopId !== shop.id) throw new Error("DISPATCH_NOT_FOUND");
    if (current.data()?.status === "accepted") throw new Error("DISPATCH_ACCEPTED");
    if (Number(current.data()?.dispatchedCartonCount ?? 0) > 0) throw new Error("CARTON_DISPATCH");
    if (current.data()?.status !== "matched") throw new Error("DISPATCH_NOT_MATCHED");
    const items = (current.data()?.items as DispatchItem[]) ?? [];
    const reads = [];
    for (const item of items) {
      const productRef = db.collection("shops").doc(shop.id).collection("products").doc(item.productId);
      const snap = await tx.get(productRef);
      if (!snap.exists) throw new Error("SHOP_NOT_FOUND");
      reads.push({ item, productRef, snap });
    }
    for (const row of reads) {
      const next = Number(row.snap.data()?.quantity ?? 0) + row.item.normalizedQuantity;
      tx.update(row.productRef, { quantity: next, updatedAt: new Date() });
      const movement = db.collection("shops").doc(shop.id).collection("stockMovements").doc();
      tx.set(movement, {
        productId: row.item.productId,
        delta: row.item.normalizedQuantity,
        reason: "depot-dispatch",
        actorUid,
        createdAt: new Date(),
        day: dayKey(new Date()),
      });
    }
    tx.set(ref, { status: "accepted", acceptedAt: new Date() }, { merge: true });
  });
  await audit(ref, "accepted", actorUid, "Stock added once");
  const saved = await ref.get();
  return toApi(saved.id, saved.data()!);
}
