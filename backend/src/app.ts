import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { createInvoiceRouter } from "./routes/invoice.routes.js";
import { errorHandler } from "./middleware/error-handler.middleware.js";
import type { Environment } from "./config/environment.js";
import { logger } from "./utils/logger.js";
import { ApiError } from "./utils/response.js";

export function createApp(environment: Environment, supabase: SupabaseClient) {
  const app = express();

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    request.requestId = randomUUID();
    response.setHeader("X-Request-ID", request.requestId);
    response.on("finish", () => {
      logger.info("request_completed", {
        requestId: request.requestId,
        method: request.method,
        statusCode: response.statusCode,
      });
    });
    next();
  });
  app.use(helmet());
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || environment.FRONTEND_URL.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new ApiError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed."));
    },
  }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
  }));
  app.use("/api/invoices", createInvoiceRouter(supabase, environment));
  app.use((_request, _response, next) => {
    next(new ApiError(404, "NOT_FOUND", "The requested endpoint does not exist."));
  });
  app.use(errorHandler);

  return app;
}
