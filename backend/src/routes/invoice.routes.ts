import { Router } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { authenticate } from "../middleware/authentication.middleware.js";
import { invoiceController } from "../controllers/invoice.controller.js";

export function createInvoiceRouter(supabase: SupabaseClient): Router {
  const router = Router();

  router.use(authenticate(supabase));
  router.post("/upload", invoiceController.upload);
  router.post("/extract", invoiceController.extract);
  router.get("/", invoiceController.list);
  router.get("/:id", invoiceController.getById);

  return router;
}
