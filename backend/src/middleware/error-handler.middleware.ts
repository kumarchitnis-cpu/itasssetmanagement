import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { logger } from "../utils/logger.js";
import { ApiError } from "../utils/response.js";

export const errorHandler: ErrorRequestHandler = (error, request, response, _next) => {
  if (response.headersSent) return;

  let statusCode = 500;
  let code = "INTERNAL_ERROR";
  let message = "An unexpected error occurred.";

  if (error instanceof ApiError) {
    statusCode = error.statusCode;
    code = error.code;
    message = error.message;
  } else if (error instanceof multer.MulterError) {
    statusCode = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    code = error.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "INVALID_MULTIPART_REQUEST";
    message = error.code === "LIMIT_FILE_SIZE"
      ? "The uploaded file exceeds the configured size limit."
      : "Attach exactly one file using the 'file' field.";
  } else if (error instanceof SyntaxError && "body" in error) {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "The request body contains invalid JSON.";
  }

  logger.error("request_failed", {
    requestId: request.requestId,
    statusCode,
    code,
    errorType: error instanceof Error ? error.name : "UnknownError",
  });

  response.status(statusCode).json({
    error: {
      code,
      message,
      requestId: request.requestId,
    },
  });
};
