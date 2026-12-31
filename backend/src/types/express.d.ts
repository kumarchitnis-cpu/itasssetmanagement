import type { SupabaseClient, User } from "@supabase/supabase-js";

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      authUser?: User;
      userSupabase?: SupabaseClient;
    }
  }
}

export {};
