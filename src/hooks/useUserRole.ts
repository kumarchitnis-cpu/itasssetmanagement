import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "manager" | "user";

let cached: { role: AppRole | null; loading: boolean } = { role: null, loading: true };
const listeners = new Set<() => void>();

async function refresh() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    cached = { role: null, loading: false };
  } else {
    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    cached = { role: ((data?.role as AppRole) ?? "user"), loading: false };
  }
  listeners.forEach((fn) => fn());
}

// Kick off initial load + subscribe to auth changes
let started = false;
function ensureStarted() {
  if (started) return;
  started = true;
  refresh();
  supabase.auth.onAuthStateChange(() => {
    cached = { role: null, loading: true };
    listeners.forEach((fn) => fn());
    refresh();
  });
}

/** Force a re-read of the current user's role (e.g. after an admin changes it). */
export async function refreshUserRole() {
  await refresh();
}


export function useUserRole() {
  ensureStarted();
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  return cached;
}

export function canAccess(role: AppRole | null, allowed?: readonly AppRole[]) {
  if (!allowed || allowed.length === 0) return true; // no restriction = everyone
  if (!role) return false;
  return allowed.includes(role);
}
