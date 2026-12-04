import { Router } from "express";
import { z } from "zod";
import { routeParam } from "../utils/routeParam.js";
import {
  assignShops,
  createDepot,
  createDepotAdmin,
  deleteDepot,
  getDepot,
  listDepotAdmins,
  listDepots,
  removeDepotAdmin,
  resetDepotAdmin,
  setDepotAdminStatus,
  setDepotStatus,
  shopsForDepot,
  updateDepot,
} from "../services/depots.js";

const depotBody = z.object({
  depotName: z.string().min(1).max(120),
  depotCode: z.string().min(1).max(40),
  state: z.string().min(1).max(80),
  district: z.string().min(1).max(80),
  mandal: z.string().min(1).max(80),
  address: z.string().min(1).max(240),
  contactPerson: z.string().min(1).max(120),
  contactNumber: z.string().min(5).max(20),
  officialEmail: z.string().email(),
  status: z.enum(["active", "inactive"]).optional(),
});

export const governmentDepotRouter = Router();

governmentDepotRouter.get("/depots", async (_req, res, next) => {
  try {
    res.json({ depots: await listDepots() });
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.post("/depots", async (req, res, next) => {
  try {
    res.status(201).json(await createDepot(depotBody.parse(req.body)));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.get("/depots/:depotId", async (req, res, next) => {
  try {
    const depotId = routeParam(req.params.depotId);
    const [depot, shops] = await Promise.all([getDepot(depotId), shopsForDepot(depotId)]);
    res.json({
      depot,
      shops: shops.map((shop) => ({
        id: shop.id,
        shopName: shop.shopName,
        ownerEmail: shop.ownerEmail,
        phone: shop.phone ?? "",
        address: shop.address ?? "",
        status: shop.status,
        depotId: shop.depotId ?? "",
      })),
    });
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.patch("/depots/:depotId", async (req, res, next) => {
  try {
    res.json(await updateDepot(routeParam(req.params.depotId), depotBody.parse(req.body)));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.patch("/depots/:depotId/status", async (req, res, next) => {
  try {
    const body = z.object({ status: z.enum(["active", "inactive"]) }).parse(req.body);
    res.json(await setDepotStatus(routeParam(req.params.depotId), body.status));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.delete("/depots/:depotId", async (req, res, next) => {
  try {
    await deleteDepot(routeParam(req.params.depotId));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.post("/depots/:depotId/shops", async (req, res, next) => {
  try {
    const body = z.object({ shopIds: z.array(z.string().min(1)).min(1).max(100) }).parse(req.body);
    res.json(await assignShops(routeParam(req.params.depotId), body.shopIds));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.post("/depots/:depotId/admin", async (req, res, next) => {
  try {
    const body = z.object({ name: z.string().min(1).max(120), email: z.string().email() }).parse(req.body);
    res.status(201).json(await createDepotAdmin(routeParam(req.params.depotId), body));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.post("/depots/:depotId/admin/reset", async (req, res, next) => {
  try {
    res.json(await resetDepotAdmin(routeParam(req.params.depotId)));
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.delete("/depots/:depotId/admin", async (req, res, next) => {
  try {
    await removeDepotAdmin(routeParam(req.params.depotId));
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.get("/users", async (_req, res, next) => {
  try {
    res.json({ users: await listDepotAdmins() });
  } catch (err) {
    next(err);
  }
});

governmentDepotRouter.patch("/users/:uid/status", async (req, res, next) => {
  try {
    const body = z.object({ status: z.enum(["active", "inactive"]) }).parse(req.body);
    res.json(await setDepotAdminStatus(routeParam(req.params.uid), body.status));
  } catch (err) {
    next(err);
  }
});
