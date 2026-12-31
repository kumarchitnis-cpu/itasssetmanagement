import path from "node:path";
import multer from "multer";
import type { RequestHandler } from "express";
import { ApiError } from "../utils/response.js";

const allowedTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export function createUploadMiddleware(maxFileSizeMb: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: Math.floor(maxFileSizeMb * 1024 * 1024), files: 1 },
    fileFilter: (_request, file, callback) => {
      const extension = path.extname(file.originalname).toLowerCase();
      if (allowedTypes[extension] !== file.mimetype) {
        callback(new ApiError(
          415,
          "UNSUPPORTED_FILE_TYPE",
          "Only PDF, JPEG, PNG, and WebP files are accepted.",
        ));
        return;
      }
      callback(null, true);
    },
  });
}

export const verifyUploadedFileSignature: RequestHandler = (request, _response, next) => {
  const file = request.file;
  if (!file) {
    next(new ApiError(400, "FILE_REQUIRED", "Attach one invoice file in the 'file' field."));
    return;
  }

  const bytes = file.buffer;
  const extension = path.extname(file.originalname).toLowerCase();
  const isPdf = extension === ".pdf" && bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  const isJpeg = [".jpg", ".jpeg"].includes(extension)
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = extension === ".png"
    && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isWebp = extension === ".webp"
    && bytes.subarray(0, 4).toString("ascii") === "RIFF"
    && bytes.subarray(8, 12).toString("ascii") === "WEBP";

  if (!isPdf && !isJpeg && !isPng && !isWebp) {
    next(new ApiError(400, "MALFORMED_FILE", "The file content does not match its declared type."));
    return;
  }

  next();
};
