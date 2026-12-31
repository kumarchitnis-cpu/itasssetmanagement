import type { Response } from "express";

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function sendSuccess<T>(response: Response, data: T, statusCode = 200): void {
  response.status(statusCode).json({ success: true, data });
}
