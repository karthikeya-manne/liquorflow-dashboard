import { Router } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { isSuperAdmin, listAllShops, setShopStatus } from "../services/admin.js";
import { governmentDepotRouter } from "./governmentDepots.js";
import { routeParam } from "../utils/routeParam.js";

export const adminRouter = Router();

adminRouter.use(requireAuth);

adminRouter.use(async (req: AuthenticatedRequest, res, next) => {
  try {
    if (!(await isSuperAdmin(req.uid!))) {
      res.status(403).json({ error: "Super admin access required" });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
});

adminRouter.use(governmentDepotRouter);

adminRouter.get("/shops", async (_req, res, next) => {
  try {
    res.json({ shops: await listAllShops() });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/shops/:shopId/status", async (req, res, next) => {
  try {
    const body = z.object({ status: z.enum(["active", "inactive"]) }).parse(req.body);
    res.json(await setShopStatus(routeParam(req.params.shopId), body.status));
  } catch (err) {
    next(err);
  }
});
