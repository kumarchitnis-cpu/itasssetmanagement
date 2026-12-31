import { Router } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Environment } from "../config/environment.js";
import { authenticate, authorizeInvoiceManager } from "../middleware/authentication.middleware.js";
import { createInvoiceController } from "../controllers/invoice.controller.js";
import { createUploadMiddleware, verifyUploadedFileSignature } from "../middleware/upload-validation.middleware.js";

export function createInvoiceRouter(supabase: SupabaseClient, environment: Environment): Router {
  const router = Router();
  const invoiceController = createInvoiceController(environment.LOVABLE_API_KEY, supabase);

  router.use(authenticate(supabase, environment));
  router.use(authorizeInvoiceManager(supabase));
  router.post(
    "/upload",
    createUploadMiddleware(environment.MAX_FILE_SIZE_MB).single("file"),
    verifyUploadedFileSignature,
    invoiceController.upload,
  );
  router.post(
    "/extract",
    createUploadMiddleware(environment.MAX_FILE_SIZE_MB).single("file"),
    verifyUploadedFileSignature,
    invoiceController.extract,
  );
  router.get("/", invoiceController.list);
  router.get("/:id", invoiceController.getById);

  return router;
}
