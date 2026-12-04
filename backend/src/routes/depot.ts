import { Router } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { requireDepotAdmin } from "../services/depotAccess.js";
import {
  depotDashboard,
  depotRecords,
  depotReports,
  depotShopDetail,
  depotShopRows,
  depotStock,
} from "../services/depotPortal.js";
import { listDepotNotifications } from "../services/notifications.js";
import { getShopInDepot, registerDepotAccount } from "../services/depots.js";
import {
  applyInvoiceToDispatch,
  confirmDispatch,
  createDispatch,
  listDepotDispatches,
  removeDispatchItem,
  scanDispatch,
} from "../services/dispatches.js";
import { updateProduct } from "../services/products.js";
import { routeParam } from "../utils/routeParam.js";

export const depotRouter = Router();

depotRouter.use(requireAuth);

depotRouter.post("/register", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z.object({ depotName: z.string().trim().min(1).max(80) }).parse(req.body);
    const depot = await registerDepotAccount(req.uid!, req.userEmail ?? "", body);
    res.status(201).json(depot);
  } catch (err) {
    next(err);
  }
});

depotRouter.use(async (req: AuthenticatedRequest, res, next) => {
  try {
    const access = await requireDepotAdmin(req.uid!);
    res.locals.depotId = access.depotId;
    res.locals.access = access;
    next();
  } catch (err) {
    next(err);
  }
});

function depotId(res: { locals: { depotId?: string } }): string {
  return String(res.locals.depotId ?? "");
}

depotRouter.get("/dashboard", async (_req, res, next) => {
  try {
    res.json(await depotDashboard(depotId(res)));
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/shops", async (req, res, next) => {
  try {
    const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().parse(req.query.date);
    res.json({ shops: await depotShopRows(depotId(res), date) });
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/shops/:shopId", async (req, res, next) => {
  try {
    res.json(await depotShopDetail(depotId(res), routeParam(req.params.shopId)));
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/records", async (req, res, next) => {
  try {
    const query = z
      .object({
        shopId: z.string().min(1).optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .parse(req.query);
    res.json(await depotRecords(depotId(res), query));
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/stock", async (req, res, next) => {
  try {
    const query = z.object({ shopId: z.string().min(1).optional() }).parse(req.query);
    res.json(await depotStock(depotId(res), query.shopId));
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/reports", async (req, res, next) => {
  try {
    const query = z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        shopId: z.string().min(1).optional(),
      })
      .parse(req.query);
    res.json(await depotReports(depotId(res), query));
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/notifications", async (_req, res, next) => {
  try {
    res.json({ notifications: await listDepotNotifications(depotId(res)) });
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/profile", async (_req, res, next) => {
  try {
    res.json(res.locals.access);
  } catch (err) {
    next(err);
  }
});

depotRouter.get("/dispatches", async (_req, res, next) => {
  try {
    res.json({ dispatches: await listDepotDispatches(depotId(res)) });
  } catch (err) {
    next(err);
  }
});

depotRouter.post("/dispatches", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z.object({ shopId: z.string().min(1) }).parse(req.body);
    await getShopInDepot(depotId(res), body.shopId);
    res.status(201).json(await createDispatch(depotId(res), body.shopId, req.uid!));
  } catch (err) {
    next(err);
  }
});

depotRouter.post("/dispatches/:dispatchId/scans", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        barcode: z.string().trim().min(1),
        clientScanId: z.string().trim().min(1),
      })
      .parse(req.body);
    res.json(
      await scanDispatch(depotId(res), routeParam(req.params.dispatchId), body, req.uid!),
    );
  } catch (err) {
    next(err);
  }
});

depotRouter.post("/dispatches/:dispatchId/invoice", async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        invoiceBarcode: z.string().trim().min(1),
        lines: z
          .array(z.object({ productId: z.string().min(1), quantity: z.number().int().positive().max(100000) }))
          .min(1)
          .max(500),
      })
      .parse(req.body);
    res.json(await applyInvoiceToDispatch(depotId(res), routeParam(req.params.dispatchId), body, req.uid!));
  } catch (err) {
    next(err);
  }
});

depotRouter.delete("/dispatches/:dispatchId/items/:productId", async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(
      await removeDispatchItem(
        depotId(res),
        routeParam(req.params.dispatchId),
        routeParam(req.params.productId),
        req.uid!,
      ),
    );
  } catch (err) {
    next(err);
  }
});

depotRouter.post("/dispatches/:dispatchId/confirm", async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await confirmDispatch(depotId(res), routeParam(req.params.dispatchId), req.uid!));
  } catch (err) {
    next(err);
  }
});

depotRouter.patch("/shops/:shopId/products/:productId", async (req, res, next) => {
  try {
    const shop = await getShopInDepot(depotId(res), routeParam(req.params.shopId));
    const body = z
      .object({
        barcode: z.string().trim().min(1),
        unit: z.string().trim().min(1).default("Bottles"),
        unitsPerScan: z.coerce.number().int().positive().default(1),
        productStatus: z.enum(["active", "inactive"]).optional(),
      })
      .parse(req.body);
    res.json(await updateProduct(shop, routeParam(req.params.productId), body));
  } catch (err) {
    next(err);
  }
});
