import type { RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Environment } from "../config/environment.js";
import { createSupabaseUserClient } from "../config/supabase.js";
import { ApiError } from "../utils/response.js";

export function authenticate(supabase: SupabaseClient, environment: Environment): RequestHandler {
  return async (request, _response, next) => {
    const authorization = request.header("authorization");
    const accessToken = authorization?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
    if (!accessToken) {
      next(new ApiError(401, "AUTHENTICATION_REQUIRED", "A valid bearer token is required."));
      return;
    }

    const { data, error } = await supabase.auth.getUser(accessToken);
    if (error || !data.user) {
      next(new ApiError(401, "INVALID_ACCESS_TOKEN", "The access token is invalid or expired."));
      return;
    }

    request.authUser = data.user;
    request.userSupabase = createSupabaseUserClient(environment, accessToken);
    next();
  };
}

export function authorizeInvoiceManager(supabase: SupabaseClient): RequestHandler {
  return async (request, _response, next) => {
    const userId = request.authUser?.id;
    if (!userId) {
      next(new ApiError(401, "AUTHENTICATION_REQUIRED", "A valid bearer token is required."));
      return;
    }

    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      next(new ApiError(503, "AUTHORIZATION_CHECK_FAILED", "Unable to verify invoice permissions."));
      return;
    }
    if (data?.role !== "admin" && data?.role !== "manager") {
      next(new ApiError(403, "INVOICE_PERMISSION_REQUIRED", "Only admins and managers can process invoices."));
      return;
    }

    next();
  };
}
