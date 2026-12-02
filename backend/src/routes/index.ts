import { Router } from "express";
import { adminRouter } from "./admin.js";
import { shopsRouter } from "./shops.js";

export const apiRouter = Router();

apiRouter.use("/shops", shopsRouter);
apiRouter.use("/admin", adminRouter);
