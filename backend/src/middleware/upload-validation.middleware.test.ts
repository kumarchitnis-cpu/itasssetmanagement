import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "./error-handler.middleware.js";
import {
  createUploadMiddleware,
  verifyUploadedFileSignature,
} from "./upload-validation.middleware.js";

function createUploadApp(maxFileSizeMb: number) {
  const app = express();
  app.use((request, _response, next) => {
    request.requestId = "test-request";
    next();
  });
  app.post(
    "/upload",
    createUploadMiddleware(maxFileSizeMb).single("file"),
    verifyUploadedFileSignature,
    (_request, response) => response.status(204).end(),
  );
  app.use(errorHandler);
  return app;
}

describe("invoice upload validation", () => {
  it("accepts a PDF whose extension, MIME type, and signature agree", async () => {
    const response = await request(createUploadApp(15))
      .post("/upload")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(204);
  });

  it.each([
    {
      filename: "invoice.png",
      contentType: "image/png",
      content: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    },
    {
      filename: "invoice.jpg",
      contentType: "image/jpeg",
      content: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
    },
  ])("accepts a valid $contentType attachment", async ({ filename, contentType, content }) => {
    const response = await request(createUploadApp(15))
      .post("/upload")
      .attach("file", content, { filename, contentType });

    expect(response.status).toBe(204);
  });

  it("rejects file content that does not match its declared format", async () => {
    const response = await request(createUploadApp(15))
      .post("/upload")
      .attach("file", Buffer.from("not a PDF"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("MALFORMED_FILE");
  });

  it("rejects unsupported extensions and MIME types", async () => {
    const response = await request(createUploadApp(15))
      .post("/upload")
      .attach("file", Buffer.from("text"), {
        filename: "invoice.txt",
        contentType: "text/plain",
      });

    expect(response.status).toBe(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
  });

  it("rejects multiple invoice files as an invalid multipart request", async () => {
    const response = await request(createUploadApp(15))
      .post("/upload")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      })
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "second-invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_MULTIPART_REQUEST");
  });

  it("enforces the configured upload size before processing the file", async () => {
    const response = await request(createUploadApp(0.000001))
      .post("/upload")
      .attach("file", Buffer.from("%PDF-1.7\n"), {
        filename: "invoice.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("FILE_TOO_LARGE");
  });
});
