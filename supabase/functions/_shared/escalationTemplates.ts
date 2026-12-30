// Shared escalation message template defaults + renderer for edge functions.
export type EscalationChannel = "in_app" | "email" | "slack" | "sms";
export type EscalationTemplate = { subject?: string; title?: string; body: string };
export type EscalationTemplates = Partial<Record<EscalationChannel, EscalationTemplate>>;

export const DEFAULT_ESCALATION_TEMPLATES: Record<EscalationChannel, EscalationTemplate> = {
  in_app: {
    title: "Escalation L{{escalation_level}}: Invoice {{invoice_number}} overdue {{days_overdue}}d",
    body: "{{level_label}} — {{vendor_name}} invoice was due on {{due_date}} ({{invoice_amount}}).",
  },
  email: {
    subject: "Escalation L{{escalation_level}}: Invoice {{invoice_number}} overdue {{days_overdue}} days",
    body: `<h2>Invoice {{invoice_number}} is overdue</h2>
<p>Hi {{recipient_name}},</p>
<p>{{level_label}} — the invoice from <strong>{{vendor_name}}</strong> is <strong>{{days_overdue}} days</strong> past due.</p>
<p>Amount: <strong>{{invoice_amount}}</strong><br/>Due date: {{due_date}}</p>
<p><a href="{{invoice_link}}">Open invoice</a></p>`,
  },
  slack: {
    body: ":rotating_light: *Escalation L{{escalation_level}}* — Invoice {{invoice_number}} ({{vendor_name}}) is {{days_overdue}} days overdue. Amount {{invoice_amount}}, due {{due_date}}.",
  },
  sms: {
    body: "Invoice {{invoice_number}} ({{vendor_name}}) is {{days_overdue}}d overdue. {{invoice_amount}} due {{due_date}}.",
  },
};

export function renderTemplate(
  tpl: string,
  vars: Record<string, string | number | undefined>,
): string {
  return String(tpl || "").replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) => {
    const v = vars[key.toLowerCase()];
    return v === undefined || v === null ? "" : String(v);
  });
}

export function resolveTemplate(
  templates: EscalationTemplates | undefined,
  channel: EscalationChannel,
): EscalationTemplate {
  const def = DEFAULT_ESCALATION_TEMPLATES[channel];
  const custom = templates?.[channel];
  return {
    subject: custom?.subject?.trim() ? custom.subject : def.subject,
    title: custom?.title?.trim() ? custom.title : def.title,
    body: custom?.body?.trim() ? custom.body : def.body,
  };
}
