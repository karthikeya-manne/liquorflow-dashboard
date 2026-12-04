import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { resolveAccess } from "../services/depotAccess.js";
import { adminRouter } from "./admin.js";
import { depotRouter } from "./depot.js";
import { shopsRouter } from "./shops.js";

export const apiRouter = Router();

apiRouter.get("/me", requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await resolveAccess(req.uid!));
  } catch (err) {
    next(err);
  }
});

apiRouter.use("/shops", shopsRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/depot", depotRouter);
