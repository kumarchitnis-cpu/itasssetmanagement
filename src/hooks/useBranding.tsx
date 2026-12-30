import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";

export type Branding = {
  appName: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  /** Storage paths (bucket: branding) — used by the settings page to know what to replace/delete. */
  logoPath: string | null;
  faviconPath: string | null;
};

const DEFAULT_BRANDING: Branding = {
  appName: "Procure Management",
  logoUrl: null,
  faviconUrl: null,
  logoPath: null,
  faviconPath: null,
};

const SIGNED_URL_TTL = 60 * 60 * 24 * 7; // 7 days; refreshed on every mount

type Ctx = Branding & { loading: boolean; refresh: () => Promise<void> };

const BrandingContext = createContext<Ctx>({
  ...DEFAULT_BRANDING,
  loading: true,
  refresh: async () => {},
});

async function signedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from("branding")
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (error) return null;
  return data?.signedUrl ?? null;
}

async function loadBranding(): Promise<Branding> {
  const { data } = await supabase
    .from("app_settings" as any)
    .select("value")
    .eq("key", "branding")
    .maybeSingle();
  const v = ((data as any)?.value as any) || {};
  const logoPath: string | null = v.logo_path || null;
  const faviconPath: string | null = v.favicon_path || null;
  const [logoUrl, faviconUrl] = await Promise.all([
    signedUrl(logoPath),
    signedUrl(faviconPath),
  ]);
  return {
    appName: (v.app_name && String(v.app_name).trim()) || DEFAULT_BRANDING.appName,
    logoUrl,
    faviconUrl,
    logoPath,
    faviconPath,
  };
}

function applyToDocument(b: Branding) {
  if (typeof document === "undefined") return;
  document.title = b.appName;
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  if (b.faviconUrl) link.href = b.faviconUrl;
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<Branding>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const b = await loadBranding();
      setBranding(b);
      applyToDocument(b);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // Live-update when an admin saves branding elsewhere.
    const channel = supabase
      .channel("branding-settings")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings", filter: "key=eq.branding" },
        () => refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const value = useMemo<Ctx>(() => ({ ...branding, loading, refresh }), [branding, loading]);
  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding() {
  return useContext(BrandingContext);
}
