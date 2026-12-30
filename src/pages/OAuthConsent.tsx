import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// Beta namespace — local typed shim so TS resolves the three methods we need.
type OAuthResult = { data?: any; error?: { message: string } | null };
type SbOAuth = {
  getAuthorizationDetails(id: string): Promise<OAuthResult>;
  approveAuthorization(id: string): Promise<OAuthResult>;
  denyAuthorization(id: string): Promise<OAuthResult>;
};
function oauthApi(): SbOAuth {
  return (supabase.auth as unknown as { oauth: SbOAuth }).oauth;
}

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const authorizationId = params.get("authorization_id") ?? "";
  const [details, setDetails] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!authorizationId) {
        setError("Missing authorization_id in URL.");
        return;
      }
      const { data: sess } = await supabase.auth.getSession();
      if (!sess.session) {
        const next = window.location.pathname + window.location.search;
        window.location.href = "/auth?next=" + encodeURIComponent(next);
        return;
      }
      setUserEmail(sess.session.user.email ?? null);
      const { data, error } = await oauthApi().getAuthorizationDetails(authorizationId);
      if (!active) return;
      if (error) {
        setError(error.message);
        return;
      }
      const immediate = data?.redirect_url ?? data?.redirect_to;
      if (immediate && !data?.client) {
        window.location.href = immediate;
        return;
      }
      setDetails(data);
    })();
    return () => {
      active = false;
    };
  }, [authorizationId]);

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const api = oauthApi();
    const { data, error } = approve
      ? await api.approveAuthorization(authorizationId)
      : await api.denyAuthorization(authorizationId);
    if (error) {
      setBusy(false);
      setError(error.message);
      return;
    }
    const target = data?.redirect_url ?? data?.redirect_to;
    if (!target) {
      setBusy(false);
      setError("No redirect URL returned by the authorization server.");
      return;
    }
    window.location.href = target;
  }

  const renderShell = (children: React.ReactNode) => (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted p-4">
      <Card className="w-full max-w-md p-8">{children}</Card>
    </div>
  );

  if (error) {
    return renderShell(
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Authorization error</h1>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>,
    );
  }

  if (!details) {
    return renderShell(<p className="text-sm text-muted-foreground">Loading authorization request…</p>);
  }

  const clientName = details.client?.name ?? details.client?.client_name ?? "an external client";
  const redirectUri = details.client?.redirect_uri ?? details.client?.redirect_uris?.[0];

  return renderShell(
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold mb-1">Connect {clientName}</h1>
        <p className="text-sm text-muted-foreground">
          {clientName} is requesting access to Procure Management as you.
        </p>
      </div>

      <div className="text-sm space-y-2">
        <div>
          <span className="text-muted-foreground">Signed in as: </span>
          <span className="font-medium">{userEmail ?? "unknown"}</span>
        </div>
        {redirectUri && (
          <div className="break-all">
            <span className="text-muted-foreground">Redirect: </span>
            <span className="font-mono text-xs">{redirectUri}</span>
          </div>
        )}
      </div>

      <div className="rounded-md border p-3 text-sm text-muted-foreground">
        This lets {clientName} call this app's enabled tools while you are signed in. It does not
        bypass this app's permissions — role-based access and RLS still apply to every action.
      </div>

      <div className="flex gap-2">
        <Button onClick={() => decide(true)} disabled={busy} className="flex-1">
          {busy ? "Working…" : "Approve"}
        </Button>
        <Button onClick={() => decide(false)} disabled={busy} variant="outline" className="flex-1">
          Cancel
        </Button>
      </div>
    </div>,
  );
}
