import { createClient } from "@supabase/supabase-js";
import type { Environment } from "./environment.js";

export function createSupabaseAdminClient(environment: Environment) {
  return createClient(environment.SUPABASE_URL, environment.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
