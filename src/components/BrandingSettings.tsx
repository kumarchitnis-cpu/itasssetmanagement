import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Upload, Trash2, Loader2 } from "lucide-react";
import { useBranding } from "@/hooks/useBranding";
import { useUserRole } from "@/hooks/useUserRole";
import {
  FAVICON_CONSTRAINTS,
  LOGO_CONSTRAINTS,
  validateImageFile,
  type ImageConstraints,
} from "@/lib/imageValidation";

type BrandingValue = {
  app_name?: string;
  logo_path?: string | null;
  favicon_path?: string | null;
};

const SIGN_TTL = 60 * 60 * 24 * 7;

async function signedPreviewUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from("branding").createSignedUrl(path, SIGN_TTL);
  return data?.signedUrl ?? null;
}

export function BrandingSettings() {
  const { refresh } = useBranding();
  const { role } = useUserRole();
  const isAdmin = role === "admin";

  const [val, setVal] = useState<BrandingValue>({});
  const [previews, setPreviews] = useState<{ logo: string | null; favicon: string | null }>({
    logo: null,
    favicon: null,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "favicon" | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("app_settings" as any)
        .select("value")
        .eq("key", "branding")
        .maybeSingle();
      const v = ((data as any)?.value as BrandingValue) || {};
      setVal(v);
      const [logo, favicon] = await Promise.all([
        signedPreviewUrl(v.logo_path),
        signedPreviewUrl(v.favicon_path),
      ]);
      setPreviews({ logo, favicon });
      setLoading(false);
    })();
  }, []);

  const uploadImage = async (kind: "logo" | "favicon", file: File) => {
    const constraints: ImageConstraints =
      kind === "logo" ? LOGO_CONSTRAINTS : FAVICON_CONSTRAINTS;

    // Client-side validation: type, size, and pixel dimensions.
    const validation = await validateImageFile(file, constraints);
    if (!validation.ok) {
      toast({ title: "Upload rejected", description: validation.error, variant: "destructive" });
      return;
    }

    setUploading(kind);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase();
      const path = `${kind}-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("branding")
        .upload(path, file, { cacheControl: "3600", upsert: true, contentType: file.type });
      if (upErr) throw upErr;

      // Server-side revalidation: enforces size + MIME from the actual stored
      // object, so a manipulated client cannot bypass the checks above.
      const { data: verifyRes, error: verifyErr } = await supabase.functions.invoke(
        "validate-branding-asset",
        { body: { path, kind } },
      );
      if (verifyErr || (verifyRes && (verifyRes as any).ok === false)) {
        await supabase.storage.from("branding").remove([path]).catch(() => {});
        const msg = (verifyRes as any)?.error || verifyErr?.message || "Server validation failed.";
        toast({ title: "Upload rejected", description: msg, variant: "destructive" });
        return;
      }

      // Best-effort cleanup of the previously uploaded file (if any).
      const previousPath = kind === "logo" ? val.logo_path : val.favicon_path;
      if (previousPath && previousPath !== path) {
        await supabase.storage.from("branding").remove([previousPath]).catch(() => {});
      }

      const url = await signedPreviewUrl(path);
      setVal((v) => ({
        ...v,
        [kind === "logo" ? "logo_path" : "favicon_path"]: path,
      }));
      setPreviews((p) => ({ ...p, [kind]: url }));
      toast({ title: `${kind === "logo" ? "Logo" : "Favicon"} uploaded — click Save to apply.` });
    } catch (err: any) {
      toast({
        title: "Upload failed",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setUploading(null);
    }
  };

  const clearImage = (kind: "logo" | "favicon") => {
    setVal((v) => ({ ...v, [kind === "logo" ? "logo_path" : "favicon_path"]: null }));
    setPreviews((p) => ({ ...p, [kind]: null }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const payload: BrandingValue = {
        app_name: (val.app_name || "").trim() || "Procure Management",
        logo_path: val.logo_path || null,
        favicon_path: val.favicon_path || null,
      };
      const { error } = await supabase
        .from("app_settings" as any)
        .upsert({
          key: "branding",
          value: payload,
          updated_by: user?.id,
          updated_at: new Date().toISOString(),
        });
      if (error) throw error;
      await refresh();
      toast({ title: "Branding saved" });
    } catch (err: any) {
      toast({
        title: "Save failed",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Card className="p-6 mt-4">Loading…</Card>;

  return (
    <Card className="p-6 mt-4 space-y-6">
      <div>
        <h3 className="font-semibold">Application Branding</h3>
        <p className="text-sm text-muted-foreground">
          Change the app name, logo, and favicon that appear in the sidebar and browser tab.
        </p>
        {!isAdmin && (
          <p className="mt-2 text-sm text-destructive">
            Only administrators can change branding.
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="brand-app-name">Application name</Label>
        <Input
          id="brand-app-name"
          disabled={!isAdmin}
          placeholder="Procure Management"
          value={val.app_name ?? ""}
          onChange={(e) => setVal({ ...val, app_name: e.target.value })}
        />
        <p className="text-xs text-muted-foreground">
          Shown in the sidebar header and the browser tab title.
        </p>
      </div>

      <BrandingImageField
        label="Logo"
        description="Displayed in the sidebar header. Recommended: transparent PNG, ~256×256."
        url={previews.logo}
        placeholderClass="h-16 w-16 rounded bg-muted flex items-center justify-center text-xs text-muted-foreground"
        previewClass="h-16 w-auto max-w-[160px] object-contain rounded border bg-background p-1"
        disabled={!isAdmin || uploading !== null}
        uploading={uploading === "logo"}
        inputRef={logoInputRef}
        onPick={(f) => uploadImage("logo", f)}
        onClear={() => clearImage("logo")}
      />

      <BrandingImageField
        label="Favicon"
        description="Displayed in the browser tab. Recommended: 32×32 or 64×64 PNG."
        url={previews.favicon}
        placeholderClass="h-10 w-10 rounded bg-muted flex items-center justify-center text-xs text-muted-foreground"
        previewClass="h-10 w-10 object-contain rounded border bg-background p-1"
        disabled={!isAdmin || uploading !== null}
        uploading={uploading === "favicon"}
        inputRef={faviconInputRef}
        onPick={(f) => uploadImage("favicon", f)}
        onClear={() => clearImage("favicon")}
      />

      <div className="flex justify-end">
        <Button onClick={save} disabled={!isAdmin || saving || uploading !== null}>
          {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
          Save branding
        </Button>
      </div>
    </Card>
  );
}

function BrandingImageField(props: {
  label: string;
  description: string;
  url: string | null;
  placeholderClass: string;
  previewClass: string;
  disabled: boolean;
  uploading: boolean;
  inputRef: React.RefObject<HTMLInputElement>;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  const {
    label, description, url, placeholderClass, previewClass,
    disabled, uploading, inputRef, onPick, onClear,
  } = props;
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-4">
        {url ? (
          <img src={url} alt={`${label} preview`} className={previewClass} />
        ) : (
          <div className={placeholderClass}>No {label.toLowerCase()}</div>
        )}
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
              e.target.value = "";
            }}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Upload className="w-4 h-4 mr-2" />
              )}
              {url ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
            </Button>
            {url && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={onClear}
              >
                <Trash2 className="w-4 h-4 mr-1" /> Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
    </div>
  );
}
