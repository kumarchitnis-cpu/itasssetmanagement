import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

/**
 * Server-side validator invoked by BrandingSettings right after upload.
 *
 * The client already checks type, size, and dimensions before upload, but a
 * malicious caller can bypass the client. This function re-verifies the
 * stored object using the service role and deletes it on any failure so
 * `app_settings.branding` can never point at an invalid asset.
 *
 * Rules:
 *   - Caller must be authenticated + have `admin` role.
 *   - `kind` selects the constraint set (logo vs favicon).
 *   - MIME comes from storage metadata AND magic-byte sniffing of the
 *     downloaded file; both must agree with the allowlist.
 *   - Size is enforced against the actual downloaded byte length.
 *   - PNG width/height is decoded from the IHDR chunk and range-checked.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

type Kind = "logo" | "favicon";

interface Constraints {
  allowedTypes: string[];
  maxBytes: number;
  minDim: number;
  maxDim: number;
}

const LOGO: Constraints = {
  allowedTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
  maxBytes: 2 * 1024 * 1024,
  minDim: 64,
  maxDim: 2048,
};

const FAVICON: Constraints = {
  allowedTypes: [
    "image/png",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
  ],
  maxBytes: 512 * 1024,
  minDim: 16,
  maxDim: 512,
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function sniffMime(bytes: Uint8Array, contentType: string): string {
  // PNG
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  // JPEG
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  // WEBP: "RIFF....WEBP"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  // ICO
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00
  ) return "image/x-icon";
  // SVG (text sniff)
  if (contentType.startsWith("image/svg")) {
    const head = new TextDecoder().decode(bytes.slice(0, 512)).toLowerCase();
    if (head.includes("<svg")) return "image/svg+xml";
  }
  return contentType || "application/octet-stream";
}

function pngDimensions(bytes: Uint8Array): { w: number; h: number } | null {
  // IHDR chunk starts at byte 16 with width/height as big-endian uint32.
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const w = view.getUint32(16);
  const h = view.getUint32(20);
  if (!w || !h) return null;
  return { w, h };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json(401, { ok: false, error: "Unauthorized" });

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userRes?.user) return json(401, { ok: false, error: "Unauthorized" });

    const { data: roleRow } = await userClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userRes.user.id)
      .eq("role", "admin")
      .maybeSingle();
    if (!roleRow) return json(403, { ok: false, error: "Admins only" });

    const { path, kind } = (await req.json()) as { path?: string; kind?: Kind };
    if (!path || (kind !== "logo" && kind !== "favicon")) {
      return json(400, { ok: false, error: "Missing path or invalid kind" });
    }
    // Path safety: no traversal, must be a top-level object in the bucket.
    if (path.includes("..") || path.startsWith("/") || path.includes("\\")) {
      return json(400, { ok: false, error: "Invalid path" });
    }

    const c = kind === "logo" ? LOGO : FAVICON;
    const admin = createClient(supabaseUrl, supabaseServiceKey);

    const { data: blob, error: dlErr } = await admin.storage.from("branding").download(path);
    if (dlErr || !blob) {
      return json(404, { ok: false, error: "Stored object not found" });
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.byteLength > c.maxBytes) {
      await admin.storage.from("branding").remove([path]).catch(() => {});
      return json(400, {
        ok: false,
        error: `File exceeds ${(c.maxBytes / 1024 / 1024).toFixed(2)} MB limit.`,
      });
    }
    if (bytes.byteLength === 0) {
      await admin.storage.from("branding").remove([path]).catch(() => {});
      return json(400, { ok: false, error: "File is empty." });
    }

    const declaredMime = blob.type || "application/octet-stream";
    const sniffedMime = sniffMime(bytes, declaredMime);
    if (!c.allowedTypes.includes(sniffedMime)) {
      await admin.storage.from("branding").remove([path]).catch(() => {});
      return json(400, {
        ok: false,
        error: `File type "${sniffedMime}" is not allowed for ${kind}.`,
      });
    }
    // Declared MIME must at least be in the allowlist too (belt + braces).
    if (declaredMime && !c.allowedTypes.includes(declaredMime)) {
      await admin.storage.from("branding").remove([path]).catch(() => {});
      return json(400, {
        ok: false,
        error: `Declared type "${declaredMime}" does not match content.`,
      });
    }

    // PNG: verify pixel dimensions.
    if (sniffedMime === "image/png") {
      const dims = pngDimensions(bytes);
      if (!dims) {
        await admin.storage.from("branding").remove([path]).catch(() => {});
        return json(400, { ok: false, error: "Could not decode PNG dimensions." });
      }
      if (dims.w < c.minDim || dims.h < c.minDim || dims.w > c.maxDim || dims.h > c.maxDim) {
        await admin.storage.from("branding").remove([path]).catch(() => {});
        return json(400, {
          ok: false,
          error: `Dimensions ${dims.w}x${dims.h} outside allowed range (${c.minDim}-${c.maxDim}px).`,
        });
      }
    }

    return json(200, { ok: true, mime: sniffedMime, size: bytes.byteLength });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error("validate-branding-asset error:", msg);
    return json(500, { ok: false, error: msg });
  }
});
