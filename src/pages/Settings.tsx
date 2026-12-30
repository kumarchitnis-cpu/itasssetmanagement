import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { Building2, Bell, ShieldCheck, ClipboardCheck, Mail, Palette, AlertOctagon } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { BrandingSettings } from "@/components/BrandingSettings";
import {
  DEFAULT_ESCALATION_TEMPLATES,
  ESCALATION_VARIABLES,
  SAMPLE_ESCALATION_VARS,
  renderTemplate,
  type EscalationTemplates,
} from "@/lib/escalationTemplates";

export default function Settings() {
  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-bold">Settings</h1><p className="text-muted-foreground">Company, procurement, notifications, and SLA</p></div>
      <Tabs defaultValue="company">
        <TabsList>
          <TabsTrigger value="company"><Building2 className="w-4 h-4 mr-1" /> Company</TabsTrigger>
          <TabsTrigger value="branding"><Palette className="w-4 h-4 mr-1" /> Branding</TabsTrigger>
          <TabsTrigger value="procurement"><ClipboardCheck className="w-4 h-4 mr-1" /> Procurement</TabsTrigger>
          <TabsTrigger value="approvals"><Mail className="w-4 h-4 mr-1" /> Approvals</TabsTrigger>
          <TabsTrigger value="notifications"><Bell className="w-4 h-4 mr-1" /> Notifications</TabsTrigger>
          <TabsTrigger value="ap_escalation"><AlertOctagon className="w-4 h-4 mr-1" /> AP Escalation</TabsTrigger>
          <TabsTrigger value="sla"><ShieldCheck className="w-4 h-4 mr-1" /> SLA</TabsTrigger>
        </TabsList>
        <TabsContent value="company"><SettingsSection settingKey="company" fields={["name", "email", "phone", "address", "currency", "timezone"]} /></TabsContent>
        <TabsContent value="branding"><BrandingSettings /></TabsContent>
        <TabsContent value="procurement"><SettingsSection settingKey="procurement" fields={["pr_approval_required", "po_approval_threshold", "default_payment_terms"]} /></TabsContent>
        <TabsContent value="approvals"><ApprovalNotifSettings /></TabsContent>
        <TabsContent value="notifications"><NotificationPrefs /></TabsContent>
        <TabsContent value="ap_escalation"><APEscalationSettings /></TabsContent>
        <TabsContent value="sla"><SLASettings /></TabsContent>
      </Tabs>
    </div>
  );
}

function SettingsSection({ settingKey, fields }: { settingKey: string; fields: string[] }) {
  const [val, setVal] = useState<any>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("app_settings" as any).select("value").eq("key", settingKey).maybeSingle();
      setVal((data as any)?.value || {}); setLoading(false);
    })();
  }, [settingKey]);
  const save = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from("app_settings" as any).upsert({ key: settingKey, value: val, updated_by: user?.id, updated_at: new Date().toISOString() });
    toast({ title: "Saved" });
  };
  if (loading) return <Card className="p-6 mt-4">Loading…</Card>;
  return (
    <Card className="p-6 mt-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {fields.map((f) => (
          <div key={f}>
            <Label className="capitalize">{f.replace(/_/g, " ")}</Label>
            {typeof val[f] === "boolean" ? (
              <div className="flex items-center gap-2 mt-2"><Switch checked={!!val[f]} onCheckedChange={(v) => setVal({ ...val, [f]: v })} /></div>
            ) : (
              <Input value={val[f] ?? ""} onChange={(e) => setVal({ ...val, [f]: typeof val[f] === "number" ? Number(e.target.value) : e.target.value })} />
            )}
          </div>
        ))}
      </div>
      <div className="flex justify-end"><Button onClick={save}>Save</Button></div>
    </Card>
  );
}

function NotificationPrefs() {
  const [prefs, setPrefs] = useState<any>({});
  const [channels, setChannels] = useState<{ slack_webhook_url?: string; sms_phone?: string }>({});
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const [{ data: p }, { data: c }] = await Promise.all([
        supabase.from("notification_preferences" as any).select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("notification_channels" as any).select("*").eq("user_id", user.id).maybeSingle(),
      ]);
      setPrefs(p || {
        email_enabled: true, in_app_enabled: true, slack_enabled: false, sms_enabled: false,
        invoice_due_alerts: true, invoice_overdue_alerts: true,
        warranty_alerts: true, license_alerts: true, amc_alerts: true,
        ticket_alerts: true, approval_alerts: true, low_stock_alerts: true, maintenance_alerts: true,
      });
      setChannels((c as any) || {});
    })();
  }, []);
  const save = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    if (prefs.slack_enabled && !channels.slack_webhook_url) {
      return toast({ title: "Slack webhook required", description: "Enter a Slack webhook URL to enable Slack alerts.", variant: "destructive" });
    }
    if (prefs.sms_enabled && !channels.sms_phone) {
      return toast({ title: "SMS phone required", description: "Enter a phone number to enable SMS alerts.", variant: "destructive" });
    }
    const { error: e1 } = await supabase.from("notification_preferences" as any)
      .upsert({ ...prefs, user_id: user.id, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    const { error: e2 } = await supabase.from("notification_channels" as any)
      .upsert({ ...channels, user_id: user.id, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (e1 || e2) return toast({ title: "Save failed", description: (e1 || e2)!.message, variant: "destructive" });
    toast({ title: "Preferences saved" });
  };
  const toggle = (k: string) => (v: boolean) => setPrefs({ ...prefs, [k]: v });
  const channelItems: [string, string][] = [
    ["in_app_enabled", "In-app"],
    ["email_enabled", "Email"],
    ["slack_enabled", "Slack"],
    ["sms_enabled", "SMS"],
  ];
  const categoryItems: [string, string][] = [
    ["invoice_due_alerts", "Invoice due reminders (T-7 / T-3 / today)"],
    ["invoice_overdue_alerts", "Invoice overdue reminders"],
    ["approval_alerts", "Approval requests"],
    ["ticket_alerts", "Ticket updates"],
    ["warranty_alerts", "Warranty expiry"],
    ["license_alerts", "License expiry"],
    ["amc_alerts", "AMC contracts"],
    ["low_stock_alerts", "Low stock"],
    ["maintenance_alerts", "Maintenance due"],
  ];
  return (
    <Card className="p-6 mt-4 space-y-6">
      <div>
        <h3 className="font-semibold">Channels</h3>
        <p className="text-sm text-muted-foreground mb-3">Choose how you receive alerts.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {channelItems.map(([k, l]) => (
            <div key={k} className="flex items-center justify-between p-2 border rounded">
              <Label>{l}</Label>
              <Switch checked={!!prefs[k]} onCheckedChange={toggle(k)} />
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
          <div>
            <Label>Slack webhook URL</Label>
            <Input placeholder="https://hooks.slack.com/services/..." value={channels.slack_webhook_url ?? ""}
              onChange={(e) => setChannels({ ...channels, slack_webhook_url: e.target.value })} />
          </div>
          <div>
            <Label>SMS phone number</Label>
            <Input placeholder="+15551234567" value={channels.sms_phone ?? ""}
              onChange={(e) => setChannels({ ...channels, sms_phone: e.target.value })} />
          </div>
        </div>
      </div>
      <div>
        <h3 className="font-semibold">Alert categories</h3>
        <p className="text-sm text-muted-foreground mb-3">Enable or mute specific alert types. Applies to every selected channel.</p>
        {categoryItems.map(([k, l]) => (
          <div key={k} className="flex items-center justify-between p-2 border-b last:border-0">
            <Label>{l}</Label>
            <Switch checked={!!prefs[k]} onCheckedChange={toggle(k)} />
          </div>
        ))}
      </div>
      <div className="flex justify-end"><Button onClick={save}>Save preferences</Button></div>
    </Card>
  );
}

function SLASettings() {
  const [policies, setPolicies] = useState<any[]>([]);
  const load = async () => {
    const { data } = await supabase.from("sla_policies" as any).select("*").order("priority");
    setPolicies((data as any[]) || []);
  };
  useEffect(() => { load(); }, []);
  const update = async (id: string, patch: any) => { await supabase.from("sla_policies" as any).update(patch).eq("id", id); load(); };
  return (
    <Card className="p-6 mt-4 space-y-3">
      <p className="text-sm text-muted-foreground">Define response and resolution time targets by priority.</p>
      {policies.map((p) => (
        <div key={p.id} className="grid grid-cols-6 gap-2 items-center border rounded p-2">
          <Input className="col-span-2" defaultValue={p.name} onBlur={(e) => update(p.id, { name: e.target.value })} />
          <Input defaultValue={p.priority} onBlur={(e) => update(p.id, { priority: e.target.value })} />
          <div><Label className="text-xs">Response (h)</Label><Input type="number" defaultValue={p.response_hours} onBlur={(e) => update(p.id, { response_hours: Number(e.target.value) })} /></div>
          <div><Label className="text-xs">Resolution (h)</Label><Input type="number" defaultValue={p.resolution_hours} onBlur={(e) => update(p.id, { resolution_hours: Number(e.target.value) })} /></div>
          <div className="flex items-center gap-2"><Switch checked={p.is_active} onCheckedChange={(v) => update(p.id, { is_active: v })} /><Label className="text-xs">Active</Label></div>
        </div>
      ))}
    </Card>
  );
}

function ApprovalNotifSettings() {
  const [val, setVal] = useState<{ cc_emails?: string; bcc_emails?: string; enabled?: boolean }>({});
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("app_settings" as any).select("value").eq("key", "approval_notifications").maybeSingle();
      setVal(((data as any)?.value as any) || { enabled: true, cc_emails: "", bcc_emails: "" });
      setLoading(false);
    })();
  }, []);
  const parseList = (s?: string) =>
    (s || "").split(/[,;\n\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  const save = async () => {
    const cc = parseList(val.cc_emails);
    const bcc = parseList(val.bcc_emails);
    const raw = (val.cc_emails || "") + " " + (val.bcc_emails || "");
    const tokens = raw.split(/[,;\n\s]+/).map((x) => x.trim()).filter(Boolean);
    const invalid = tokens.filter((t) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t));
    if (invalid.length) {
      toast({ title: "Invalid email(s)", description: invalid.join(", "), variant: "destructive" });
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    const payload = { enabled: val.enabled !== false, cc_emails: cc, bcc_emails: bcc };
    const { error } = await supabase
      .from("app_settings" as any)
      .upsert({ key: "approval_notifications", value: payload, updated_by: user?.id, updated_at: new Date().toISOString() });
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "Stakeholder CC list saved", description: `${cc.length} CC, ${bcc.length} BCC` });
  };
  if (loading) return <Card className="p-6 mt-4">Loading…</Card>;
  return (
    <Card className="p-6 mt-4 space-y-4">
      <div>
        <h3 className="font-semibold">Approval Email Notifications</h3>
        <p className="text-sm text-muted-foreground">
          Stakeholders listed here (e.g. finance or admin team) are copied on every approval and rejection notification
          sent to the requester and the next approver.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Switch checked={val.enabled !== false} onCheckedChange={(v) => setVal({ ...val, enabled: v })} />
        <Label>Enable stakeholder CC on approval/rejection emails</Label>
      </div>
      <div>
        <Label>CC stakeholders (comma-separated emails)</Label>
        <Textarea
          rows={3}
          placeholder="finance@company.com, admin@company.com"
          value={val.cc_emails ?? ""}
          onChange={(e) => setVal({ ...val, cc_emails: e.target.value })}
        />
        <p className="text-xs text-muted-foreground mt-1">These addresses appear in the CC line and receive an in-app notification if they map to a user.</p>
      </div>
      <div>
        <Label>BCC stakeholders (optional)</Label>
        <Textarea
          rows={2}
          placeholder="audit@company.com"
          value={val.bcc_emails ?? ""}
          onChange={(e) => setVal({ ...val, bcc_emails: e.target.value })}
        />
      </div>
      <div className="flex justify-end"><Button onClick={save}>Save</Button></div>
    </Card>
  );
}

type EscalationChannel = "in_app" | "email" | "slack" | "sms";
type EscalationLevel = { days_overdue: number; label: string; channels?: EscalationChannel[] };
type APEscalationValue = {
  enabled?: boolean;
  ap_owner_id?: string;
  backup_contact_id?: string;
  levels?: EscalationLevel[];
  templates?: EscalationTemplates;
};

const CHANNEL_OPTIONS: { key: EscalationChannel; label: string }[] = [
  { key: "in_app", label: "In-app" },
  { key: "email", label: "Email" },
  { key: "slack", label: "Slack" },
  { key: "sms", label: "SMS" },
];


function APEscalationSettings() {
  const [val, setVal] = useState<APEscalationValue>({});
  const [users, setUsers] = useState<{ id: string; email: string; full_name?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    (async () => {
      const [{ data: setting }, { data: profiles }] = await Promise.all([
        supabase.from("app_settings" as any).select("value").eq("key", "ap_escalation").maybeSingle(),
        supabase.from("profiles" as any).select("id, email, full_name").order("email"),
      ]);
      setVal(((setting as any)?.value as APEscalationValue) || {
        enabled: true,
        levels: [
          { days_overdue: 3, label: "AP Owner reminder", channels: ["in_app"] },
          { days_overdue: 7, label: "Escalate to backup", channels: ["in_app", "email"] },
          { days_overdue: 15, label: "Notify admins", channels: ["in_app", "email", "slack"] },
        ],

      });
      setUsers(((profiles as any[]) || []) as any);
      setLoading(false);
    })();
  }, []);
  const save = async () => {
    if (val.enabled && !val.ap_owner_id) {
      return toast({ title: "AP owner required", description: "Select an AP owner to enable escalation.", variant: "destructive" });
    }
    const levels = (val.levels || []).filter((l) => Number.isFinite(l.days_overdue) && l.days_overdue > 0)
      .map((l) => ({ ...l, channels: l.channels?.length ? l.channels : (["in_app"] as EscalationChannel[]) }))
      .sort((a, b) => a.days_overdue - b.days_overdue);

    if (val.enabled && levels.length === 0) {
      return toast({ title: "At least one threshold required", variant: "destructive" });
    }
    const { data: { user } } = await supabase.auth.getUser();
    const payload: APEscalationValue = { ...val, levels };
    const { error } = await supabase.from("app_settings" as any).upsert({
      key: "ap_escalation", value: payload, updated_by: user?.id, updated_at: new Date().toISOString(),
    });
    if (error) return toast({ title: "Save failed", description: error.message, variant: "destructive" });
    toast({ title: "AP escalation saved" });
  };
  const setLevel = (i: number, patch: Partial<EscalationLevel>) => {
    const levels = [...(val.levels || [])];
    levels[i] = { ...levels[i], ...patch };
    setVal({ ...val, levels });
  };
  const toggleChannel = (i: number, ch: EscalationChannel) => {
    const current = (val.levels || [])[i]?.channels || ["in_app"];
    const next = current.includes(ch) ? current.filter((c) => c !== ch) : [...current, ch];
    setLevel(i, { channels: next.length ? next : ["in_app"] });
  };
  const addLevel = () => setVal({ ...val, levels: [...(val.levels || []), { days_overdue: 30, label: "", channels: ["in_app", "email"] as EscalationChannel[] }] });

  const removeLevel = (i: number) => setVal({ ...val, levels: (val.levels || []).filter((_, idx) => idx !== i) });
  if (loading) return <Card className="p-6 mt-4">Loading…</Card>;
  const userLabel = (u: { email: string; full_name?: string }) => u.full_name ? `${u.full_name} <${u.email}>` : u.email;
  return (
    <Card className="p-6 mt-4 space-y-5">
      <div>
        <h3 className="font-semibold">Invoice Overdue Escalation</h3>
        <p className="text-sm text-muted-foreground">Notify an assigned Accounts Payable owner and a backup contact when invoices stay overdue past each threshold.</p>
      </div>
      <div className="flex items-center gap-2">
        <Switch checked={val.enabled !== false} onCheckedChange={(v) => setVal({ ...val, enabled: v })} />
        <Label>Enable escalation workflow</Label>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <Label>AP Owner</Label>
          <select
            className="w-full border rounded h-10 px-2 bg-background"
            value={val.ap_owner_id ?? ""}
            onChange={(e) => setVal({ ...val, ap_owner_id: e.target.value || undefined })}
          >
            <option value="">— Select AP owner —</option>
            {users.map((u) => <option key={u.id} value={u.id}>{userLabel(u)}</option>)}
          </select>
        </div>
        <div>
          <Label>Backup Contact</Label>
          <select
            className="w-full border rounded h-10 px-2 bg-background"
            value={val.backup_contact_id ?? ""}
            onChange={(e) => setVal({ ...val, backup_contact_id: e.target.value || undefined })}
          >
            <option value="">— None —</option>
            {users.filter((u) => u.id !== val.ap_owner_id).map((u) => <option key={u.id} value={u.id}>{userLabel(u)}</option>)}
          </select>
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Escalation thresholds (days past due)</Label>
          <Button variant="outline" size="sm" onClick={addLevel}>Add level</Button>
        </div>
        <div className="space-y-2">
          {(val.levels || []).map((l, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-end border rounded p-2">
              <div className="col-span-3">
                <Label className="text-xs">Days overdue</Label>
                <Input type="number" min={1} value={l.days_overdue}
                  onChange={(e) => setLevel(i, { days_overdue: Number(e.target.value) })} />
              </div>
              <div className="col-span-7">
                <Label className="text-xs">Label</Label>
                <Input value={l.label} placeholder="e.g. Notify AP owner"
                  onChange={(e) => setLevel(i, { label: e.target.value })} />
              </div>
              <div className="col-span-2 flex justify-end">
                <Button variant="ghost" size="sm" onClick={() => removeLevel(i)}>Remove</Button>
              </div>
              <div className="col-span-12">
                <Label className="text-xs">Channels for this level</Label>
                <div className="flex flex-wrap gap-4 mt-1">
                  {CHANNEL_OPTIONS.map((c) => {
                    const active = (l.channels || ["in_app"]).includes(c.key);
                    return (
                      <label key={c.key} className="flex items-center gap-2 text-sm">
                        <Switch checked={active} onCheckedChange={() => toggleChannel(i, c.key)} />
                        {c.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          At each threshold the AP owner is notified. Once past the second threshold, the backup contact is included; past the last threshold, all admins are also alerted.
          Reminders progress through the channels you enable per level (e.g. in-app first, then email, then Slack). Each recipient still needs the channel enabled in their own notification preferences.
        </p>

      </div>
      <EscalationTemplateEditor
        templates={val.templates}
        onChange={(templates) => setVal({ ...val, templates })}
      />
      <div className="flex justify-end"><Button onClick={save}>Save escalation settings</Button></div>
    </Card>
  );
}

const TEMPLATE_CHANNELS: { key: keyof typeof DEFAULT_ESCALATION_TEMPLATES; label: string; hint: string }[] = [
  { key: "in_app", label: "In-app", hint: "Shown in the notification bell and Notifications page." },
  { key: "email", label: "Email", hint: "HTML is allowed in the body." },
  { key: "slack", label: "Slack", hint: "Slack markdown (*bold*, :emoji:) is supported." },
  { key: "sms", label: "SMS", hint: "Keep it short — under 160 characters is best." },
];

function EscalationTemplateEditor({
  templates,
  onChange,
}: {
  templates?: EscalationTemplates;
  onChange: (t: EscalationTemplates) => void;
}) {
  const [channel, setChannel] = useState<keyof typeof DEFAULT_ESCALATION_TEMPLATES>("in_app");
  const [focused, setFocused] = useState<"subject" | "title" | "body">("body");
  const meta = TEMPLATE_CHANNELS.find((c) => c.key === channel)!;
  const current = { ...DEFAULT_ESCALATION_TEMPLATES[channel], ...(templates?.[channel] || {}) };

  const patch = (p: Partial<typeof current>) =>
    onChange({ ...(templates || {}), [channel]: { ...current, ...p } });

  const insertVar = (key: string) => {
    const token = `{{${key}}}`;
    if (focused === "subject") patch({ subject: `${current.subject ?? ""}${token}` });
    else if (focused === "title") patch({ title: `${current.title ?? ""}${token}` });
    else patch({ body: `${current.body ?? ""}${token}` });
  };

  const resetChannel = () => {
    const next = { ...(templates || {}) };
    delete next[channel];
    onChange(next);
  };

  return (
    <div className="border rounded-lg p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <Label>Escalation message templates</Label>
          <p className="text-xs text-muted-foreground">Customise the wording per channel using variables.</p>
        </div>
        <Button variant="outline" size="sm" onClick={resetChannel}>Reset {meta.label} to default</Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {TEMPLATE_CHANNELS.map((c) => (
          <Button
            key={c.key}
            type="button"
            size="sm"
            variant={channel === c.key ? "default" : "outline"}
            onClick={() => { setChannel(c.key); setFocused("body"); }}
          >
            {c.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {ESCALATION_VARIABLES.map((v) => (
          <button
            key={v.key}
            type="button"
            className="text-xs px-2 py-1 rounded border bg-muted/50 hover:bg-muted"
            onClick={() => insertVar(v.key)}
            title={`Insert ${v.label}`}
          >
            {`{{${v.key}}}`}
          </button>
        ))}
      </div>

      {channel === "email" && (
        <div>
          <Label className="text-xs">Subject</Label>
          <Input
            value={current.subject ?? ""}
            onFocus={() => setFocused("subject")}
            onChange={(e) => patch({ subject: e.target.value })}
          />
        </div>
      )}
      {channel === "in_app" && (
        <div>
          <Label className="text-xs">Title</Label>
          <Input
            value={current.title ?? ""}
            onFocus={() => setFocused("title")}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </div>
      )}
      <div>
        <div className="flex items-center justify-between">
          <Label className="text-xs">Message body</Label>
          {channel === "sms" && (
            <span className="text-xs text-muted-foreground">{(current.body || "").length} chars</span>
          )}
        </div>
        <Textarea
          rows={channel === "email" ? 8 : 4}
          value={current.body ?? ""}
          onFocus={() => setFocused("body")}
          onChange={(e) => patch({ body: e.target.value })}
        />
        <p className="text-xs text-muted-foreground mt-1">{meta.hint}</p>
      </div>

      <div className="rounded border bg-muted/30 p-3 space-y-1">
        <p className="text-xs font-medium">Preview (sample data)</p>
        {current.subject !== undefined && channel === "email" && (
          <p className="text-sm font-semibold">{renderTemplate(current.subject, SAMPLE_ESCALATION_VARS)}</p>
        )}
        {current.title !== undefined && channel === "in_app" && (
          <p className="text-sm font-semibold">{renderTemplate(current.title, SAMPLE_ESCALATION_VARS)}</p>
        )}
        {channel === "email" ? (
          <div
            className="text-sm [&_a]:underline"
            dangerouslySetInnerHTML={{ __html: renderTemplate(current.body, SAMPLE_ESCALATION_VARS) }}
          />
        ) : (
          <p className="text-sm whitespace-pre-line">{renderTemplate(current.body, SAMPLE_ESCALATION_VARS)}</p>
        )}
      </div>
    </div>
  );
}
