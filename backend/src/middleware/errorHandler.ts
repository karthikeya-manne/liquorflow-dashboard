import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({
      error: "Validation failed",
      details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return;
  }

  if (err instanceof Error) {
    if (err.message === "SHOP_NOT_FOUND") {
      res.status(404).json({ error: "Shop not found" });
      return;
    }
    if (err.message === "FORBIDDEN") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    if (err.message === "INSUFFICIENT_STOCK") {
      res.status(409).json({ error: "Insufficient stock" });
      return;
    }
    if (err.message === "INVOICE_ALREADY_PROCESSED") {
      res.status(409).json({ error: "Invoice already processed" });
      return;
    }
    if (err.message === "INVOICE_STOCK_UNAVAILABLE") {
      res.status(409).json({ error: "Imported stock has already been sold" });
      return;
    }
    if (err.message === "SHOP_INACTIVE") {
      res.status(403).json({ error: "Shop is inactive" });
      return;
    }
    if (err.message === "Not allowed by CORS") {
      res.status(403).json({ error: "Origin not allowed" });
      return;
    }
    if (err.message === "ACCOUNT_DISABLED") {
      res.status(403).json({ error: "This warehouse account is inactive" });
      return;
    }
    if (err.message === "DEPOT_NOT_FOUND") {
      res.status(404).json({ error: "Warehouse not found" });
      return;
    }
    if (err.message === "DEPOT_INACTIVE") {
      res.status(403).json({ error: "Warehouse is inactive" });
      return;
    }
    if (err.message === "DEPOT_CODE_TAKEN") {
      res.status(409).json({ error: "Warehouse code is already in use" });
      return;
    }
    if (err.message === "DEPOT_HAS_SHOPS") {
      res.status(409).json({ error: "Reassign this warehouse's shops before deleting it" });
      return;
    }
    if (err.message === "DEPOT_HAS_ADMIN") {
      res.status(409).json({ error: "Remove the warehouse admin before deleting this warehouse" });
      return;
    }
    if (err.message === "DEPOT_ADMIN_EXISTS") {
      res.status(409).json({ error: "This warehouse already has an admin. Reset that login instead." });
      return;
    }
    if (err.message === "DEPOT_ADMIN_MISSING") {
      res.status(404).json({ error: "Warehouse admin not found" });
      return;
    }
    if (err.message === "STOCK_INCREASE_BLOCKED") {
      res.status(403).json({ error: "Stock can only increase from a matched warehouse dispatch" });
      return;
    }
    if (err.message === "DISPATCH_NOT_FOUND") {
      res.status(404).json({ error: "Dispatch not found" });
      return;
    }
    if (err.message === "DISPATCH_LOCKED") {
      res.status(409).json({ error: "This dispatch can no longer be changed" });
      return;
    }
    if (err.message === "DISPATCH_EMPTY") {
      res.status(409).json({ error: "Add at least one scanned product before confirming" });
      return;
    }
    if (err.message === "DISPATCH_ACCEPTED") {
      res.status(409).json({ error: "This dispatch was already accepted" });
      return;
    }
    if (err.message === "DISPATCH_NOT_MATCHED") {
      res.status(409).json({ error: "Accept stock only after the invoice matches the dispatch" });
      return;
    }
    if (err.message === "CARTON_DISPATCH") {
      res.status(409).json({ error: "This dispatch is checked carton by carton" });
      return;
    }
  }

  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
}
